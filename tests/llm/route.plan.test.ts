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

describe('PLAN mode enforcement (matrix cases 1-5)', () => {
  beforeEach(() => {
    executeToolCallMock.mockReset();
    executeToolCallMock.mockResolvedValue({ success: true, message: 'OK' });
    createMessageMock.mockReset();
    vi.stubEnv('ANTHROPIC_API_KEY', 'test-key');
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('allows READ_ONLY without confirmation (case 1)', async () => {
    createMessageMock
      .mockResolvedValueOnce(toolUseMessage('list_clients', {}))
      .mockResolvedValueOnce(textMessage('Done'));
    const res = await POST(makeRequest({ message: 'hi', mode: 'plan', contextId: 'client:abc' }));
    expect(res.status).toBe(200);
    expect(executeToolCallMock).toHaveBeenCalledTimes(1);
  });

  it('blocks SAFE_WRITE without confirmation (case 2)', async () => {
    createMessageMock.mockResolvedValueOnce(toolUseMessage('create_client', { nom: 'Acme', type: 'entreprise' }));
    const res = await POST(makeRequest({ message: 'create', mode: 'plan', contextId: 'client:abc' }));
    expect([403, 422]).toContain(res.status);
    expect(executeToolCallMock).not.toHaveBeenCalled();
    const payload = await res.json().catch(() => ({}));
    expect(payload).toMatchObject({ mode: 'plan', tool: 'create_client' });
  });

  it('blocks CRITICAL without confirmation (case 3)', async () => {
    createMessageMock.mockResolvedValueOnce(toolUseMessage('send_invoice', { id: 'inv-1' }));
    const res = await POST(makeRequest({ message: 'send', mode: 'plan', contextId: 'invoice:abc' }));
    expect([403, 422]).toContain(res.status);
    expect(executeToolCallMock).not.toHaveBeenCalled();
    const payload = await res.json().catch(() => ({}));
    expect(payload).toMatchObject({ mode: 'plan', tool: 'send_invoice' });
  });

  it('blocks SAFE_WRITE even with confirmation (case 4)', async () => {
    createMessageMock.mockResolvedValueOnce(toolUseMessage('create_client', { nom: 'Acme', type: 'entreprise' }));
    const res = await POST(
      makeRequest({
        message: 'create',
        mode: 'plan',
        contextId: 'client:abc',
        confirmedAction: true,
      })
    );
    expect([403, 422]).toContain(res.status);
    expect(executeToolCallMock).not.toHaveBeenCalled();
    const payload = await res.json().catch(() => ({}));
    expect(payload).toMatchObject({ mode: 'plan', tool: 'create_client' });
  });

  it('blocks CRITICAL even with confirmation (case 5)', async () => {
    createMessageMock.mockResolvedValueOnce(toolUseMessage('send_invoice', { id: 'inv-1' }));
    const res = await POST(
      makeRequest({
        message: 'send',
        mode: 'plan',
        contextId: 'invoice:abc',
        confirmedAction: true,
      })
    );
    expect([403, 422]).toContain(res.status);
    expect(executeToolCallMock).not.toHaveBeenCalled();
    const payload = await res.json().catch(() => ({}));
    expect(payload).toMatchObject({ mode: 'plan', tool: 'send_invoice' });
  });
});
