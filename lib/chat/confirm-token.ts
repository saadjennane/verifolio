import { createHmac, timingSafeEqual } from 'node:crypto';
import type { ChatMode } from './modes';

/**
 * Signed proof that the server proposed this exact action to this user, in
 * this mode. /api/chat/confirm only runs an action carried by a valid token,
 * so the browser cannot change the tool, the mode or the non-editable
 * arguments, nor replay an old action after it expired.
 */

const TTL_MS = 30 * 60 * 1000;

/** Fields the confirmation card lets the user edit before validating */
const EDITABLE_FIELDS: Record<string, string[]> = {
  send_email: ['to_email', 'subject', 'body'],
  send_custom_email: ['to', 'subject', 'body'],
  reply_email: ['to', 'body'],
  create_calendar_event: ['title', 'start', 'end', 'duration_minutes', 'attendees', 'location', 'send_invitations'],
};

interface Payload {
  tool: string;
  args: Record<string, unknown>;
  mode: ChatMode;
  uid: string;
  exp: number;
}

function secret(): string {
  // Server-only secret already configured everywhere; derived, never used as is
  const base = process.env.CHAT_CONFIRM_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!base) throw new Error('Secret de confirmation manquant');
  return createHmac('sha256', base).update('verifolio-chat-confirm-v1').digest('hex');
}

function sign(data: string): string {
  return createHmac('sha256', secret()).update(data).digest('base64url');
}

export function createConfirmToken(
  input: { tool: string; args: Record<string, unknown>; mode: ChatMode; userId: string },
  now = Date.now()
): string {
  const payload: Payload = { tool: input.tool, args: input.args, mode: input.mode, uid: input.userId, exp: now + TTL_MS };
  const data = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return `${data}.${sign(data)}`;
}

export type VerifiedAction = { tool: string; args: Record<string, unknown>; mode: ChatMode };

/**
 * Checks the signature, owner and expiry, then merges the user's edits:
 * only the editable fields of the tool may differ from the signed arguments.
 */
export function verifyConfirmToken(
  token: string,
  userId: string,
  editedArgs: Record<string, unknown> | undefined,
  now = Date.now()
): { ok: true; action: VerifiedAction } | { ok: false; error: string } {
  const [data, sig] = token.split('.');
  if (!data || !sig) return { ok: false, error: 'Confirmation invalide' };

  const expected = Buffer.from(sign(data));
  const given = Buffer.from(sig);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) {
    return { ok: false, error: 'Confirmation invalide' };
  }

  let payload: Payload;
  try {
    payload = JSON.parse(Buffer.from(data, 'base64url').toString('utf8'));
  } catch {
    return { ok: false, error: 'Confirmation invalide' };
  }
  if (payload.uid !== userId) return { ok: false, error: 'Confirmation invalide' };
  if (now > payload.exp) return { ok: false, error: 'Cette proposition a expiré : redemandez-la à l’assistant.' };

  const editable = new Set(EDITABLE_FIELDS[payload.tool] || []);
  const args = { ...payload.args };
  if (editedArgs) {
    const keys = new Set([...Object.keys(payload.args), ...Object.keys(editedArgs)]);
    for (const key of keys) {
      if (editable.has(key)) {
        if (key in editedArgs) args[key] = editedArgs[key];
        else delete args[key];
      } else if (JSON.stringify(editedArgs[key]) !== JSON.stringify(payload.args[key])) {
        return { ok: false, error: `Le champ « ${key} » ne peut pas être modifié.` };
      }
    }
  }

  return { ok: true, action: { tool: payload.tool, args, mode: payload.mode } };
}
