import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { buildMimeMessage, encodeHeader, formatAddress } from '@/lib/email/gmail';
import { textToEmailHtml, sendEmail } from '@/lib/email/sender';
import { signOAuthState, verifyOAuthState, hasScope, getGoogleConnection, GMAIL_SEND_SCOPE } from '@/lib/google/oauth';

describe('MIME builder', () => {
  it('encodes non-ASCII subject and display name, keeps ASCII as is', () => {
    expect(encodeHeader('Facture FA008')).toBe('Facture FA008');
    expect(encodeHeader('Échéance')).toBe(`=?UTF-8?B?${Buffer.from('Échéance').toString('base64')}?=`);
    expect(formatAddress('AS Média', 'a@b.ma')).toMatch(/^=\?UTF-8\?B\?.+\?= <a@b\.ma>$/);
    expect(formatAddress(undefined, 'a@b.ma')).toBe('a@b.ma');
  });

  it('builds a multipart message with the PDF attached', () => {
    const mime = buildMimeMessage({
      from: 'AS <me@gmail.com>',
      to: ['client@ex.ma', 'compta@ex.ma'],
      subject: 'Facture FA009 – AS Media',
      html: '<p>Bonjour</p>',
      attachments: [{ filename: 'FA009.pdf', content: Buffer.from('%PDF-1.4'), contentType: 'application/pdf' }],
    });
    expect(mime).toContain('To: client@ex.ma, compta@ex.ma');
    expect(mime).toMatch(/Content-Type: multipart\/mixed; boundary="(vf_[a-f0-9]+)"/);
    expect(mime).toContain('Content-Disposition: attachment; filename="FA009.pdf"');
    expect(mime).toContain(Buffer.from('%PDF-1.4').toString('base64'));
    const boundary = mime.match(/boundary="([^"]+)"/)![1];
    expect(mime.trimEnd().endsWith(`--${boundary}--`)).toBe(true);
  });

  it('strips CR/LF from headers (no header injection)', () => {
    const mime = buildMimeMessage({ from: 'me@gmail.com', to: ['a@b.ma'], subject: 'Hi\r\nBcc: evil@x.com', html: 'x' });
    expect(mime).not.toMatch(/^Bcc:/m);
  });

  it('turns plain text into escaped paragraphs', () => {
    const html = textToEmailHtml('Bonjour,\n\nCi-joint <la facture>.\nMerci');
    expect(html).toContain('<p style="margin:0 0 14px 0">Bonjour,</p>');
    expect(html).toContain('Ci-joint &lt;la facture&gt;.<br>Merci');
  });
});

describe('OAuth state and scopes', () => {
  beforeEach(() => vi.stubEnv('GOOGLE_CLIENT_SECRET', 'secret'));
  afterEach(() => vi.unstubAllEnvs());

  it('accepts its own state for the same user only', () => {
    const state = signOAuthState('user-1');
    expect(verifyOAuthState(state, 'user-1')).toBe(true);
    expect(verifyOAuthState(state, 'user-2')).toBe(false);
    expect(verifyOAuthState(null, 'user-1')).toBe(false);
  });

  it('rejects tampered or expired states', () => {
    const state = signOAuthState('user-1');
    const [, sig] = state.split('.');
    const forged = `${Buffer.from(JSON.stringify({ u: 'user-1', t: Date.now() + 1 })).toString('base64url')}.${sig}`;
    expect(verifyOAuthState(forged, 'user-1')).toBe(false);
    const old = signOAuthState('user-1', Date.now() - 16 * 60 * 1000);
    expect(verifyOAuthState(old, 'user-1')).toBe(false);
  });

  it('reads granted scopes', () => {
    expect(hasScope(`openid ${GMAIL_SEND_SCOPE}`, GMAIL_SEND_SCOPE)).toBe(true);
    expect(hasScope('https://www.googleapis.com/auth/calendar', GMAIL_SEND_SCOPE)).toBe(false);
    expect(hasScope(null, GMAIL_SEND_SCOPE)).toBe(false);
  });
});

/** Minimal Supabase stub for google_calendar_tokens */
function tokenStore(row: Record<string, unknown> | null) {
  const updates: Record<string, unknown>[] = [];
  const supabase = {
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: row }) }) }),
      update: (values: Record<string, unknown>) => {
        updates.push(values);
        return { eq: async () => ({ error: null }) };
      },
    }),
  };
  return { supabase: supabase as never, updates };
}

describe('Google connection and Gmail sending', () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    vi.stubEnv('GOOGLE_CLIENT_ID', 'id');
    vi.stubEnv('GOOGLE_CLIENT_SECRET', 'secret');
    vi.stubEnv('RESEND_API_KEY', '');
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it('refreshes an expired token without erasing refresh_token or scope', async () => {
    const { supabase, updates } = tokenStore({
      access_token: 'old',
      refresh_token: 'refresh',
      expires_at: new Date(Date.now() - 1000).toISOString(),
      scope: GMAIL_SEND_SCOPE,
    });
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ access_token: 'new', expires_in: 3600 })));
    const conn = await getGoogleConnection(supabase, 'user-1');
    expect(conn).toEqual({ accessToken: 'new', scope: GMAIL_SEND_SCOPE });
    expect(updates).toHaveLength(1);
    expect(Object.keys(updates[0]).sort()).toEqual(['access_token', 'expires_at']);
  });

  it('sends from the Gmail address when Gmail is authorised', async () => {
    const { supabase } = tokenStore({
      access_token: 'tok',
      refresh_token: 'r',
      expires_at: new Date(Date.now() + 3600_000).toISOString(),
      scope: `openid ${GMAIL_SEND_SCOPE}`,
    });
    fetchMock
      .mockResolvedValueOnce(new Response(JSON.stringify({ emailAddress: 'me@gmail.com' })))
      .mockResolvedValueOnce(new Response(JSON.stringify({ id: 'gm-1' })));
    const res = await sendEmail({
      account: { supabase, userId: 'user-1' },
      to: 'client@ex.ma',
      subject: 'Facture',
      html: '<p>x</p>',
      fromName: 'AS Media Group',
    });
    expect(res).toMatchObject({ success: true, via: 'gmail', from: 'me@gmail.com', messageId: 'gm-1' });
    const [url, init] = fetchMock.mock.calls[1];
    expect(url).toBe('https://gmail.googleapis.com/gmail/v1/users/me/messages/send');
    const raw = Buffer.from(JSON.parse(init.body).raw, 'base64url').toString();
    expect(raw).toContain('From: "AS Media Group" <me@gmail.com>');
  });

  it('only logs (mock) outside production when Gmail is not authorised', async () => {
    const { supabase } = tokenStore({
      access_token: 'tok',
      refresh_token: 'r',
      expires_at: null,
      scope: 'https://www.googleapis.com/auth/calendar',
    });
    const res = await sendEmail({ account: { supabase, userId: 'user-1' }, to: 'a@b.ma', subject: 's', html: 'h' });
    expect(res).toMatchObject({ success: true, via: 'mock' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('refuses to pretend in production when Gmail is not connected', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    const { supabase } = tokenStore(null);
    const res = await sendEmail({ account: { supabase, userId: 'user-1' }, to: 'a@b.ma', subject: 's', html: 'h' });
    expect(res.success).toBe(false);
    expect(res.error).toContain('Gmail n’est pas connecté');
  });
});
