import { describe, expect, it, beforeEach, afterEach, vi } from 'vitest';
import { POST } from '@/app/api/chat/route';
import { createMessageMock, textMessage, toolUseMessage } from './helpers/fakeAnthropic';

vi.mock('@/lib/llm/claude/client', async () => {
  const h = await import('./helpers/fakeAnthropic');
  return { getAnthropicClient: () => h.fakeAnthropicClient };
});

const executeToolCallMock = vi.fn();

vi.mock('@/lib/llm/router', () => ({
  executeToolCall: (...args: unknown[]) => executeToolCallMock(...args),
}));

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn().mockResolvedValue({}),
}));

vi.mock('@/lib/supabase/auth-helper', () => ({
  getUserId: vi.fn().mockResolvedValue('user-1'),
}));

vi.mock('@/lib/llm/prompt', () => ({
  getDynamicContextBlock: vi.fn().mockResolvedValue('ctx'),
  getSystemPromptWithMode: vi.fn().mockReturnValue('system'),
  enrichPromptWithContext: vi.fn().mockResolvedValue('system + ctx'),
}));

const makeRequest = (body: Record<string, unknown>) =>
  new Request('http://localhost/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

describe('DEMANDER mode enforcement (matrix cases 6-12)', () => {
  beforeEach(() => {
    executeToolCallMock.mockReset();
    executeToolCallMock.mockResolvedValue({ success: true, message: 'OK' });
    createMessageMock.mockReset();
    vi.stubEnv('ANTHROPIC_API_KEY', 'test-key');
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'test-secret');
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('allows READ_ONLY without confirmation (case 6)', async () => {
    createMessageMock
      .mockResolvedValueOnce(toolUseMessage('list_clients', {}))
      .mockResolvedValueOnce(textMessage('Done'));
    const res = await POST(makeRequest({ message: 'hi', mode: 'demander', contextId: 'client:abc' }));
    expect(res.status).toBe(200);
    expect(executeToolCallMock).toHaveBeenCalledTimes(1);
  });

  it('blocks SAFE_WRITE without confirmation (case 7)', async () => {
    createMessageMock.mockResolvedValueOnce(toolUseMessage('create_client', { nom: 'Acme', type: 'entreprise' }));
    const res = await POST(makeRequest({ message: 'create', mode: 'demander', contextId: 'client:abc' }));
    expect([403, 422]).toContain(res.status);
    expect(executeToolCallMock).not.toHaveBeenCalled();
    const payload = await res.json().catch(() => ({}));
    expect(payload).toMatchObject({ mode: 'demander', tool: 'create_client' });
  });

  it('ignores a forged confirmedAction flag and returns a signed token instead (SAFE_WRITE, case 8)', async () => {
    createMessageMock.mockResolvedValueOnce(toolUseMessage('create_client', { nom: 'Acme', type: 'entreprise' }));
    const res = await POST(
      makeRequest({
        message: 'go',
        mode: 'demander',
        contextId: 'client:abc',
        confirmedAction: true,
      })
    );
    expect(res.status).toBe(403);
    expect(executeToolCallMock).not.toHaveBeenCalled();
    const payload = await res.json();
    expect(payload).toMatchObject({ mode: 'demander', tool: 'create_client', requiresConfirmation: true });
    expect(typeof payload.confirmToken).toBe('string');
  });

  it('blocks SAFE_WRITE with invalid confirmation (case 9)', async () => {
    createMessageMock.mockResolvedValueOnce(toolUseMessage('create_client', { nom: 'Acme', type: 'entreprise' }));
    const res = await POST(
      makeRequest({
        message: 'create',
        mode: 'demander',
        contextId: 'client:abc',
        confirmedToolCallId: 'wrong',
      })
    );
    expect([403, 422]).toContain(res.status);
    expect(executeToolCallMock).not.toHaveBeenCalled();
    const payload = await res.json().catch(() => ({}));
    expect(payload).toMatchObject({ mode: 'demander', tool: 'create_client' });
  });

  it('blocks CRITICAL without confirmation (case 10)', async () => {
    createMessageMock.mockResolvedValueOnce(toolUseMessage('send_email', { entity_type: 'invoice', entity_id: 'inv-1', to_email: 'a@b.ma', subject: 'Facture', body: 'Bonjour' }));
    const res = await POST(makeRequest({ message: 'send', mode: 'demander', contextId: 'invoice:abc' }));
    expect([403, 422]).toContain(res.status);
    expect(executeToolCallMock).not.toHaveBeenCalled();
    const payload = await res.json().catch(() => ({}));
    expect(payload).toMatchObject({ mode: 'demander', tool: 'send_email' });
  });

  it('ignores a forged confirmedAction flag and returns a signed token instead (CRITICAL, case 11)', async () => {
    createMessageMock.mockResolvedValueOnce(toolUseMessage('send_email', { entity_type: 'invoice', entity_id: 'inv-1', to_email: 'a@b.ma', subject: 'Facture', body: 'Bonjour' }));
    const res = await POST(
      makeRequest({
        message: 'go',
        mode: 'demander',
        contextId: 'client:abc',
        confirmedAction: true,
      })
    );
    expect(res.status).toBe(403);
    expect(executeToolCallMock).not.toHaveBeenCalled();
    const payload = await res.json();
    expect(payload).toMatchObject({ mode: 'demander', tool: 'send_email', requiresConfirmation: true });
    expect(typeof payload.confirmToken).toBe('string');
  });

  it('blocks CRITICAL with invalid confirmation (case 12)', async () => {
    createMessageMock.mockResolvedValueOnce(toolUseMessage('send_email', { entity_type: 'invoice', entity_id: 'inv-1', to_email: 'a@b.ma', subject: 'Facture', body: 'Bonjour' }));
    const res = await POST(
      makeRequest({
        message: 'send',
        mode: 'demander',
        contextId: 'invoice:abc',
        confirmedToolCallId: 'wrong',
      })
    );
    expect([403, 422]).toContain(res.status);
    expect(executeToolCallMock).not.toHaveBeenCalled();
    const payload = await res.json().catch(() => ({}));
    expect(payload).toMatchObject({ mode: 'demander', tool: 'send_email' });
  });
});
