import { createHmac, timingSafeEqual } from 'crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { appUrl } from '@/lib/config/appUrl';

/**
 * One Google connection per user covers Calendar and Gmail.
 * Tokens live in google_calendar_tokens (historical name).
 */
export const GMAIL_SEND_SCOPE = 'https://www.googleapis.com/auth/gmail.send';
export const GMAIL_READ_SCOPE = 'https://www.googleapis.com/auth/gmail.readonly';

export const GOOGLE_SCOPES = [
  'openid',
  'email',
  'https://www.googleapis.com/auth/calendar',
  'https://www.googleapis.com/auth/calendar.events',
  GMAIL_SEND_SCOPE,
  GMAIL_READ_SCOPE,
];

const STATE_MAX_AGE_MS = 15 * 60 * 1000;

export function googleRedirectUri(): string {
  return (
    process.env.GOOGLE_CALENDAR_REDIRECT_URI ||
    `${appUrl()}/api/calendar/auth/callback`
  );
}

function stateKey(): string {
  const key = process.env.GOOGLE_CLIENT_SECRET;
  if (!key) throw new Error('GOOGLE_CLIENT_SECRET manquant');
  return key;
}

/** Signed OAuth state: base64url(payload).hmac */
export function signOAuthState(userId: string, now = Date.now()): string {
  const payload = Buffer.from(JSON.stringify({ u: userId, t: now })).toString('base64url');
  const sig = createHmac('sha256', stateKey()).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

export function verifyOAuthState(state: string | null, userId: string, now = Date.now()): boolean {
  if (!state) return false;
  const [payload, sig] = state.split('.');
  if (!payload || !sig) return false;
  const expected = createHmac('sha256', stateKey()).update(payload).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return false;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString());
    return data.u === userId && typeof data.t === 'number' && now - data.t <= STATE_MAX_AGE_MS;
  } catch {
    return false;
  }
}

export function buildGoogleAuthUrl(userId: string): string {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  if (!clientId) throw new Error('Google OAuth non configuré');
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: googleRedirectUri(),
    response_type: 'code',
    scope: GOOGLE_SCOPES.join(' '),
    access_type: 'offline',
    include_granted_scopes: 'true',
    prompt: 'consent',
    state: signOAuthState(userId),
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params}`;
}

export function hasScope(scope: string | null | undefined, wanted: string): boolean {
  return !!scope && scope.split(/\s+/).includes(wanted);
}

export interface GoogleConnection {
  accessToken: string;
  scope: string | null;
}

/**
 * Valid access token for the user (refreshed and saved when it expires soon).
 * Returns null when Google is not connected or the refresh fails.
 */
export async function getGoogleConnection(
  supabase: SupabaseClient,
  userId: string
): Promise<GoogleConnection | null> {
  const { data } = await supabase
    .from('google_calendar_tokens')
    .select('access_token, refresh_token, expires_at, scope')
    .eq('user_id', userId)
    .maybeSingle();
  if (!data?.access_token) return null;

  const expiresAt = data.expires_at ? new Date(data.expires_at).getTime() : Infinity;
  if (expiresAt - 5 * 60 * 1000 > Date.now()) {
    return { accessToken: data.access_token, scope: data.scope };
  }
  if (!data.refresh_token) return null;

  const refreshed = await refreshGoogleToken(data.refresh_token);
  if (!refreshed) return null;

  // Only the access token and its expiry change: refresh_token and scope stay
  await supabase
    .from('google_calendar_tokens')
    .update({ access_token: refreshed.accessToken, expires_at: refreshed.expiresAt })
    .eq('user_id', userId);

  return { accessToken: refreshed.accessToken, scope: data.scope };
}

async function refreshGoogleToken(
  refreshToken: string
): Promise<{ accessToken: string; expiresAt: string } | null> {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  if (!clientId || !clientSecret) return null;

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: 'refresh_token',
    }),
  });
  if (!res.ok) {
    console.error('[Google] Token refresh failed:', res.status, await res.text());
    return null;
  }
  const json = (await res.json()) as { access_token: string; expires_in: number };
  return {
    accessToken: json.access_token,
    expiresAt: new Date(Date.now() + json.expires_in * 1000).toISOString(),
  };
}
