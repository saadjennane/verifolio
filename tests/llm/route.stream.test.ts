import { describe, expect, it, beforeEach, vi } from 'vitest';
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
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn().mockResolvedValue({}) }));
vi.mock('@/lib/supabase/auth-helper', () => ({ getUserId: vi.fn().mockResolvedValue('user-1') }));
vi.mock('@/lib/llm/prompt', () => ({
  getDynamicContextBlock: vi.fn().mockResolvedValue('ctx'),
  getSystemPromptWithMode: vi.fn().mockReturnValue('system'),
}));

const post = (body: Record<string, unknown>) =>
  POST(new Request('http://localhost/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ stream: true, ...body }),
  }));

/** Reads the SSE body into its JSON events */
async function events(res: Response): Promise<Array<Record<string, unknown>>> {
  const text = await res.text();
  return text
    .split('\n')
    .filter((l) => l.startsWith('data: ') && l !== 'data: [DONE]')
    .map((l) => JSON.parse(l.slice(6)));
}

describe('POST /api/chat with stream: true', () => {
  beforeEach(() => {
    executeToolCallMock.mockReset();
    executeToolCallMock.mockResolvedValue({ success: true, message: 'OK' });
    createMessageMock.mockReset();
    vi.stubEnv('ANTHROPIC_API_KEY', 'test-key');
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'test-secret');
  });

  it('streams steps, text and metadata', async () => {
    createMessageMock
      .mockResolvedValueOnce(toolUseMessage('list_clients', {}))
      .mockResolvedValueOnce(textMessage('Vous avez 2 clients.'));
    const res = await post({ message: 'mes clients', mode: 'auto' });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/event-stream');
    const ev = await events(res);
    expect(ev.map((e) => e.type)).toEqual(['step', 'text', 'metadata']);
    expect(ev[1].content).toBe('Vous avez 2 clients.');
  });

  it('sends the confirmation card as an event with a token, without running the tool', async () => {
    createMessageMock.mockResolvedValueOnce(toolUseMessage('mark_invoice_paid', { invoice_id: 'inv-1' }));
    const ev = await events(await post({ message: 'marque payée', mode: 'auto' }));
    const confirm = ev.find((e) => e.type === 'confirm');
    expect(confirm).toMatchObject({ tool: 'mark_invoice_paid', args: { invoice_id: 'inv-1' }, mode: 'auto' });
    expect(typeof confirm?.confirmToken).toBe('string');
    expect(executeToolCallMock).not.toHaveBeenCalled();
  });

  it('sends forbidden for a write in plan mode', async () => {
    createMessageMock.mockResolvedValueOnce(toolUseMessage('create_client', { nom: 'X' }));
    const ev = await events(await post({ message: 'crée X', mode: 'plan' }));
    expect(ev.find((e) => e.type === 'forbidden')).toBeTruthy();
    expect(executeToolCallMock).not.toHaveBeenCalled();
  });

  it('sends an error event when the model fails', async () => {
    createMessageMock.mockRejectedValueOnce(new Error('boom'));
    const ev = await events(await post({ message: 'salut', mode: 'auto' }));
    expect(ev).toEqual([{ type: 'error', message: 'Une erreur est survenue. Veuillez réessayer.' }]);
  });
});
