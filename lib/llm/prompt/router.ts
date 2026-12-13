import { getModePromptInstructions, type ChatMode } from '@/lib/chat/modes';
import { PACKS_PLACEHOLDER } from './placeholders';
import { findPack } from './packs';
import { type PromptPack } from './types';

export type Intent =
  | 'proposal'
  | 'quote'
  | 'invoice'
  | 'payment_followup'
  | 'review'
  | 'todo'
  | 'report'
  | 'help'
  | 'settings'
  | 'open_entity'
  | 'unknown';

const FORMATION_KEYWORDS = /(tutoriel|guide|explique|pas à pas|formation)/i;

export function detectIntent(userMessage: string, contextId: string | null): Intent {
  const text = (userMessage || '').toLowerCase();
  if (/proposition|offre/.test(text)) return 'proposal';
  if (/devis/.test(text)) return 'quote';
  if (/facture|facturer/.test(text)) return 'invoice';
  if (/relance|impay|paiement|payée|payee|payé/.test(text)) return 'payment_followup';
  if (/avis|review|témoignage/.test(text)) return 'review';
  if (/todo|rappel|tâche/.test(text)) return 'todo';
  if (/rapport|résumé|point du jour|quoi de neuf/.test(text)) return 'report';
  if (/aide|comment|guide|tutoriel/.test(text)) return 'help';
  if (/param(è|e)tres|parametre/.test(text)) return 'settings';
  if (/ouvre|affiche|voir/.test(text)) return 'open_entity';

  if (contextId) {
    if (contextId.startsWith('invoice:')) return 'invoice';
    if (contextId.startsWith('mission:')) return 'invoice';
    if (contextId.startsWith('proposal:')) return 'proposal';
    if (contextId.startsWith('quote:')) return 'quote';
  }

  return 'unknown';
}

function shouldUseFull(mode: ChatMode, userMessage: string): boolean {
  if (mode === 'plan' || mode === 'demander') return FORMATION_KEYWORDS.test(userMessage);
  if (mode === 'auto') return FORMATION_KEYWORDS.test(userMessage);
  return false;
}

export function selectPacks(intent: Intent, mode: ChatMode, userMessage: string): PromptPack[] {
  const packs: PromptPack[] = [];
  const wantsFull = shouldUseFull(mode, userMessage) || mode === 'plan' && FORMATION_KEYWORDS.test(userMessage);

  const addPack = (id: string) => {
    const pack = findPack(id, wantsFull ? 'full' : 'light') || findPack(id, 'light');
    if (pack) packs.push(pack);
  };

  // Toujours inclure général light
  addPack('general');

  switch (intent) {
    case 'proposal':
      addPack('proposals');
      break;
    case 'quote':
      addPack('quotes');
      break;
    case 'invoice':
    case 'payment_followup':
    case 'review':
      addPack('billing');
      break;
    case 'todo':
      addPack('todos');
      break;
    case 'report':
      addPack('reports');
      break;
    case 'help':
      addPack('onboarding');
      break;
    default:
      break;
  }

  // Pack général full si mode formation explicite
  if (wantsFull) {
    const fullGeneral = findPack('general', 'full');
    if (fullGeneral && !packs.includes(fullGeneral)) packs.push(fullGeneral);
  }

  // Toujours éviter doublons
  return packs.filter(
    (p, idx, arr) => arr.findIndex((x) => x.id === p.id && x.level === p.level) === idx
  );
}

export function injectPacks(content: string, packs: PromptPack[]): string {
  const packsText = packs.map((p) => p.content).join('\n\n');
  if (!content.includes(PACKS_PLACEHOLDER)) {
    throw new Error('PACKS placeholder missing');
  }
  return content.replace(PACKS_PLACEHOLDER, packsText);
}

export function buildModeSection(mode: ChatMode): string {
  return getModePromptInstructions(mode);
}
