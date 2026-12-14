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

  for (let i = 0; i < MAX_ITERATIONS; i++) {
    const response = await p.client.messages.create({
      model: p.model,
      max_tokens: MAX_TOKENS,
      system,
      tools: p.tools,
      messages,
      // Automatic breakpoint for the growing tail of the tool loop
      cache_control: { type: 'ephemeral' },
      output_config: { effort: 'medium' },
    });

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

    const results: Anthropic.ToolResultBlockParam[] = [];
    for (const use of toolUses) {
      toolCalls++;
      let run: ToolRun;
      const input = use.input;
      if (!input || typeof input !== 'object' || Array.isArray(input)) {
        results.push({
          type: 'tool_result',
          tool_use_id: use.id,
          content: 'Erreur : les arguments doivent être un objet JSON.',
          is_error: true,
        });
        continue;
      }
      try {
        run = await p.runTool(use.id, use.name, input as Record<string, unknown>);
      } catch (error) {
        run = { content: `Erreur : ${error instanceof Error ? error.message : String(error)}`, isError: true };
      }
      results.push({
        type: 'tool_result',
        tool_use_id: use.id,
        content: run.content,
        ...(run.isError ? { is_error: true } : {}),
      });
    }
    messages.push({ role: 'user', content: results });
  }

  return {
    kind: 'done',
    text: texts.join('\n\n') || 'J’ai effectué plusieurs actions sans terminer. Pouvez-vous préciser la suite ?',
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
