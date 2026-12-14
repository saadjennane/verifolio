import { describe, it, expect, vi } from 'vitest';
import type Anthropic from '@anthropic-ai/sdk';
import { runAgent, getAgentTools } from '@/lib/llm/claude/agent';
import { pickChatEffort } from '@/lib/llm/claude/models';

const usage = { input_tokens: 100, output_tokens: 50, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 };

type Scripted = Partial<Anthropic.Message>;

/** Fake client whose messages.stream() emits the text blocks of each scripted reply */
function fakeStreamingClient(responses: Scripted[]) {
  const calls: Anthropic.MessageCreateParamsNonStreaming[] = [];
  const stream = vi.fn((params: Anthropic.MessageCreateParamsNonStreaming) => {
    calls.push(JSON.parse(JSON.stringify(params)));
    const next = responses.shift();
    if (!next) throw new Error('no more scripted responses');
    const handlers: Array<(d: string) => void> = [];
    return {
      on(event: string, cb: (d: string) => void) {
        if (event === 'text') handlers.push(cb);
        return this;
      },
      async finalMessage() {
        for (const block of next.content || []) {
          if (block.type === 'text') for (const part of block.text.match(/.{1,4}/g) || []) handlers.forEach((h) => h(part));
        }
        return { usage, ...next } as Anthropic.Message;
      },
    };
  });
  const create = vi.fn();
  return { client: { messages: { stream, create } } as unknown as Anthropic, calls, stream, create };
}

const base = {
  model: 'claude-haiku-5-5',
  stablePrompt: 'Tu es Verifolio.',
  tools: getAgentTools('auto'),
  history: [] as Array<{ role: 'user' | 'assistant'; content: string }>,
  mode: 'auto' as const,
};

const toolUse = (id: string, name: string, input: Record<string, unknown> = {}) =>
  ({ type: 'tool_use', id, name, input }) as Anthropic.ToolUseBlock;
const text = (t: string) => ({ type: 'text', text: t }) as Anthropic.TextBlock;

describe('runAgent — streaming', () => {
  it('streams the text through onText and uses messages.stream', async () => {
    const { client, create } = fakeStreamingClient([{ stop_reason: 'end_turn', content: [text('Bonjour Saad !')] }]);
    const parts: string[] = [];
    const out = await runAgent({ ...base, client, message: 'Salut', runTool: vi.fn(), onText: (d) => parts.push(d) });
    expect(parts.join('')).toBe('Bonjour Saad !');
    expect(parts.length).toBeGreaterThan(1);
    expect(create).not.toHaveBeenCalled();
    expect(out).toMatchObject({ kind: 'done', text: 'Bonjour Saad !' });
  });

  it('separates the text of successive turns with a blank line', async () => {
    const { client } = fakeStreamingClient([
      { stop_reason: 'tool_use', content: [text('Je regarde.'), toolUse('t1', 'list_invoices')] },
      { stop_reason: 'end_turn', content: [text('2 factures.')] },
    ]);
    const parts: string[] = [];
    const steps: string[] = [];
    await runAgent({
      ...base, client, message: 'Mes factures ?',
      runTool: async () => ({ content: 'FA11, FA12' }),
      onText: (d) => parts.push(d),
      onToolStart: (n) => steps.push(n),
    });
    expect(parts.join('')).toBe('Je regarde.\n\n2 factures.');
    expect(steps).toEqual(['list_invoices']);
  });

  it('passes the requested effort', async () => {
    const { client, calls } = fakeStreamingClient([{ stop_reason: 'end_turn', content: [text('ok')] }]);
    await runAgent({ ...base, client, message: 'Liste mes clients', runTool: vi.fn(), onText: () => {}, effort: 'low' });
    expect(calls[0].output_config).toEqual({ effort: 'low' });
  });
});

describe('runAgent — tool execution', () => {
  it('runs several look-ups at the same time', async () => {
    const { client } = fakeStreamingClient([
      { stop_reason: 'tool_use', content: [toolUse('a', 'list_invoices'), toolUse('b', 'list_quotes')] },
      { stop_reason: 'end_turn', content: [text('ok')] },
    ]);
    let running = 0;
    let maxRunning = 0;
    const runTool = vi.fn(async () => {
      running++;
      maxRunning = Math.max(maxRunning, running);
      await new Promise((r) => setTimeout(r, 20));
      running--;
      return { content: 'r' };
    });
    await runAgent({ ...base, client, message: 'point', runTool, onText: () => {} });
    expect(runTool).toHaveBeenCalledTimes(2);
    expect(maxRunning).toBe(2);
  });

  it('runs calls one after the other as soon as one writes', async () => {
    const { client } = fakeStreamingClient([
      { stop_reason: 'tool_use', content: [toolUse('a', 'list_clients'), toolUse('b', 'create_client', { nom: 'X', type: 'entreprise' })] },
      { stop_reason: 'end_turn', content: [text('ok')] },
    ]);
    let running = 0;
    let maxRunning = 0;
    const runTool = vi.fn(async () => {
      running++;
      maxRunning = Math.max(maxRunning, running);
      await new Promise((r) => setTimeout(r, 10));
      running--;
      return { content: 'r' };
    });
    await runAgent({ ...base, client, message: 'crée X', runTool, onText: () => {} });
    expect(maxRunning).toBe(1);
    expect(runTool.mock.calls.map((c) => (c as unknown[])[1])).toEqual(['list_clients', 'create_client']);
  });
});

describe('pickChatEffort', () => {
  it('uses low effort for simple look-ups', () => {
    for (const m of ['Liste mes missions', 'Qui me doit de l’argent ?', 'Quel est mon CA cette année ?', 'Où en est-on avec Groupe Le Matin ?', 'Quelles factures sont en retard ?']) {
      expect(pickChatEffort(m, 'default')).toBe('low');
    }
  });

  it('keeps medium effort for actions, drafting and open requests', () => {
    expect(pickChatEffort('Crée une facture de 5000 pour Acme', 'default')).toBe('medium');
    expect(pickChatEffort('Marque FA11/26 payée', 'default')).toBe('medium');
    expect(pickChatEffort('Mon rapport du jour', 'default')).toBe('medium');
    expect(pickChatEffort('Liste mes clients', 'draft')).toBe('medium');
    expect(pickChatEffort('Qui me doit de l’argent ? Relance-les', 'default')).toBe('medium');
  });
});
