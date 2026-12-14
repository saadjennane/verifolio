// ============================================================================
// Chat Mode Types
// ============================================================================

export type ChatMode = 'plan' | 'auto' | 'demander';

export interface ChatModeConfig {
  id: ChatMode;
  label: string;
  labelShort: string;
  description: string;
  icon: string;
  color: string;
  bgColor: string;
}

// ============================================================================
// Mode Configurations
// ============================================================================

export const CHAT_MODES: Record<ChatMode, ChatModeConfig> = {
  plan: {
    id: 'plan',
    label: 'Mode Plan',
    labelShort: 'Plan',
    description: 'Analyse et propose un plan détaillé sans exécuter d\'actions. Idéal pour préparer une série d\'opérations.',
    icon: '◎',
    color: 'text-blue-600 dark:text-blue-400',
    bgColor: 'bg-blue-50 hover:bg-blue-100 border-blue-200 dark:bg-blue-950/50 dark:hover:bg-blue-900/50 dark:border-blue-800',
  },
  auto: {
    id: 'auto',
    label: 'Mode Auto',
    labelShort: 'Auto',
    description: 'Exécute automatiquement les actions sûres (brouillons, todos). Demande confirmation pour les envois et suppressions.',
    icon: '▸',
    color: 'text-emerald-600 dark:text-emerald-400',
    bgColor: 'bg-emerald-50 hover:bg-emerald-100 border-emerald-200 dark:bg-emerald-950/50 dark:hover:bg-emerald-900/50 dark:border-emerald-800',
  },
  demander: {
    id: 'demander',
    label: 'Mode Demander',
    labelShort: 'Demander',
    description: 'Demande confirmation avant chaque action d\'écriture. Maximum de contrôle sur les opérations.',
    icon: '◈',
    color: 'text-amber-600 dark:text-amber-400',
    bgColor: 'bg-amber-50 hover:bg-amber-100 border-amber-200 dark:bg-amber-950/50 dark:hover:bg-amber-900/50 dark:border-amber-800',
  },
};

// ============================================================================
// Mode Cycling
// ============================================================================

const MODE_ORDER: ChatMode[] = ['plan', 'auto', 'demander'];

export function getNextMode(currentMode: ChatMode): ChatMode {
  const currentIndex = MODE_ORDER.indexOf(currentMode);
  const nextIndex = (currentIndex + 1) % MODE_ORDER.length;
  return MODE_ORDER[nextIndex];
}

export function getModeConfig(mode: ChatMode): ChatModeConfig {
  return CHAT_MODES[mode];
}

// ============================================================================
// Tool Classifications
// ============================================================================

// Every tool of lib/llm/tools.ts is listed in exactly one of the three lists
// below (checked by tests/lib/chat-permissions.test.ts). Unknown names fall
// back to a confirmation in AUTO/DEMANDER and are forbidden in PLAN.

// Lectures et navigation : autorisées dans tous les modes (seuls outils exposés en PLAN)
export const READ_ONLY_TOOLS = [
  // Clients et contacts
  'list_clients',
  'get_client_overview',
  'list_contacts',
  'get_contact_for_context',
  'get_client_contacts_for_proposal',
  // Devis, factures, finances
  'list_quotes',
  'list_invoices',
  'get_financial_summary',
  'get_debts_to_suppliers',
  'list_payments',
  'get_client_payment_balance',
  'get_mission_payments',
  'get_invoice_payments',
  // Deals, missions, briefs, propositions
  'list_deals',
  'get_deal',
  'list_missions',
  'get_mission',
  'list_briefs',
  'list_brief_templates',
  'list_proposals',
  'list_proposal_templates',
  'proposal_list_pages',
  'get_proposal_public_link',
  'proposal_rewrite_content', // transforme un texte, n'écrit rien
  // Avis
  'list_reviews',
  'list_review_requests',
  // Tâches
  'get_entity_tasks',
  'list_task_templates',
  'list_task_template_categories',
  'get_task_template',
  // Agenda et e-mails
  'list_calendar_events',
  'find_free_slots',
  'list_inbox',
  'get_email',
  // Paramètres et modèles
  'get_company_settings',
  'list_custom_fields',
  'list_templates',
  'get_template_blocks',
  // Navigation (ouvre un onglet, ne modifie rien)
  'open_tab',
];

// Écritures sûres et réversibles : sans confirmation en AUTO, carte en DEMANDER
export const SAFE_WRITE_TOOLS = [
  'mark_email_handled',
  'create_client',
  'update_client',
  'create_contact',
  'update_contact',
  'update_client_contact',
  'link_contact_to_client',
  'unlink_contact_from_client',
  'create_deal',
  'update_deal_status',
  'create_mission',
  'update_mission_status', // sauf clôture/annulation : voir CONFIRM_WHEN
  'create_quote',
  'create_invoice',
  'update_invoice',
  'create_brief',
  'create_proposal',
  'create_proposal_template',
  'add_template_section',
  'set_proposal_recipients',
  'proposal_create_page',
  'proposal_update_page',
  'add_template_block',
  'update_template_block',
  'create_custom_field',
  'update_custom_field_value',
  'create_task_template',
  'update_task_template',
  'apply_task_template',
];

