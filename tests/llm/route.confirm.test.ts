import { describe, it, expect, vi, beforeEach } from 'vitest';
import { POST } from '@/app/api/chat/confirm/route';
import { createConfirmToken } from '@/lib/chat/confirm-token';

const executeToolCallMock = vi.fn();

vi.mock('@/lib/llm/router', () => ({
  executeToolCall: (...args: unknown[]) => executeToolCallMock(...args),
}));
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn().mockResolvedValue({}) }));
vi.mock('@/lib/supabase/auth-helper', () => ({ getUserId: vi.fn().mockResolvedValue('user-1') }));

const req = (body: unknown) =>
  new Request('http://localhost/api/chat/confirm', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

const email = { to: 'a@b.ma', subject: 'Relance', body: 'Texte', attach_entity_type: 'invoice', attach_entity_id: 'inv-1' };
const token = (tool: string, args: Record<string, unknown>, mode: 'plan' | 'auto' | 'demander' = 'auto', userId = 'user-1') =>
  createConfirmToken({ tool, args, mode, userId });

describe('POST /api/chat/confirm', () => {
  beforeEach(() => {
    executeToolCallMock.mockReset();
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'test-secret');
  });

  it('runs the proposed action with the card edits (editable fields only)', async () => {
    executeToolCallMock.mockResolvedValueOnce({ success: true, message: 'Envoyé' });
    const edited = { ...email, body: 'Texte modifié' };
    const res = await POST(req({ token: token('send_custom_email', email), args: edited }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ success: true, message: 'Envoyé' });
    expect(executeToolCallMock).toHaveBeenCalledWith({}, 'user-1', 'send_custom_email', edited);
  });

  it('refuses a change to a non-editable field (e.g. the attached invoice)', async () => {
    const res = await POST(req({ token: token('send_custom_email', email), args: { ...email, attach_entity_id: 'inv-2' } }));
    expect(res.status).toBe(403);
    expect(executeToolCallMock).not.toHaveBeenCalled();
  });

  it('refuses requests without a valid token (old format, forged, other user)', async () => {
    expect((await POST(req({ tool: 'send_email', args: {}, mode: 'auto' }))).status).toBe(400);
    const t = token('mark_invoice_paid', { invoice_id: 'inv-1' });
    const forged = `${t.split('.')[0]}.${'x'.repeat(43)}`;
    expect((await POST(req({ token: forged }))).status).toBe(403);
    expect((await POST(req({ token: token('mark_invoice_paid', { invoice_id: 'inv-1' }, 'auto', 'user-2') }))).status).toBe(403);
    expect(executeToolCallMock).not.toHaveBeenCalled();
  });

  it('keeps PLAN read-only whatever the browser sends', async () => {
    const res = await POST(req({ token: token('send_email', {}, 'plan'), mode: 'auto' }));
    expect(res.status).toBe(403);
    expect(executeToolCallMock).not.toHaveBeenCalled();
  });

  it('refuses an expired proposal', async () => {
    const old = createConfirmToken({ tool: 'mark_invoice_paid', args: {}, mode: 'auto', userId: 'user-1' }, Date.now() - 31 * 60 * 1000);
    const res = await POST(req({ token: old }));
    expect(res.status).toBe(403);
    expect((await res.json()).error).toMatch(/expiré/);
  });

  it('reports tool failures as 422', async () => {
    executeToolCallMock.mockResolvedValueOnce({ success: false, message: 'Adresse invalide' });
    const res = await POST(req({ token: token('send_custom_email', email) }));
    expect(res.status).toBe(422);
    expect((await res.json()).message).toBe('Adresse invalide');
  });
});
