import { ChatMode } from '@/lib/chat/modes';
import { BASE_TEMPLATE } from './base';
import { CORE_RULES } from './core_rules';
import { renderToolsSummary } from './tools_summary';
import {
  MODE_PLACEHOLDER,
  CONTEXT_PLACEHOLDER,
  PACKS_PLACEHOLDER,
  assertPlaceholders,
} from './placeholders';
import { buildModeSection, detectIntent, selectPacks } from './router';
import { findPack } from './packs';
import { type PromptPack } from './types';

type BuildPromptOptions = {
  mode: ChatMode;
  userMessage: string;
  contextSummary?: string | null;
  contextId?: string | null;
  forceLight?: boolean;
  tokenThreshold?: number;
};

type BuildDiagnostics = {
  intent: string;
  packs: string[];
  chars: number;
  tokensApprox: number;
  buildMs: number;
  fallbackUsed: boolean;
};

function formatEntitySummary(raw: string | null | undefined, maxChars = 1200): string {
  if (!raw) return 'Contexte global (aucune entité active).';
  const cleaned = raw.trim();
  if (cleaned.length <= maxChars) return cleaned;
  return `${cleaned.slice(0, maxChars)}…`;
}

function forceLightPacks(packs: PromptPack[]): PromptPack[] {
  return packs.map((p) => findPack(p.id, 'light') || p).filter(Boolean) as PromptPack[];
}

export function buildSystemPrompt(options: BuildPromptOptions): { prompt: string; diagnostics: BuildDiagnostics } {
  const startedAt = performance.now();
  assertPlaceholders(BASE_TEMPLATE);

  const {
    mode,
    userMessage,
    contextSummary = null,
    contextId = null,
    forceLight = false,
    tokenThreshold = 8000,
  } = options;

  const intent = detectIntent(userMessage, contextId);
  const modeSection = buildModeSection(mode);
  const formattedContext = formatEntitySummary(contextSummary);
  const packs = forceLight
    ? forceLightPacks(selectPacks(intent, mode, userMessage))
    : selectPacks(intent, mode, userMessage);

  const sections: string[] = [CORE_RULES, renderToolsSummary(), ...packs.map((p) => p.content)];
  const packsText = sections.join('\n\n');

  let prompt = BASE_TEMPLATE.replace(MODE_PLACEHOLDER, modeSection)
    .replace(CONTEXT_PLACEHOLDER, formattedContext)
    .replace(PACKS_PLACEHOLDER, packsText);

  const chars = prompt.length;
  const tokensApprox = Math.round(chars / 4);
  let fallbackUsed = false;

  if (tokensApprox > tokenThreshold && !forceLight) {
    const lightPacks = forceLightPacks(packs);
    const lightSections: string[] = [CORE_RULES, renderToolsSummary(), ...lightPacks.map((p) => p.content)];
    const lightText = lightSections.join('\n\n');
    prompt = BASE_TEMPLATE.replace(MODE_PLACEHOLDER, modeSection)
      .replace(CONTEXT_PLACEHOLDER, formattedContext)
      .replace(PACKS_PLACEHOLDER, lightText);
    fallbackUsed = true;
  }

  const buildMs = Math.round(performance.now() - startedAt);

  return {
    prompt,
    diagnostics: {
      intent,
      packs: packs.map((p) => `${p.id}:${p.level}`),
      chars: prompt.length,
      tokensApprox,
      buildMs,
      fallbackUsed,
    },
  };
}

export { formatEntitySummary };