// Envois, argent, suppressions, statuts définitifs : toujours une carte de confirmation
export const CRITICAL_TOOLS = [
  'send_email',
  'send_custom_email',
  'reply_email',
  'create_calendar_event',
  'send_brief',
  'update_brief_status',
  'set_proposal_status',
  'update_quote_status',
  'update_invoice_status',
  'convert_quote_to_invoice',
  'mark_invoice_paid',
  'create_payment',
  'update_payment',
  'delete_payment',
  'create_review_request',
  'update_company_settings',
  'delete_custom_field',
  'remove_template_block',
  'delete_task_template',
];

/** Safe tools that still need a confirmation for some arguments */
const CONFIRM_WHEN: Record<string, (args: Record<string, unknown>) => boolean> = {
  // Clôturer ou annuler une mission : uniquement après validation
  update_mission_status: (args) => args.status === 'closed' || args.status === 'cancelled',
};

// ============================================================================
// Mode-Based Tool Permissions
// ============================================================================

export type ToolPermission = 'allowed' | 'confirm' | 'forbidden';

export function getToolPermission(
  tool: string,
  mode: ChatMode,
  args: Record<string, unknown> = {}
): ToolPermission {
  // En mode PLAN, seules les lectures sont autorisées
  if (mode === 'plan') {
    return READ_ONLY_TOOLS.includes(tool) ? 'allowed' : 'forbidden';
  }

  // En mode AUTO
  if (mode === 'auto') {
    if (READ_ONLY_TOOLS.includes(tool)) return 'allowed';
    if (SAFE_WRITE_TOOLS.includes(tool)) return CONFIRM_WHEN[tool]?.(args) ? 'confirm' : 'allowed';
    if (CRITICAL_TOOLS.includes(tool)) return 'confirm';
    return 'confirm'; // Par défaut, demander confirmation pour les outils inconnus
  }

  // En mode DEMANDER
  if (mode === 'demander') {
    if (READ_ONLY_TOOLS.includes(tool)) return 'allowed';
    return 'confirm'; // Tout le reste demande confirmation
  }

  return 'confirm';
}

// ============================================================================
// Mode-Specific Prompt Instructions
// ============================================================================

export function getModePromptInstructions(mode: ChatMode): string {
  switch (mode) {
    case 'plan':
      return `
## MODE ACTUEL: PLAN 📋

Tu es en mode PLAN. Tu dois:
1. ANALYSER la demande de l'utilisateur sans exécuter d'actions
2. PROPOSER un plan détaillé avec les étapes à réaliser
3. N'utiliser que des outils de LECTURE pour collecter le contexte

### Format de réponse en mode PLAN:

**📍 Contexte détecté**
[Liste les éléments pertinents trouvés: client, devis existants, propositions, etc.]

**📋 Plan proposé**
1. [Première action à réaliser]
2. [Deuxième action à réaliser]
3. [etc.]

**⚠️ Points d'attention**
[Risques ou confirmations nécessaires]

**👉 Prêt à exécuter ?**
Passez en mode AUTO ou DEMANDER pour lancer l'exécution.

### Outils autorisés en mode PLAN:
UNIQUEMENT les outils de lecture (list_*, get_*).
Tu ne peux PAS créer, modifier, envoyer ou supprimer quoi que ce soit.
`;

    case 'auto':
      return `
## MODE ACTUEL: AUTO ⚡

Tu es en mode AUTO. EXÉCUTE les actions sûres IMMÉDIATEMENT sans demander.

### RÈGLE FONDAMENTALE EN MODE AUTO:
NE DEMANDE PAS de confirmation pour les actions sûres. EXÉCUTE directement.
Après l'exécution, informe simplement l'utilisateur : "Facture créée : FAC-2025-042"

### Actions sûres (EXÉCUTION IMMÉDIATE - PAS DE CONFIRMATION):
- Créer/modifier des brouillons (devis, factures, propositions)
- Créer/modifier des clients et contacts
- Créer des todos
- Modifier des templates

MAUVAIS EXEMPLE ❌ : "Je vais créer une facture pour X. Confirmer ?"
BON EXEMPLE ✅ : [Appeler create_invoice] → "Facture FAC-2025-042 créée (3 000 €). L'envoyer ?"

### Actions critiques (envois, paiements, suppressions, statuts définitifs, clôture):
Appelle directement l'outil : l'application affiche elle-même une carte de confirmation
à l'utilisateur, qui valide ou annule. N'écris JAMAIS "Confirmer ?" dans ta réponse :
ce serait une double confirmation.
`;

    case 'demander':
      return `
## MODE ACTUEL: DEMANDER 🔒

Tu es en mode DEMANDER : chaque action d'écriture est validée par l'utilisateur.

### Règles:
- Les lectures (list_*, get_*, open_tab) s'exécutent sans confirmation.
- Pour une écriture, appelle directement l'outil avec des données complètes :
  l'application affiche une carte de confirmation (valider / annuler).
- N'écris JAMAIS "Confirmer ?" ni une liste "Oui / Modifier / Non" dans ta réponse :
  la carte suffit, sinon l'utilisateur confirme deux fois.
- UNE action d'écriture à la fois.
`;

    default:
      return '';
  }
}
