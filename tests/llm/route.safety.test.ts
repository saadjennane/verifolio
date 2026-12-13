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

describe('Tool result safety and read-before-write', () => {
  beforeEach(() => {
    executeToolCallMock.mockReset();
    executeToolCallMock.mockResolvedValue({ success: true, message: 'OK' });
    createMessageMock.mockReset();
    vi.stubEnv('ANTHROPIC_API_KEY', 'test-key');
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('handles invalid ToolResult shape without chat pollution', async () => {
    createMessageMock
      .mockResolvedValueOnce(toolUseMessage('list_clients', {}))
      .mockResolvedValueOnce(textMessage('Je n’ai pas pu lister les clients.'));
    executeToolCallMock.mockResolvedValueOnce({ message: 'bad' }); // missing success
    const res = await POST(makeRequest({ message: 'hi', mode: 'auto', contextId: 'client:abc' }));
    expect(res.status).toBe(200);
    const payload = await res.json();
    expect(payload.message).not.toContain('bad');
    // The invalid result goes back to the model as an error, not as data
    const secondCall = createMessageMock.mock.calls[1][0];
    const toolResult = secondCall.messages.at(-1).content[0];
    expect(toolResult).toMatchObject({ type: 'tool_result', is_error: true });
  });

  it.skip('enforces read-before-write / no hallucinated IDs (SPEC)', () => {
    // TODO: SPEC requires rejecting writes without prior read/context-provided IDs.
  });
});
