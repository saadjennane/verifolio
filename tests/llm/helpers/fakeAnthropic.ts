import { vi } from 'vitest';

type Usage = { input_tokens: number; output_tokens: number };
const usage: Usage = { input_tokens: 10, output_tokens: 5 };

/** Claude reply asking to run one tool. */
export const toolUseMessage = (name: string, input: unknown = {}, id = 'toolu_1') => ({
  id: 'msg_tool',
  type: 'message',
  role: 'assistant',
  model: 'claude-haiku-5-5',
  stop_reason: 'tool_use',
  content: [{ type: 'tool_use', id, name, input }],
  usage,
});

/** Claude final text reply. */
export const textMessage = (text: string) => ({
  id: 'msg_text',
  type: 'message',
  role: 'assistant',
  model: 'claude-haiku-5-5',
  stop_reason: 'end_turn',
  content: [{ type: 'text', text }],
  usage,
});

/** messages.create mock, shared between the module mock and the tests. */
export const createMessageMock = vi.fn();

export const fakeAnthropicClient = { messages: { create: createMessageMock } };
