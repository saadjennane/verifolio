import Anthropic from '@anthropic-ai/sdk';
import { toolDefinitions } from '@/lib/llm/tools';
import { type ChatMode, getToolPermission, READ_ONLY_TOOLS } from '@/lib/chat/modes';
import { estimateCostUsd } from './models';

const MAX_ITERATIONS = 6;
const MAX_TOKENS = 8000;

export type AgentTool = Anthropic.Tool;

/** OpenAI-style definitions from lib/llm/tools.ts → Anthropic tools (stable order for caching). */
export function getAgentTools(mode: ChatMode): AgentTool[] {
  const defs =
    mode === 'plan'
      ? toolDefinitions.filter(t => READ_ONLY_TOOLS.includes(t.function.name))
      : toolDefinitions;
  return defs.map(t => ({
    name: t.function.name,
    description: t.function.description,
    input_schema: t.function.parameters as Anthropic.Tool.InputSchema,
  }));
}

export interface ToolRun {
  /** Text sent back to the model as the tool result */
  content: string;
  isError?: boolean;
}

export interface AgentParams {
  client: Anthropic;
  model: string;
  /** Large, stable instructions: cached together with the tools */
  stablePrompt: string;
  /** Per-request context (date, open entity): after the cache breakpoint */
  dynamicPrompt?: string;
  tools: AgentTool[];
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
  message: string;
  mode: ChatMode;
  runTool: (id: string, name: string, input: Record<string, unknown>) => Promise<ToolRun>;
  /** low for simple look-ups, medium otherwise (default) */
  effort?: 'low' | 'medium';
  /** Real streaming: called with each piece of text as the model writes it */
  onText?: (delta: string) => void;
  /** Called when a tool starts, for the live progress steps */
  onToolStart?: (name: string) => void;
}

export type AgentOutcome =
  | { kind: 'done'; text: string; toolCalls: number; costUsd: number }
  | { kind: 'confirm'; tool: string; toolCallId: string; args: Record<string, unknown> }
  | { kind: 'forbidden'; tool: string };

/**
 * Manual tool loop (manual rather than the beta tool runner because write tools
 * may need the user's confirmation before they run).
 */
export async function runAgent(p: AgentParams): Promise<AgentOutcome> {
  const system: Anthropic.TextBlockParam[] = [
    // Breakpoint on the stable prompt caches tools + system together
    { type: 'text', text: p.stablePrompt, cache_control: { type: 'ephemeral' } },
  ];
  if (p.dynamicPrompt) system.push({ type: 'text', text: p.dynamicPrompt });

  const messages = normalizeHistory(p.history);
  const lastTurn = messages[messages.length - 1];
  if (lastTurn?.role === 'user') {
    // Unanswered previous message: keep it, in the same user turn
    lastTurn.content = `${lastTurn.content as string}\n\n${p.message}`;
  } else {
    messages.push({ role: 'user', content: p.message });
  }

  const texts: string[] = [];
  let toolCalls = 0;
  let costUsd = 0;
  let streamedAny = false;

  for (let i = 0; i < MAX_ITERATIONS; i++) {
    const params: Anthropic.MessageCreateParamsNonStreaming = {
      model: p.model,
      max_tokens: MAX_TOKENS,
      system,
      tools: p.tools,
      messages,
      // Automatic breakpoint for the growing tail of the tool loop
      cache_control: { type: 'ephemeral' },
      output_config: { effort: p.effort ?? 'medium' },
    };

    let response: Anthropic.Message;
    if (p.onText) {
      const onText = p.onText;
      let startedThisTurn = false;
      const stream = p.client.messages.stream(params);
      stream.on('text', (delta) => {
        if (!delta) return;
        // Text of a later turn (after tools) starts on a new paragraph
        if (!startedThisTurn && streamedAny) onText('\n\n');
        startedThisTurn = true;
        streamedAny = true;
        onText(delta);
      });
      response = await stream.finalMessage();
    } else {
      response = await p.client.messages.create(params);
    }

    const cost = estimateCostUsd(p.model, response.usage) ?? 0;
    costUsd += cost;
    console.log(
      `[Chat] ${p.model} iter=${i} stop=${response.stop_reason} in=${response.usage.input_tokens} ` +
        `cacheRead=${response.usage.cache_read_input_tokens ?? 0} cacheWrite=${response.usage.cache_creation_input_tokens ?? 0} ` +
        `out=${response.usage.output_tokens} cost=$${cost.toFixed(5)}`
    );

    for (const block of response.content) {
      if (block.type === 'text' && block.text.trim()) texts.push(block.text.trim());
    }

    const toolUses = response.content.filter(
      (b): b is Anthropic.ToolUseBlock => b.type === 'tool_use'
    );
    if (response.stop_reason !== 'tool_use' || toolUses.length === 0) {
      return { kind: 'done', text: texts.join('\n\n'), toolCalls, costUsd };
    }

    // Permissions are checked before anything runs
    for (const use of toolUses) {
      const permission = getToolPermission(use.name, p.mode, (use.input as Record<string, unknown>) || {});
      if (permission === 'forbidden') return { kind: 'forbidden', tool: use.name };
      // Confirmed actions never go through the model again: /api/chat/confirm runs them
      if (permission === 'confirm') {
        return {
          kind: 'confirm',
          tool: use.name,
          toolCallId: use.id,
          args: (use.input as Record<string, unknown>) || {},
        };
      }
    }

    messages.push({ role: 'assistant', content: response.content });

    const runOne = async (use: Anthropic.ToolUseBlock): Promise<Anthropic.ToolResultBlockParam> => {
      toolCalls++;
      const input = use.input;
      if (!input || typeof input !== 'object' || Array.isArray(input)) {
        return {
          type: 'tool_result',
          tool_use_id: use.id,
          content: 'Erreur : les arguments doivent être un objet JSON.',
          is_error: true,
        };
      }
      p.onToolStart?.(use.name);
      let run: ToolRun;
      try {
        run = await p.runTool(use.id, use.name, input as Record<string, unknown>);
      } catch (error) {
        run = { content: `Erreur : ${error instanceof Error ? error.message : String(error)}`, isError: true };
      }
      return {
        type: 'tool_result',
        tool_use_id: use.id,
        content: run.content,
        ...(run.isError ? { is_error: true } : {}),
      };
    };

    // Look-ups run together; as soon as one call writes, all run in order
    const allReads = toolUses.every((u) => READ_ONLY_TOOLS.includes(u.name));
    const results: Anthropic.ToolResultBlockParam[] = [];
    if (allReads && toolUses.length > 1) {
      results.push(...(await Promise.all(toolUses.map(runOne))));
    } else {
      for (const use of toolUses) results.push(await runOne(use));
    }
    messages.push({ role: 'user', content: results });
  }

  const unfinished = 'J’ai effectué plusieurs actions sans terminer. Pouvez-vous préciser la suite ?';
  if (texts.length === 0) p.onText?.(unfinished);
  return {
    kind: 'done',
    text: texts.join('\n\n') || unfinished,
    toolCalls,
    costUsd,
  };
}

/** The API needs alternating roles starting with a user turn, with non-empty content. */
function normalizeHistory(history: AgentParams['history']): Anthropic.MessageParam[] {
  const out: Anthropic.MessageParam[] = [];
  for (const m of history) {
    const content = (m.content || '').trim();
    if (!content) continue;
    if (out.length === 0 && m.role !== 'user') continue;
    const last = out[out.length - 1];
    if (last && last.role === m.role) {
      last.content = `${last.content as string}\n\n${content}`;
    } else {
      out.push({ role: m.role, content });
    }
  }
  return out;
}
