import { describe, it, expect, vi } from 'vitest';
import type Anthropic from '@anthropic-ai/sdk';
import { runAgent, getAgentTools } from '@/lib/llm/claude/agent';
import { pickChatModel, estimateCostUsd } from '@/lib/llm/claude/models';

const usage = { input_tokens: 100, output_tokens: 50, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 };

function fakeClient(responses: Array<Partial<Anthropic.Message>>) {
  const calls: Anthropic.MessageCreateParamsNonStreaming[] = [];
  const create = vi.fn(async (params: Anthropic.MessageCreateParamsNonStreaming) => {
    // Snapshot: the agent mutates its messages array between calls
    calls.push(JSON.parse(JSON.stringify(params)));
    const next = responses.shift();
    if (!next) throw new Error('no more scripted responses');
    return { usage, ...next } as Anthropic.Message;
  });
  return { client: { messages: { create } } as unknown as Anthropic, calls };
}

const base = {
  model: 'claude-haiku-5-5',
  stablePrompt: 'Tu es Verifolio.',
  dynamicPrompt: 'Date du jour : test',
  tools: getAgentTools('auto'),
  history: [] as Array<{ role: 'user' | 'assistant'; content: string }>,
  mode: 'auto' as const,
};

describe('runAgent', () => {
  it('returns the text when no tool is needed', async () => {
    const { client, calls } = fakeClient([
      { stop_reason: 'end_turn', content: [{ type: 'text', text: 'Bonjour !' } as Anthropic.TextBlock] },
    ]);
    const out = await runAgent({ ...base, client, message: 'Salut', runTool: vi.fn() });
    expect(out).toMatchObject({ kind: 'done', text: 'Bonjour !', toolCalls: 0 });
    // Stable prompt cached, dynamic context after the breakpoint
    const system = calls[0].system as Anthropic.TextBlockParam[];
    expect(system[0].cache_control).toEqual({ type: 'ephemeral' });
    expect(system[1].text).toContain('Date du jour');
    expect(system[1].cache_control).toBeUndefined();
  });

  it('runs read tools, sends results back and finishes', async () => {
    const { client, calls } = fakeClient([
      {
        stop_reason: 'tool_use',
        content: [{ type: 'tool_use', id: 't1', name: 'list_clients', input: {} } as Anthropic.ToolUseBlock],
      },
      { stop_reason: 'end_turn', content: [{ type: 'text', text: 'Vous avez 2 clients.' } as Anthropic.TextBlock] },
    ]);
    const runTool = vi.fn(async () => ({ content: '2 clients : UM6P, OCP' }));
    const out = await runAgent({ ...base, client, message: 'Mes clients ?', runTool });
    expect(runTool).toHaveBeenCalledWith('t1', 'list_clients', {});
    expect(out).toMatchObject({ kind: 'done', text: 'Vous avez 2 clients.', toolCalls: 1 });
    const last = calls[1].messages[calls[1].messages.length - 1];
    expect(last.role).toBe('user');
    expect((last.content as Anthropic.ToolResultBlockParam[])[0]).toMatchObject({ tool_use_id: 't1', content: '2 clients : UM6P, OCP' });
  });

  it('asks for confirmation before a critical tool and does not run it', async () => {
    const { client } = fakeClient([
      {
        stop_reason: 'tool_use',
        content: [{ type: 'tool_use', id: 't9', name: 'send_email', input: { to: 'x@y.ma' } } as Anthropic.ToolUseBlock],
      },
    ]);
    const runTool = vi.fn();
    const out = await runAgent({ ...base, client, message: 'Envoie la facture', runTool });
    expect(out).toMatchObject({ kind: 'confirm', tool: 'send_email', toolCallId: 't9' });
    expect(runTool).not.toHaveBeenCalled();
  });

  it('never runs a critical tool inside the loop (confirmation goes through /api/chat/confirm)', async () => {
    const { client } = fakeClient([
      {
        stop_reason: 'tool_use',
        content: [{ type: 'tool_use', id: 't9', name: 'send_email', input: {} } as Anthropic.ToolUseBlock],
      },
    ]);
    const runTool = vi.fn(async () => ({ content: 'ok' }));
    const out = await runAgent({ ...base, client, message: 'Oui, envoie', runTool });
    expect(runTool).not.toHaveBeenCalled();
    expect(out).toMatchObject({ kind: 'confirm', tool: 'send_email' });
  });

  it('asks before closing a mission in auto mode, but not for other mission statuses', async () => {
    const closing = fakeClient([
      {
        stop_reason: 'tool_use',
        content: [{ type: 'tool_use', id: 'm1', name: 'update_mission_status', input: { mission_id: 'm', status: 'closed' } } as Anthropic.ToolUseBlock],
      },
    ]);
    const runTool = vi.fn(async () => ({ content: 'ok' }));
    expect(await runAgent({ ...base, client: closing.client, message: 'Clôture', runTool })).toMatchObject({
      kind: 'confirm',
      tool: 'update_mission_status',
    });
    expect(runTool).not.toHaveBeenCalled();

    const delivered = fakeClient([
      {
        stop_reason: 'tool_use',
        content: [{ type: 'tool_use', id: 'm2', name: 'update_mission_status', input: { mission_id: 'm', status: 'delivered' } } as Anthropic.ToolUseBlock],
      },
      { stop_reason: 'end_turn', content: [{ type: 'text', text: 'Livrée.' } as Anthropic.TextBlock] },
    ]);
    expect(await runAgent({ ...base, client: delivered.client, message: 'Livrée', runTool })).toMatchObject({ kind: 'done' });
    expect(runTool).toHaveBeenCalledOnce();
  });

  it('forbids write tools in plan mode', async () => {
    const { client } = fakeClient([
      {
        stop_reason: 'tool_use',
        content: [{ type: 'tool_use', id: 't2', name: 'create_quote', input: {} } as Anthropic.ToolUseBlock],
      },
    ]);
    const out = await runAgent({ ...base, mode: 'plan', tools: getAgentTools('plan'), client, message: 'Crée un devis', runTool: vi.fn() });
    expect(out).toMatchObject({ kind: 'forbidden', tool: 'create_quote' });
  });

  it('reports a failing tool to the model instead of crashing', async () => {
    const { client, calls } = fakeClient([
      {
        stop_reason: 'tool_use',
        content: [{ type: 'tool_use', id: 't3', name: 'list_quotes', input: {} } as Anthropic.ToolUseBlock],
      },
      { stop_reason: 'end_turn', content: [{ type: 'text', text: 'Je n’ai pas pu lire les devis.' } as Anthropic.TextBlock] },
    ]);
    const runTool = vi.fn(async () => {
      throw new Error('db down');
    });
    const out = await runAgent({ ...base, client, message: 'Mes devis', runTool });
    expect(out.kind).toBe('done');
    const result = (calls[1].messages.at(-1)!.content as Anthropic.ToolResultBlockParam[])[0];
    expect(result.is_error).toBe(true);
  });

  it('normalizes history: starts with user, alternates, keeps an unanswered message', async () => {
    const { client, calls } = fakeClient([
      { stop_reason: 'end_turn', content: [{ type: 'text', text: 'ok' } as Anthropic.TextBlock] },
    ]);
    await runAgent({
      ...base,
      client,
      history: [
        { role: 'assistant', content: 'Bienvenue' },
        { role: 'user', content: 'A' },
        { role: 'assistant', content: 'B' },
        { role: 'user', content: 'C (sans réponse)' },
      ],
      message: 'D',
      runTool: vi.fn(),
    });
    const roles = calls[0].messages.map(m => m.role);
    expect(roles).toEqual(['user', 'assistant', 'user']);
    expect(calls[0].messages[2].content).toBe('C (sans réponse)\n\nD');
  });
});

describe('model routing and cost', () => {
  it('uses Haiku for everyday requests and Sonnet for client-facing writing', () => {
    expect(pickChatModel('Transforme le devis DE015 en facture').role).toBe('default');
    expect(pickChatModel('Liste mes factures en retard').role).toBe('default');
    expect(pickChatModel('Rédige une proposition pour UM6P').role).toBe('draft');
    expect(pickChatModel('Écris un mail de relance pour le client').role).toBe('draft');
  });

  it('estimates cost from usage', () => {
    const cost = estimateCostUsd('claude-sonnet-5-5', {
      input_tokens: 1_000_000,
      output_tokens: 0,
      cache_read_input_tokens: 0,
      cache_creation_input_tokens: 0,
    });
    expect(cost).toBeCloseTo(2);
    expect(estimateCostUsd('unknown-model', usage)).toBeNull();
  });
});
