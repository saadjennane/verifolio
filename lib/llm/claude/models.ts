/**
 * Model routing for the chat agent, built for a budget of ≤ $20/month:
 * - Claude Haiku 5.5 handles everyday requests (look-ups, create/convert documents,
 *   statuses, sets…).
 * - Claude Sonnet 5.5 handles client-facing writing (proposals, e-mails, follow-ups).
 * Both can be overridden with CHAT_MODEL_DEFAULT / CHAT_MODEL_DRAFT.
 */

export const DEFAULT_CHAT_MODEL = process.env.CHAT_MODEL_DEFAULT || 'claude-haiku-5-5';
export const DRAFT_CHAT_MODEL = process.env.CHAT_MODEL_DRAFT || 'claude-sonnet-5-5';

export type ChatModelRole = 'default' | 'draft';

// Requests whose output is text meant for a client
const DRAFT_PATTERNS: RegExp[] = [
  /\br[ée]dig/i, // rédige, rédiger, rédaction
  /\bproposition\b/i,
  /\b(e-?mail|mail|courriel|message)\b.*\b(client|pour|à)\b/i,
  /\b(écris|ecris|écrire|ecrire)\b/i,
  /\breformul/i,
  /\brelance\b.*\b(mail|message|texte)\b/i,
  /\bargumentaire\b/i,
  /\blettre\b/i,
  /\br[ée]pond/i, // réponds, répondre (réponse à un e-mail)
];

export function pickChatModel(message: string): { model: string; role: ChatModelRole } {
  const isDraft = DRAFT_PATTERNS.some(p => p.test(message));
  return isDraft
    ? { model: DRAFT_CHAT_MODEL, role: 'draft' }
    : { model: DEFAULT_CHAT_MODEL, role: 'default' };
}

/** USD per million tokens (input, output, cache read, 5-min cache write). */
const PRICES: Record<string, { input: number; output: number; cacheRead: number; cacheWrite: number }> = {
  'claude-haiku-5-5': { input: 0.1, output: 0.5, cacheRead: 0.01, cacheWrite: 0.125 },
  'claude-sonnet-5-5': { input: 2, output: 10, cacheRead: 0.1, cacheWrite: 2.5 },
  'claude-opus-5-5': { input: 4, output: 20, cacheRead: 0.2, cacheWrite: 5 },
};

export interface UsageLike {
  input_tokens: number;
  output_tokens: number;
  cache_read_input_tokens?: number | null;
  cache_creation_input_tokens?: number | null;
}

/** Estimated cost of one call in USD (null for an unknown model). */
export function estimateCostUsd(model: string, usage: UsageLike): number | null {
  const p = PRICES[model];
  if (!p) return null;
  return (
    (usage.input_tokens * p.input +
      usage.output_tokens * p.output +
      (usage.cache_read_input_tokens || 0) * p.cacheRead +
      (usage.cache_creation_input_tokens || 0) * p.cacheWrite) /
    1e6
  );
}

// Simple look-ups (list, show, how much, who owes…) with no action verb
const READ_PATTERNS: RegExp[] = [
  /^\s*(liste|lister|montre|affiche|donne|cherche|trouve|combien|quel|quels|quelle|quelles|qui|o[ùu]|est-ce que|y a-t-il|ai-je|as-tu)\b/i,
  /\b(mes|les) (factures|devis|missions|deals|clients|paiements|contacts|propositions|e-?mails)\b.*\?$/i,
  /\b(qui me doit|impay[ée]s|mon ca\b|chiffre d.affaires|en retard\b|o[ùu] en est)/i,
];
const ACTION_PATTERNS =
  /\b(cr[ée]e|cr[ée]er|ajoute|envoie|envoyer|marque|relance|r[ée]dige|modifie|change|supprime|annule|convertis|facture (la|le|cette|ce)|passe|cl[ôo]ture|lance|planifie|r[ée]ponds|[ée]cris|applique|enregistre|mets)\b/i;

/** Effort for one request: low for simple look-ups on the default model, medium otherwise. */
export function pickChatEffort(message: string, role: ChatModelRole): 'low' | 'medium' {
  if (role === 'draft') return 'medium';
  if (ACTION_PATTERNS.test(message)) return 'medium';
  return READ_PATTERNS.some(p => p.test(message)) ? 'low' : 'medium';
}
