import type { ChatMode } from '@/lib/chat/modes';
import { getAgentTools, type AgentTool } from '@/lib/llm/claude/agent';
import { BASE_V2, modeSectionV2 } from './base';
import { PACKS_V2 } from './packs';
import { detectDomains, type Domain, type RouteInput } from './intent';

/** Prompt v2 is opt-in until validated: CHAT_PROMPT_V2=1 (or true) */
export function isPromptV2Enabled(): boolean {
  const v = (process.env.CHAT_PROMPT_V2 || '').toLowerCase();
  return v === '1' || v === 'true';
}

/** Reads every request may need: look-ups across domains and navigation */
export const CORE_TOOLS = [
  'list_clients', 'get_client_overview', 'list_contacts', 'get_contact_for_context',
  'list_deals', 'get_deal', 'list_missions', 'get_mission',
  'list_quotes', 'list_invoices', 'get_financial_summary', 'get_debts_to_suppliers',
  'list_payments', 'get_client_payment_balance', 'get_mission_payments', 'get_invoice_payments',
  'list_proposals', 'list_review_requests', 'get_entity_tasks',
  'get_company_settings', 'open_tab',
];

/** Tools each domain adds on top of CORE_TOOLS */
export const DOMAIN_TOOLS: Record<Domain, string[]> = {
  billing: [
    'create_invoice', 'update_invoice', 'update_invoice_status', 'mark_invoice_paid',
    'convert_quote_to_invoice', 'create_quote', 'update_quote_status',
    'create_payment', 'update_payment', 'delete_payment', 'send_email', 'send_custom_email',
  ],
  deals: [
    'create_deal', 'update_deal_status', 'create_mission', 'update_mission_status',
    'create_quote', 'convert_quote_to_invoice', 'create_invoice',
    'list_task_templates', 'apply_task_template',
  ],
  quotes: ['create_quote', 'update_quote_status', 'convert_quote_to_invoice', 'update_deal_status', 'create_mission', 'send_email'],
  proposals: [
    'list_proposal_templates', 'create_proposal_template', 'add_template_section', 'create_proposal',
    'get_client_contacts_for_proposal', 'set_proposal_recipients', 'set_proposal_status',
    'get_proposal_public_link', 'proposal_list_pages', 'proposal_create_page', 'proposal_update_page',
    'proposal_rewrite_content',
  ],
  briefs: ['list_brief_templates', 'create_brief', 'list_briefs', 'send_brief', 'update_brief_status'],
  reviews: ['create_review_request', 'list_reviews', 'send_custom_email'],
  email: ['send_email', 'send_custom_email', 'list_inbox', 'get_email', 'reply_email', 'mark_email_handled'],
  calendar: ['list_calendar_events', 'find_free_slots', 'create_calendar_event'],
  clients: [
    'create_client', 'update_client', 'create_contact', 'link_contact_to_client',
    'unlink_contact_from_client', 'update_contact', 'update_client_contact',
    'list_custom_fields', 'create_custom_field', 'update_custom_field_value', 'delete_custom_field',
  ],
  settings: [
    'update_company_settings', 'list_custom_fields', 'create_custom_field', 'update_custom_field_value',
    'delete_custom_field', 'list_templates', 'get_template_blocks', 'add_template_block',
    'update_template_block', 'remove_template_block',
  ],
  tasks: [
    'create_task_template', 'list_task_templates', 'list_task_template_categories', 'get_task_template',
    'update_task_template', 'delete_task_template', 'apply_task_template',
  ],
  report: ['list_inbox', 'list_calendar_events'],
  help: [],
};

export interface PromptV2 {
  stablePrompt: string;
  tools: AgentTool[];
  diagnostics: {
    domains: Domain[];
    fallback: boolean;
    promptChars: number;
    toolCount: number;
    toolChars: number;
  };
}

/**
 * Builds the cached part of the request (system prompt + tools) for one message.
 * Domains come in a fixed order and tools keep their definition order, so the
 * same routing always produces byte-identical text for the prompt cache.
 */
export function buildPromptV2(mode: ChatMode, input: RouteInput): PromptV2 {
  const { domains, fallback } = detectDomains(input);

  const allowed = getAgentTools(mode); // plan mode: read-only tools only
  let tools = allowed;
  if (!fallback) {
    const wanted = new Set(CORE_TOOLS);
    for (const d of domains) for (const t of DOMAIN_TOOLS[d]) wanted.add(t);
    tools = allowed.filter((t) => wanted.has(t.name));
  }

  const stablePrompt = [BASE_V2, modeSectionV2(mode), ...domains.map((d) => PACKS_V2[d])].join('\n\n');

  return {
    stablePrompt,
    tools,
    diagnostics: {
      domains,
      fallback,
      promptChars: stablePrompt.length,
      toolCount: tools.length,
      toolChars: JSON.stringify(tools).length,
    },
  };
}
