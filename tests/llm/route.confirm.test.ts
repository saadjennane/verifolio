import { describe, it, expect, vi, beforeEach } from 'vitest';
import { POST } from '@/app/api/chat/confirm/route';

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

describe('POST /api/chat/confirm', () => {
  beforeEach(() => executeToolCallMock.mockReset());

  it('runs exactly the validated (edited) arguments', async () => {
    executeToolCallMock.mockResolvedValueOnce({ success: true, message: 'Envoyé' });
    const args = { to: 'a@b.ma', subject: 'Relance', body: 'Texte modifié' };
    const res = await POST(req({ tool: 'send_custom_email', args, mode: 'auto' }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ success: true, message: 'Envoyé' });
    expect(executeToolCallMock).toHaveBeenCalledWith({}, 'user-1', 'send_custom_email', args);
  });

  it('refuses unknown tools and plan mode writes', async () => {
    expect((await POST(req({ tool: 'rm_rf', args: {}, mode: 'auto' }))).status).toBe(400);
    expect((await POST(req({ tool: 'send_email', args: {}, mode: 'plan' }))).status).toBe(403);
    expect(executeToolCallMock).not.toHaveBeenCalled();
  });

  it('reports tool failures as 422', async () => {
    executeToolCallMock.mockResolvedValueOnce({ success: false, message: 'Adresse invalide' });
    const res = await POST(req({ tool: 'send_custom_email', args: {}, mode: 'auto' }));
    expect(res.status).toBe(422);
    expect((await res.json()).message).toBe('Adresse invalide');
  });
});
