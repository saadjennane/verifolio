import { SupabaseClient } from '@supabase/supabase-js';
import { applySoleContactRule, SECOND_CONTACT_NOTICE } from '@/lib/contacts/sole-contact';
import { invalidRecipients, parseRecipients, sendCustomEmail, sendDocumentEmail } from '@/lib/email/agentEmail';
import { listInbox, getEmail, replyEmail, markEmailHandled } from '@/lib/gmail/tools';
import { listCalendarEventsTool, findFreeSlotsTool, createCalendarEventTool } from '@/lib/calendar/tools';
import type { ToolName } from './tools';
import { generateDocNumber, DEFAULT_PATTERNS } from '@/lib/numbering/generateDocNumber';
import { getCurrencySymbol } from '@/lib/utils/currency';
import { logActivity } from '@/lib/activity';
import type { ActivityEntityType, ActivityAction } from '@/lib/activity/types';
import {
  createTaskTemplate,
  listTaskTemplates,
  getTaskTemplate,
  updateTaskTemplate,
  deleteTaskTemplate,
  applyTaskTemplate,
  getEntityTasks,
  listTaskTemplateCategories,
  listTaskTemplateItemsByCategory,
  type TaskTemplateWithCounts,
  type TemplateTargetEntityType,
} from '@/lib/tasks/templates';
import type { TaskEntityType } from '@/lib/tasks/types';
import { DEFAULT_CURRENCY } from '@/lib/constants/locale';
import { isServiceType } from '@/lib/constants/service-types';
import { netToCollect, toVatWithholdingRate } from '@/lib/invoices/vatWithholding';
import { loadMissionFinancials, describeMissionFinancials } from '@/lib/missions/financials';
import { loadCollectedByInvoice, remainingOnInvoice, recordRemainingPayment } from '@/lib/invoices/collected';
import { daysOverdue, getOverdueDelayDays } from '@/lib/invoices/overdue';
import * as proposalLib from '@/lib/proposals';
import { appUrl } from '@/lib/config/appUrl';
import { createPerformanceDate } from '@/lib/performance/dates';
import { formatPerformanceDate } from '@/lib/performance/format';

type Supabase = SupabaseClient;

/** IDs shown to the model so it can chain tools (deal → mission → invoice, open_tab…) */
const idTag = (id: string | null | undefined) => (id ? ` [ID: ${id}]` : '');

/**
 * Finds one invoice by ID or number. An exact number wins; a partial number
 * is accepted only when it matches a single invoice (FA-1 must not hit FA-12).
 */
async function findInvoiceRef(
  supabase: Supabase,
  userId: string | null,
  ref: { id?: unknown; numero?: unknown }
): Promise<{ invoice: Record<string, any> } | { error: string }> { // eslint-disable-line @typescript-eslint/no-explicit-any
  const cols = '*, client:clients(nom)';
  if (typeof ref.id === 'string' && ref.id) {
    let q = supabase.from('invoices').select(cols).eq('id', ref.id).is('deleted_at', null);
    if (userId) q = q.eq('user_id', userId);
    const { data } = await q.maybeSingle();
    return data ? { invoice: data } : { error: 'Facture non trouvée.' };
  }
  if (typeof ref.numero !== 'string' || !ref.numero.trim()) {
    return { error: "Précisez l'ID ou le numéro de la facture." };
  }
  const numero = ref.numero.trim();
  let q = supabase.from('invoices').select(cols).ilike('numero', `%${numero}%`).is('deleted_at', null).limit(10);
  if (userId) q = q.eq('user_id', userId);
  const { data } = await q;
  const rows = data || [];
  const exact = rows.filter(r => String(r.numero).toLowerCase() === numero.toLowerCase());
  if (exact.length === 1) return { invoice: exact[0] };
  if (rows.length === 1) return { invoice: rows[0] };
  if (rows.length === 0) return { error: `Facture "${numero}" non trouvée.` };
  return { error: `Plusieurs factures correspondent à "${numero}" : ${rows.map(r => r.numero).join(', ')}. Précisez le numéro exact.` };
}

/** A sent invoice whose amount due is fully collected becomes paid */
async function settleInvoiceIfPaid(supabase: Supabase, invoiceId: string): Promise<{ status: string; remaining: number } | null> {
  const { data: inv } = await supabase
    .from('invoices')
    .select('id, status, total_ttc, amount_due')
    .eq('id', invoiceId)
    .maybeSingle();
  if (!inv) return null;
  const collected = (await loadCollectedByInvoice(supabase, [inv.id])).get(inv.id) || 0;
  const remaining = remainingOnInvoice(inv, collected);
  if (inv.status === 'envoyee' && remaining <= 0.009) {
    await supabase.from('invoices').update({ status: 'payee' }).eq('id', inv.id);
    return { status: 'payee', remaining: 0 };
  }
  return { status: inv.status, remaining };
}

/** Amount with French separators and the right currency (MAD by default, never a hard-coded €) */
function money(amount: number | string | null | undefined, currency?: string | null): string {
  const n = Number(amount) || 0;
  return `${n.toLocaleString('fr-FR', { minimumFractionDigits: 0, maximumFractionDigits: 2 })} ${getCurrencySymbol(currency)}`;
}

// Mapping des tools vers les types d'entité pour le logging
const TOOL_TO_ENTITY: Record<string, { entityType: ActivityEntityType; action: ActivityAction }> = {
  create_client: { entityType: 'client', action: 'create' },
  update_client: { entityType: 'client', action: 'update' },
  create_contact: { entityType: 'contact', action: 'create' },
  update_contact: { entityType: 'contact', action: 'update' },
  create_deal: { entityType: 'deal', action: 'create' },
  update_deal_status: { entityType: 'deal', action: 'update' },
  create_mission: { entityType: 'mission', action: 'create' },
  update_mission_status: { entityType: 'mission', action: 'update' },
  create_quote: { entityType: 'quote', action: 'create' },
  create_invoice: { entityType: 'invoice', action: 'create' },
  convert_quote_to_invoice: { entityType: 'invoice', action: 'create' },
  mark_invoice_paid: { entityType: 'invoice', action: 'update' },
  create_proposal: { entityType: 'proposal', action: 'create' },
  set_proposal_status: { entityType: 'proposal', action: 'update' },
  create_brief: { entityType: 'brief', action: 'create' },
  send_brief: { entityType: 'brief', action: 'update' },
  create_review_request: { entityType: 'review_request', action: 'create' },
  create_payment: { entityType: 'payment', action: 'create' },
  update_payment: { entityType: 'payment', action: 'update' },
  delete_payment: { entityType: 'payment', action: 'delete' },
};

// Extraire le titre de l'entité depuis le résultat
function extractEntityTitle(toolName: string, result: ToolResult): string {
  const data = result.data as Record<string, unknown> | undefined;
  if (!data) return 'Sans titre';

  // Chercher le titre dans différents champs possibles
  if (data.nom) return data.nom as string;
  if (data.title) return data.title as string;
  if (data.numero) return data.numero as string;
  if (data.name) return data.name as string;

  return 'Sans titre';
}

// Extraire l'ID de l'entité depuis le résultat
function extractEntityId(result: ToolResult): string | null {
  const data = result.data as Record<string, unknown> | undefined;
  if (!data) return null;
  return (data.id as string) || null;
}

interface ToolResult {
  success: boolean;
  data?: unknown;
  message: string;
}

export async function executeToolCall(
  supabase: Supabase,
  userId: string | null,
  toolName: ToolName,
  args: Record<string, unknown>
): Promise<ToolResult> {
  // Aucune action sans utilisateur authentifié : les données sont toutes rattachées à un user_id.
  if (!userId) {
    return { success: false, message: 'Utilisateur non authentifié' };
  }
  const result = await executeToolCallInternal(supabase, userId, toolName, args);

  // Log activity for CRUD operations from assistant
  if (result.success && TOOL_TO_ENTITY[toolName]) {
    const { entityType, action } = TOOL_TO_ENTITY[toolName];
    const entityId = extractEntityId(result);
    const entityTitle = extractEntityTitle(toolName, result);

    if (entityId) {
      await logActivity({
        action,
        entity_type: entityType,
        entity_id: entityId,
        entity_title: entityTitle,
        source: 'assistant',
        ...(typeof args.status === 'string' ? { changes: { status: { old: null, new: args.status } } } : {}),
      });
    }
  }

  return result;
}

async function executeToolCallInternal(
  supabase: Supabase,
  userId: string | null,
  toolName: ToolName,
  args: Record<string, unknown>
): Promise<ToolResult> {
  switch (toolName) {
    case 'create_client':
      return await createClient(supabase, userId, args);
    case 'list_clients':
      return await listClients(supabase, userId);
    case 'update_client':
      return await updateClient(supabase, userId, args);
    case 'get_client_overview':
      return await getClientOverview(supabase, userId, args);
    case 'create_quote':
      return await createQuote(supabase, userId, args);
    case 'list_quotes':
      return await listQuotes(supabase, userId, args);
    case 'update_quote_status':
      return await updateQuoteStatus(supabase, userId, args);
    case 'create_invoice':
      return await createInvoice(supabase, userId, args);
    case 'list_invoices':
      return await listInvoices(supabase, userId, args);
    case 'update_invoice':
      return await updateInvoice(supabase, userId, args);
    case 'update_invoice_status':
      return await updateInvoiceStatus(supabase, userId, args);
    case 'convert_quote_to_invoice':
      return await convertQuoteToInvoice(supabase, userId, args);
    case 'mark_invoice_paid':
      return await markInvoicePaid(supabase, userId, args);
    case 'send_email':
      return await sendEmailTool(supabase, userId, args);
    case 'send_custom_email':
      return await sendCustomEmailTool(supabase, userId, args);
    case 'list_calendar_events':
      return await listCalendarEventsTool(supabase, userId as string, args);
    case 'find_free_slots':
      return await findFreeSlotsTool(supabase, userId as string, args);
    case 'create_calendar_event':
      return await createCalendarEventTool(supabase, userId as string, args);
    case 'list_inbox':
      return userId ? await listInbox(supabase, userId, args) : { success: false, message: 'Utilisateur non authentifié' };
    case 'get_email':
      return userId ? await getEmail(supabase, userId, args) : { success: false, message: 'Utilisateur non authentifié' };
    case 'reply_email':
      return userId ? await replyEmail(supabase, userId, args) : { success: false, message: 'Utilisateur non authentifié' };
    case 'mark_email_handled':
      return userId ? await markEmailHandled(supabase, userId, args) : { success: false, message: 'Utilisateur non authentifié' };
    case 'get_financial_summary':
      return await getFinancialSummary(supabase, userId, args);
    case 'get_debts_to_suppliers':
      return await getDebtsToSuppliers(supabase, userId, args);
    case 'get_company_settings':
      return await getCompanySettings(supabase, userId);
    case 'update_company_settings':
      return await updateCompanySettings(supabase, userId, args);
    case 'list_custom_fields':
      return await listCustomFields(supabase, userId, args);
    case 'create_custom_field':
      return await createCustomField(supabase, userId, args);
    case 'update_custom_field_value':
      return await updateCustomFieldValue(supabase, userId, args);
    case 'delete_custom_field':
      return await deleteCustomField(supabase, userId, args);
    case 'list_templates':
      return await listTemplates();
    case 'get_template_blocks':
      return await getTemplateBlocks();
    case 'add_template_block':
      return await addTemplateBlock();
    case 'update_template_block':
      return await updateTemplateBlock();
    case 'remove_template_block':
      return await removeTemplateBlock();
    case 'create_contact':
      return await createContact(supabase, userId, args);
    case 'list_contacts':
      return await listContacts(supabase, userId, args);
    case 'link_contact_to_client':
      return await linkContactToClient(supabase, userId, args);
    case 'unlink_contact_from_client':
      return await unlinkContactFromClient(supabase, userId, args);
    case 'update_contact':
      return await updateContact(supabase, userId, args);
    case 'update_client_contact':
      return await updateClientContact(supabase, userId, args);
    case 'get_contact_for_context':
      return await getContactForContext(supabase, userId, args);
    case 'list_proposal_templates':
      return await listProposalTemplates(supabase, userId);
    case 'create_proposal_template':
      return await createProposalTemplate(supabase, userId, args);
    case 'add_template_section':
      return await addProposalTemplateSection(supabase, userId, args);
    case 'list_proposals':
      return await listProposalsHandler(supabase, userId, args);
    case 'create_proposal':
      return await createProposalHandler(supabase, userId, args);
    case 'get_client_contacts_for_proposal':
      return await getClientContactsForProposal(supabase, userId, args);
    case 'set_proposal_recipients':
      return await setProposalRecipientsHandler(supabase, userId, args);
    case 'set_proposal_status':
      return await setProposalStatusHandler(supabase, userId, args);
    case 'get_proposal_public_link':
      return await getProposalPublicLink(supabase, userId, args);
    case 'proposal_create_page':
      return await proposalCreatePage(supabase, userId, args);
    case 'proposal_update_page':
      return await proposalUpdatePage(supabase, userId, args);
    case 'proposal_list_pages':
      return await proposalListPages(supabase, userId, args);
    case 'proposal_rewrite_content':
      return await proposalRewriteContent(args);
    // Deal tools
    case 'create_deal':
      return await createDeal(supabase, userId, args);
    case 'list_deals':
      return await listDeals(supabase, userId, args);
    case 'get_deal':
      return await getDeal(supabase, userId, args);
    case 'update_deal_status':
      return await updateDealStatus(supabase, userId, args);
    // Mission tools
    case 'create_mission':
      return await createMission(supabase, userId, args);
    case 'list_missions':
      return await listMissions(supabase, userId, args);
    case 'get_mission':
      return await getMission(supabase, userId, args);
    case 'update_mission_status':
      return await updateMissionStatus(supabase, userId, args);
    // Brief tools
    case 'list_brief_templates':
      return await listBriefTemplates(supabase, userId);
    case 'create_brief':
      return await createBrief(supabase, userId, args);
    case 'list_briefs':
      return await listBriefs(supabase, userId, args);
    case 'send_brief':
      return await sendBrief(supabase, userId, args);
    case 'update_brief_status':
      return await updateBriefStatus(supabase, userId, args);
    // Review tools
    case 'create_review_request':
      return await createReviewRequest(supabase, userId, args);
    case 'list_reviews':
      return await listReviews(supabase, userId, args);
    case 'list_review_requests':
      return await listReviewRequests(supabase, userId, args);
    // Payment tools
    case 'create_payment':
      return await createPayment(supabase, userId, args);
    case 'list_payments':
      return await listPaymentsHandler(supabase, userId, args);
    case 'update_payment':
      return await updatePaymentHandler(supabase, userId, args);
    case 'delete_payment':
      return await deletePaymentHandler(supabase, userId, args);
    case 'get_client_payment_balance':
      return await getClientPaymentBalanceHandler(supabase, userId, args);
    case 'get_mission_payments':
      return await getMissionPaymentsHandler(supabase, userId, args);
    case 'get_invoice_payments':
      return await getInvoicePaymentsHandler(supabase, userId, args);
    // Task template tools
    case 'create_task_template':
      return await createTaskTemplateHandler(supabase, userId, args);
    case 'list_task_templates':
      return await listTaskTemplatesHandler(supabase, userId, args);
    case 'list_task_template_categories':
      return await listTaskTemplateCategoriesHandler(supabase, userId);
    case 'get_task_template':
      return await getTaskTemplateHandler(supabase, userId, args);
    case 'update_task_template':
      return await updateTaskTemplateHandler(supabase, userId, args);
    case 'delete_task_template':
      return await deleteTaskTemplateHandler(supabase, userId, args);
    case 'apply_task_template':
      return await applyTaskTemplateHandler(supabase, userId, args);
    case 'get_entity_tasks':
      return await getEntityTasksHandler(supabase, userId, args);
    // UI Navigation
    case 'open_tab':
      return openTabHandler(args);
    default:
      return { success: false, message: `Outil inconnu: ${toolName}` };
  }
}

async function createClient(
  supabase: Supabase,
  userId: string | null,
  args: Record<string, unknown>
): Promise<ToolResult> {
  const { type, nom, email, telephone, adresse, custom_fields } = args;

  if (!type || !nom) {
    return { success: false, message: 'Le type et le nom sont requis' };
  }

  const { data, error } = await supabase
    .from('clients')
    .insert({
      user_id: userId || null,
      type: type as 'particulier' | 'entreprise',
      nom: nom as string,
      email: (email as string) || null,
      telephone: (telephone as string) || null,
      adresse: (adresse as string) || null,
    })
    .select()
    .single();

  if (error) {
    return { success: false, message: `Erreur: ${error.message}` };
  }

  // Save custom field values if provided
  const customFieldsData = custom_fields as Record<string, string> | undefined;
  if (customFieldsData && Object.keys(customFieldsData).length > 0) {
    // Get all active custom fields for clients
    const { data: fields } = await supabase
      .from('custom_fields')
      .select('id, label')
      .eq('user_id', userId)
      .eq('scope', 'client')
      .eq('is_active', true);

    if (fields) {
      // Create a map from label (lowercase) to field id
      const fieldMap = new Map<string, string>();
      for (const f of fields) {
        fieldMap.set(f.label.toLowerCase(), f.id);
      }

      // Save each custom field value
      for (const [label, value] of Object.entries(customFieldsData)) {
        const fieldId = fieldMap.get(label.toLowerCase());
        if (fieldId && value) {
          await supabase.from('custom_field_values').upsert(
            {
              user_id: userId,
              field_id: fieldId,
              entity_type: 'client',
              entity_id: data.id,
              value_text: value,
            },
            { onConflict: 'user_id,field_id,entity_type,entity_id' }
          );
        }
      }
    }
  }

  return {
    success: true,
    data,
    message: `Client "${data.nom}" créé avec succès (${data.type}).\n(ID: ${data.id})`,
  };
}

async function listClients(supabase: Supabase, userId: string | null): Promise<ToolResult> {
  let query = supabase.from('clients').select('*').is('deleted_at', null).order('nom');

  // Filtrer par userId seulement si connecté
  if (userId) {
    query = query.eq('user_id', userId);
  }

  const { data, error } = await query;

  if (error) {
    return { success: false, message: `Erreur: ${error.message}` };
  }

  if (!data || data.length === 0) {
    return { success: true, data: [], message: 'Aucun client trouvé.' };
  }

  const clientList = data
    .map(c => `- ${c.nom}${idTag(c.id)} (${c.type}${c.is_supplier ? ', fournisseur' : ''})${c.email ? ` - ${c.email}` : ''}`)
    .join('\n');

  return {
    success: true,
    data,
    message: `${data.length} client(s) trouvé(s):\n${clientList}`,
  };
}

async function findClientByName(
  supabase: Supabase,
  userId: string | null,
  name: string
): Promise<{ id: string; nom: string; email: string | null } | null> {
  let query = supabase
    .from('clients')
    .select('id, nom, email')
    .ilike('nom', `%${name}%`)
    .limit(1);

  if (userId) {
    query = query.eq('user_id', userId);
  }

  const { data } = await query.single();

  return data;
}

async function updateClient(
  supabase: Supabase,
  userId: string | null,
  args: Record<string, unknown>
): Promise<ToolResult> {
  const { client_id, client_name, email, telephone, adresse, custom_fields } = args;

  // Find client by ID or name
  let clientId = client_id as string | undefined;
  let clientData: { id: string; nom: string } | null = null;

  if (!clientId && client_name) {
    const found = await findClientByName(supabase, userId, client_name as string);
    if (found) {
      clientId = found.id;
      clientData = found;
    }
  }

  if (!clientId) {
    return { success: false, message: 'Client non trouvé. Précisez le nom ou l\'ID du client.' };
  }

  // Build update object with only provided fields
  const updates: Record<string, unknown> = {};
  if (email !== undefined) updates.email = email;
  if (telephone !== undefined) updates.telephone = telephone;
  if (adresse !== undefined) updates.adresse = adresse;

  // Update client basic fields if any
  if (Object.keys(updates).length > 0) {
    const { error } = await supabase
      .from('clients')
      .update(updates)
      .eq('id', clientId)
      .eq('user_id', userId);

    if (error) {
      return { success: false, message: `Erreur: ${error.message}` };
    }
  }

  // Update custom field values if provided
  const customFieldsData = custom_fields as Record<string, string> | undefined;
  if (customFieldsData && Object.keys(customFieldsData).length > 0) {
    const { data: fields } = await supabase
      .from('custom_fields')
      .select('id, label')
      .eq('user_id', userId)
      .eq('scope', 'client')
      .eq('is_active', true);

    if (fields) {
      const fieldMap = new Map<string, string>();
      for (const f of fields) {
        fieldMap.set(f.label.toLowerCase(), f.id);
      }

      for (const [label, value] of Object.entries(customFieldsData)) {
        const fieldId = fieldMap.get(label.toLowerCase());
        if (fieldId && value) {
          await supabase.from('custom_field_values').upsert(
            {
              user_id: userId,
              field_id: fieldId,
              entity_type: 'client',
              entity_id: clientId,
              value_text: value,
            },
            { onConflict: 'user_id,field_id,entity_type,entity_id' }
          );
        }
      }
    }
  }

  // Get updated client data
  const { data: updatedClient } = await supabase
    .from('clients')
    .select('*')
    .eq('id', clientId)
    .single();

  const updatedFields = [
    ...Object.keys(updates),
    ...(customFieldsData ? Object.keys(customFieldsData) : []),
  ];

  return {
    success: true,
    data: updatedClient,
    message: `Client "${updatedClient?.nom || clientData?.nom}" mis à jour (${updatedFields.join(', ')}).`,
  };
}

async function getClientOverview(
  supabase: Supabase,
  userId: string | null,
  args: Record<string, unknown>
): Promise<ToolResult> {
  if (!userId) {
    return {
      success: false,
      message: 'Vous devez être connecté pour voir les informations client.',
    };
  }

  const { client_id, client_name } = args;

  // Find client by ID or name
  let clientId = client_id as string | undefined;
  let client: { id: string; nom: string; email: string | null; telephone: string | null } | null = null;

  if (clientId) {
    const { data } = await supabase
      .from('clients')
      .select('id, nom, email, telephone')
      .eq('id', clientId)
      .eq('user_id', userId)
      .is('deleted_at', null)
      .single();
    client = data;
  } else if (client_name) {
    const found = await findClientByName(supabase, userId, client_name as string);
    if (found) {
      clientId = found.id;
      const { data } = await supabase
        .from('clients')
        .select('id, nom, email, telephone')
        .eq('id', found.id)
        .single();
      client = data;
    }
  }

  if (!client || !clientId) {
    return {
      success: false,
      message: client_name
        ? `Client "${client_name}" non trouvé. Vérifiez le nom ou utilisez list_clients pour voir les clients existants.`
        : 'Précisez le nom du client pour voir sa situation.',
    };
  }

  // Fetch all related data in parallel
  const [dealsResult, missionsResult, quotesResult, invoicesResult, contactsResult] = await Promise.all([
    supabase
      .from('deals')
      .select('id, title, status, estimated_amount, final_amount, mission_id, created_at')
      .eq('client_id', clientId)
      .eq('user_id', userId)
      .is('deleted_at', null)
      .order('created_at', { ascending: false })
      .limit(15),
    supabase
      .from('missions')
      .select('id, title, status, estimated_amount, final_amount, deal_id, created_at')
      .eq('client_id', clientId)
      .eq('user_id', userId)
      .is('deleted_at', null)
      .order('created_at', { ascending: false })
      .limit(15),
    supabase
      .from('quotes')
      .select('id, numero, status, total_ttc, deal_id, created_at')
      .eq('client_id', clientId)
      .eq('user_id', userId)
      .is('deleted_at', null)
      .order('created_at', { ascending: false })
      .limit(15),
    supabase
      .from('invoices')
      .select('id, numero, status, total_ht, total_ttc, amount_due, devise, date_emission, date_echeance, created_at')
      .eq('client_id', clientId)
      .eq('user_id', userId)
      .is('deleted_at', null)
      .order('date_emission', { ascending: false })
      .limit(30),
    supabase
      .from('client_contacts')
      .select('is_primary, role, contact:contacts(id, nom, prenom, email, telephone)')
      .eq('client_id', clientId),
  ]);

  const deals = dealsResult.data || [];
  const missions = missionsResult.data || [];
  const quotes = quotesResult.data || [];
  const invoices = (invoicesResult.data || []).filter(i => i.status !== 'annulee');

  type ContactRow = { is_primary: boolean; role: string | null; contact: unknown };
  const contacts = ((contactsResult.data || []) as ContactRow[])
    .map(cc => {
      const c = (Array.isArray(cc.contact) ? cc.contact[0] : cc.contact) as
        | { id: string; nom?: string; prenom?: string; email?: string | null }
        | undefined;
      return c ? { ...c, is_primary: cc.is_primary, role: cc.role } : null;
    })
    .filter((c): c is NonNullable<typeof c> => !!c)
    .sort((a, b) => Number(b.is_primary) - Number(a.is_primary));

  // Real collections per invoice
  const [collected, overdueDays] = await Promise.all([
    loadCollectedByInvoice(supabase, invoices.map(i => i.id)),
    getOverdueDelayDays(supabase),
  ]);
  const invoiceLines = invoices.map(i => {
    const remaining = remainingOnInvoice(i, collected.get(i.id) || 0);
    return { ...i, remaining, daysLate: daysOverdue(i, remaining, new Date(), overdueDays) };
  });
  const unpaid = invoiceLines.filter(i => i.remaining > 0);
  const totalUnpaid = unpaid.reduce((s, i) => s + i.remaining, 0);
  const issued = invoiceLines.filter(i => i.status === 'envoyee' || i.status === 'payee');
  const totalInvoicedHt = issued.reduce((s, i) => s + (Number(i.total_ht) || 0), 0);

  const financials = await loadMissionFinancials(supabase, missions);
  const dealLabels: Record<string, string> = { new: 'Nouveau', draft: 'En préparation', sent: 'Envoyé', won: 'Gagné', lost: 'Perdu', archived: 'Archivé' };
  const missionLabels: Record<string, string> = { in_progress: 'En cours', delivered: 'Livrée', to_invoice: 'À facturer', invoiced: 'Facturée', paid: 'Payée', closed: 'Clôturée', cancelled: 'Annulée' };

  let message = `## Situation de ${client.nom}${idTag(client.id)}\n\n`;
  message += `**Coordonnées** : ${client.email || "pas d'e-mail"}${client.telephone ? ` | ${client.telephone}` : ''}\n`;
  if (contacts.length > 0) {
    message += `**Contacts** : ${contacts
      .map(c => `${[c.prenom, c.nom].filter(Boolean).join(' ')}${c.is_primary ? ' (principal)' : ''}${c.role ? `, ${c.role}` : ''}${c.email ? ` <${c.email}>` : ''}${idTag(c.id)}`)
      .join(' ; ')}\n`;
  }
  message += '\n';

  message += `### Deals (${deals.length})\n`;
  message += deals.length
    ? deals
        .map(d => `• ${d.title}${idTag(d.id)} – ${dealLabels[d.status] || d.status}${d.final_amount || d.estimated_amount ? ` – ${money(d.final_amount || d.estimated_amount)} HT` : ''}${d.mission_id ? ` – mission${idTag(d.mission_id)}` : ''}`)
        .join('\n') + '\n\n'
    : 'Aucun deal avec ce client.\n\n';

  message += `### Missions (${missions.length})\n`;
  message += missions.length
    ? missions
        .map(m => {
          const f = financials.get(m.id);
          return `• ${m.title}${idTag(m.id)} – ${missionLabels[m.status] || m.status}${f ? `\n  ${describeMissionFinancials(f, n => money(n))}` : ''}`;
        })
        .join('\n') + '\n\n'
    : 'Aucune mission avec ce client.\n\n';

  const openQuotes = quotes.filter(q => q.status === 'brouillon' || q.status === 'envoye');
  if (openQuotes.length > 0) {
    message += `### Devis en attente (${openQuotes.length})\n`;
    message += openQuotes.map(q => `• ${q.numero || 'Sans numéro'}${idTag(q.id)} – ${money(q.total_ttc)} TTC (${q.status})`).join('\n') + '\n\n';
  }

  message += `### Finances\n`;
  message += `**Facturé** : ${money(totalInvoicedHt)} HT (${issued.length} facture(s) émise(s))\n`;
  if (unpaid.length > 0) {
    message += `**Reste dû** : ${money(totalUnpaid)}\n`;
    message += unpaid
      .map(i => `• ${i.numero}${idTag(i.id)} – reste ${money(i.remaining, i.devise)} (émise le ${i.date_emission})${i.daysLate > 0 ? ` ⚠️ en retard de ${i.daysLate} j` : ''}`)
      .join('\n');
  } else {
    message += '**Reste dû** : aucun, ce client est à jour.';
  }
  const drafts = invoiceLines.filter(i => i.status === 'brouillon');
  if (drafts.length > 0) message += `\n**Brouillons de facture** : ${drafts.map(i => `${i.numero}${idTag(i.id)}`).join(', ')}`;

  // Invoices of this client's missions addressed to another entity (e.g. a group's
  // subsidiaries): shown apart so the mission figures and the debt line up
  const ownIds = new Set(invoices.map(i => i.id));
  const missionIds = missions.map(m => m.id);
  let otherLines: Array<{ id: string; numero: string; status: string; devise: string | null; date_emission: string | null; remaining: number; daysLate: number; billedTo: string }> = [];
  if (missionIds.length > 0) {
    const [direct, linked] = await Promise.all([
      supabase.from('invoices').select('id').in('mission_id', missionIds).is('deleted_at', null),
      supabase.from('mission_invoices').select('invoice_id').in('mission_id', missionIds),
    ]);
    const otherIds = [
      ...new Set([...(direct.data || []).map(r => r.id as string), ...(linked.data || []).map(r => r.invoice_id as string)]),
    ].filter(id => !ownIds.has(id));
    if (otherIds.length > 0) {
      const { data: others } = await supabase
        .from('invoices')
        .select('id, numero, status, total_ttc, amount_due, devise, date_emission, date_echeance, client:clients!invoices_client_id_fkey(nom)')
        .in('id', otherIds)
        .is('deleted_at', null)
        .neq('status', 'annulee');
      const otherCollected = await loadCollectedByInvoice(supabase, (others || []).map(i => i.id));
      otherLines = (others || []).map(i => {
        const remaining = remainingOnInvoice(i, otherCollected.get(i.id) || 0);
        const billed = (Array.isArray(i.client) ? i.client[0] : i.client) as { nom?: string } | null;
        return { ...i, remaining, daysLate: daysOverdue(i, remaining, new Date(), overdueDays), billedTo: billed?.nom || 'autre client' };
      });
    }
  }
  if (otherLines.length > 0) {
    const otherUnpaid = otherLines.filter(i => i.remaining > 0);
    message += `\n\n### Factures de ses missions adressées à d'autres entités (${otherLines.length})\n`;
    message += otherLines
      .map(i => `• ${i.numero}${idTag(i.id)} – facturée à ${i.billedTo} – ${i.status === 'payee' || i.remaining <= 0 ? 'réglée' : `reste ${money(i.remaining, i.devise)}`}${i.daysLate > 0 ? ` ⚠️ en retard de ${i.daysLate} j` : ''}`)
      .join('\n');
    if (otherUnpaid.length > 0) {
      message = message.replace('**Reste dû** : aucun, ce client est à jour.', '**Reste dû** : aucun sur les factures à son nom.');
      message += `\n**Reste dû sur ses missions via ces entités** : ${money(otherUnpaid.reduce((s, i) => s + i.remaining, 0))}`;
    }
  }

  return {
    success: true,
    data: { client, contacts, deals, missions, quotes, invoices: invoiceLines, otherInvoices: otherLines, totalUnpaid, totalInvoicedHt },
    message,
  };
}

async function createQuote(
  supabase: Supabase,
  userId: string | null,
  args: Record<string, unknown>
): Promise<ToolResult> {
  let clientId = args.client_id as string | undefined;
  let clientName = args.client_name as string | undefined;
  const dealId = args.deal_id as string | undefined;
  const items = args.items as Array<{
    description: string;
    quantite: number;
    prix_unitaire: number;
    tva_rate?: number;
  }>;
  const notes = args.notes as string | undefined;

  if (!items || items.length === 0) {
    return { success: false, message: 'Au moins une ligne est requise' };
  }

  // Vérifier que deal_id est fourni (obligatoire)
  if (!dealId) {
    return {
      success: false,
      message: 'deal_id obligatoire. À quel deal/opportunité veux-tu rattacher ce devis ? Utilise list_deals pour voir les deals existants, ou crée un nouveau deal.',
    };
  }

  // Détecter si client_id contient un nom au lieu d'un UUID
  const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (clientId && !uuidPattern.test(clientId)) {
    // client_id contient probablement un nom, pas un UUID
    clientName = clientId;
    clientId = undefined;
  }

  // Rechercher le client par nom si pas d'ID valide
  if (!clientId && clientName) {
    const client = await findClientByName(supabase, userId, clientName);
    if (client) {
      clientId = client.id;
    } else {
      return {
        success: false,
        message: `Client "${clientName}" non trouvé. Voulez-vous le créer ?`,
      };
    }
  }

  if (!clientId) {
    return { success: false, message: 'Veuillez spécifier un client' };
  }

  // Vérifier que le deal existe
  let dealName = '';
  if (dealId) {
    const { data: deal } = await supabase
      .from('deals')
      .select('title')
      .eq('id', dealId)
      .eq('user_id', userId)
      .is('deleted_at', null)
      .maybeSingle();

    if (!deal) {
      return { success: false, message: `Deal non trouvé${idTag(dealId)}. Utilise list_deals pour trouver le bon deal.` };
    }
    dealName = deal.title;
  }

  // Récupérer les paramètres company
  const { data: company } = userId
    ? await supabase
        .from('companies')
        .select('quote_number_pattern, default_tax_rate, default_currency')
        .eq('user_id', userId)
        .single()
    : { data: null };

  const pattern = company?.quote_number_pattern || DEFAULT_PATTERNS.quote;
  const defaultTva = company?.default_tax_rate || 20;
  const currency = company?.default_currency || DEFAULT_CURRENCY;

  // Générer le numéro avec le nouveau système
  let numero: string;
  try {
    numero = await generateDocNumber({
      supabase,
      userId: userId as string, // garanti non nul par executeToolCall
      docType: 'quote',
      pattern,
      date: new Date(),
    });
  } catch (error) {
    return {
      success: false,
      message: `Erreur de numérotation: ${error instanceof Error ? error.message : 'Erreur inconnue'}`,
    };
  }

  // Calculer les totaux
  let totalHT = 0;
  let totalTVA = 0;

  const lineItems = items.map((item, index) => {
    const tvaRate = item.tva_rate ?? defaultTva;
    const ht = item.quantite * item.prix_unitaire;
    const tva = ht * (tvaRate / 100);
    totalHT += ht;
    totalTVA += tva;

    return {
      description: item.description,
      quantite: item.quantite,
      prix_unitaire: item.prix_unitaire,
      tva_rate: tvaRate,
      montant_ht: ht,
      montant_tva: tva,
      montant_ttc: ht + tva,
      ordre: index,
    };
  });

  // Créer le devis
  const { data: quote, error: quoteError } = await supabase
    .from('quotes')
    .insert({
      user_id: userId || null,
      client_id: clientId,
      deal_id: dealId || null,
      numero,
      date_emission: new Date().toISOString().split('T')[0],
      status: 'brouillon',
      devise: currency,
      total_ht: totalHT,
      total_tva: totalTVA,
      total_ttc: totalHT + totalTVA,
      notes: notes || null,
    })
    .select('*, client:clients(nom)')
    .single();

  if (quoteError || !quote) {
    return { success: false, message: `Erreur: ${quoteError?.message}` };
  }

  // Ajouter les lignes
  const lineItemsWithQuoteId = lineItems.map(item => ({
    ...item,
    quote_id: quote.id,
  }));

  await supabase.from('quote_line_items').insert(lineItemsWithQuoteId);

  // Note: Le compteur est maintenant géré automatiquement par generateDocNumber

  const clientNom = (quote.client as { nom: string })?.nom || 'Client';

  const dealInfo = dealName ? `\nDeal: ${dealName}` : '';
  return {
    success: true,
    data: quote,
    message: `Devis ${numero} créé pour ${clientNom}.${dealInfo}\nTotal: ${(totalHT + totalTVA).toFixed(2)} ${getCurrencySymbol(currency)} TTC\n(ID: ${quote.id})`,
  };
}

async function listQuotes(
  supabase: Supabase,
  userId: string | null,
  args: Record<string, unknown>
): Promise<ToolResult> {
  const status = args.status as string | undefined;

  let query = supabase
    .from('quotes')
    .select('*, client:clients(nom), deal:deals(title)')
    .is('deleted_at', null)
    .order('created_at', { ascending: false });

  if (userId) {
    query = query.eq('user_id', userId);
  }

  if (status) {
    query = query.eq('status', status);
  }

  const { data, error } = await query.limit(10);

  if (error) {
    return { success: false, message: `Erreur: ${error.message}` };
  }

  if (!data || data.length === 0) {
    return { success: true, data: [], message: 'Aucun devis trouvé.' };
  }

  const quoteList = data.map(q => {
    const clientNom = (q.client as { nom: string })?.nom || 'N/A';
    const currencySymbol = getCurrencySymbol(q.devise);
    const dealTitle = (q.deal as { title?: string } | null)?.title;
    return `- ${q.numero}${idTag(q.id)}: ${clientNom}${dealTitle ? ` (deal « ${dealTitle} »${idTag(q.deal_id)})` : ''} - ${Number(q.total_ttc).toFixed(2)} ${currencySymbol} TTC (${q.status})`;
  }).join('\n');

  return {
    success: true,
    data,
    message: `${data.length} devis trouvé(s):\n${quoteList}`,
  };
}

async function updateQuoteStatus(
  supabase: Supabase,
  userId: string | null,
  args: Record<string, unknown>
): Promise<ToolResult> {
  const { quote_id, quote_numero, status } = args;

  if (!status) {
    return { success: false, message: 'Le nouveau statut est requis.' };
  }

  const validStatuses = ['brouillon', 'envoye', 'accepted', 'refused'];
  if (!validStatuses.includes(status as string)) {
    return { success: false, message: `Statut invalide. Valeurs possibles: ${validStatuses.join(', ')}` };
  }

  // Find quote by ID or numero
  let quoteId = quote_id as string | undefined;

  if (!quoteId && quote_numero) {
    const { data: found } = await supabase
      .from('quotes')
      .select('id')
      .eq('user_id', userId)
      .eq('numero', quote_numero)
      .single();

    if (found) {
      quoteId = found.id;
    }
  }

  if (!quoteId) {
    return { success: false, message: 'Devis non trouvé. Précisez l\'ID ou le numéro du devis.' };
  }

  // Get current quote
  const { data: currentQuote } = await supabase
    .from('quotes')
    .select('*, client:clients(nom)')
    .eq('id', quoteId)
    .eq('user_id', userId)
    .single();

  if (!currentQuote) {
    return { success: false, message: 'Devis non trouvé.' };
  }

  // Update status
  const { data, error } = await supabase
    .from('quotes')
    .update({ status: status as string })
    .eq('id', quoteId)
    .select()
    .single();

  if (error) {
    return { success: false, message: `Erreur: ${error.message}` };
  }

  const statusLabels: Record<string, string> = {
    brouillon: 'Brouillon',
    envoye: 'Envoyé',
    accepted: 'Accepté',
    refused: 'Refusé',
  };

  const clientNom = (currentQuote.client as { nom: string })?.nom || 'N/A';
  const statusLabel = statusLabels[status as string] || status;

  return {
    success: true,
    data,
    message: `Devis ${currentQuote.numero} pour ${clientNom} marqué comme "${statusLabel}".`,
  };
}

async function createInvoice(
  supabase: Supabase,
  userId: string | null,
  args: Record<string, unknown>
): Promise<ToolResult> {
  let clientId = args.client_id as string | undefined;
  let clientName = args.client_name as string | undefined;
  const missionId = args.mission_id as string | undefined;
  const quoteId = args.quote_id as string | undefined;
  const items = args.items as Array<{
    description: string;
    quantite: number;
    prix_unitaire: number;
    tva_rate?: number;
  }>;
  const dateEcheance = args.date_echeance as string | undefined;
  const notes = args.notes as string | undefined;

  if (!items || items.length === 0) {
    return { success: false, message: 'Au moins une ligne est requise' };
  }

  // Vérifier que mission_id est fourni (obligatoire)
  if (!missionId) {
    return {
      success: false,
      message: 'mission_id obligatoire. Pour quelle mission est cette facture ? Utilise list_missions pour voir les missions existantes, ou crée une mission à partir d\'un deal.',
    };
  }

  // Détecter si client_id contient un nom au lieu d'un UUID
  const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (clientId && !uuidPattern.test(clientId)) {
    // client_id contient probablement un nom, pas un UUID
    clientName = clientId;
    clientId = undefined;
  }

  // Rechercher le client par nom si pas d'ID valide
  if (!clientId && clientName) {
    const client = await findClientByName(supabase, userId, clientName);
    if (client) {
      clientId = client.id;
    } else {
      return {
        success: false,
        message: `Client "${clientName}" non trouvé. Voulez-vous le créer ?`,
      };
    }
  }

  if (!clientId) {
    return { success: false, message: 'Veuillez spécifier un client' };
  }

  // La mission (donc le deal) doit exister avant de créer la facture
  const { data: mission } = await supabase
    .from('missions')
    .select('id, title')
    .eq('id', missionId)
    .maybeSingle();
  if (!mission) {
    return { success: false, message: 'Mission introuvable. Utilise list_missions pour trouver la bonne mission.' };
  }

  // Retenue de TVA à la source : taux donné, sinon celui du client
  let withholdingRate = toVatWithholdingRate(args.vat_withholding_rate);
  if (args.vat_withholding_rate === undefined) {
    const { data: clientRow } = await supabase.from('clients').select('vat_withholding_rate').eq('id', clientId).maybeSingle();
    withholdingRate = toVatWithholdingRate(clientRow?.vat_withholding_rate);
  }

  // Récupérer les paramètres company
  const { data: company } = userId
    ? await supabase
        .from('companies')
        .select('invoice_number_pattern, default_tax_rate, default_currency')
        .eq('user_id', userId)
        .single()
    : { data: null };

  const pattern = company?.invoice_number_pattern || DEFAULT_PATTERNS.invoice;
  const defaultTva = company?.default_tax_rate || 20;
  const currency = company?.default_currency || DEFAULT_CURRENCY;

  // Générer le numéro avec le nouveau système
  let numero: string;
  try {
    numero = await generateDocNumber({
      supabase,
      userId: userId as string, // garanti non nul par executeToolCall
      docType: 'invoice',
      pattern,
      date: new Date(),
    });
  } catch (error) {
    return {
      success: false,
      message: `Erreur de numérotation: ${error instanceof Error ? error.message : 'Erreur inconnue'}`,
    };
  }

  // Calculer les totaux
  let totalHT = 0;
  let totalTVA = 0;

  const lineItems = items.map((item, index) => {
    const tvaRate = item.tva_rate ?? defaultTva;
    const ht = item.quantite * item.prix_unitaire;
    const tva = ht * (tvaRate / 100);
    totalHT += ht;
    totalTVA += tva;

    return {
      description: item.description,
      quantite: item.quantite,
      prix_unitaire: item.prix_unitaire,
      tva_rate: tvaRate,
      montant_ht: ht,
      montant_tva: tva,
      montant_ttc: ht + tva,
      ordre: index,
    };
  });

  // Créer la facture
  const { data: invoice, error: invoiceError } = await supabase
    .from('invoices')
    .insert({
      user_id: userId || null,
      client_id: clientId,
      quote_id: quoteId || null,
      mission_id: mission.id,
      numero,
      date_emission: new Date().toISOString().split('T')[0],
      date_echeance: dateEcheance || null,
      status: 'brouillon',
      devise: currency,
      total_ht: totalHT,
      total_tva: totalTVA,
      total_ttc: totalHT + totalTVA,
      notes: notes || null,
      ...(withholdingRate ? { vat_withholding_rate: withholdingRate } : {}),
    })
    .select('*, client:clients(nom)')
    .single();

  if (invoiceError || !invoice) {
    return { success: false, message: `Erreur: ${invoiceError?.message}` };
  }

  // Ajouter les lignes
  const lineItemsWithInvoiceId = lineItems.map(item => ({
    ...item,
    invoice_id: invoice.id,
  }));

  await supabase.from('invoice_line_items').insert(lineItemsWithInvoiceId);

  // Lier à la mission (et donc à son deal)
  await supabase.from('mission_invoices').insert({
    mission_id: mission.id,
    invoice_id: invoice.id,
  });
  const missionName = mission.title;

  // Note: Le compteur est maintenant géré automatiquement par generateDocNumber

  const clientNom = (invoice.client as { nom: string })?.nom || 'Client';

  const missionInfo = missionName ? `\nMission: ${missionName}` : '';
  const withholdingInfo = withholdingRate
    ? `\nRetenue de TVA à la source ${withholdingRate} % : net à percevoir ${netToCollect(totalHT + totalTVA, totalTVA, withholdingRate).toFixed(2)} ${getCurrencySymbol(currency)}`
    : '';
  return {
    success: true,
    data: invoice,
    message: `Facture ${numero} créée pour ${clientNom}.${missionInfo}\nTotal: ${(totalHT + totalTVA).toFixed(2)} ${getCurrencySymbol(currency)} TTC${withholdingInfo}\n(ID: ${invoice.id})`,
  };
}

async function listInvoices(
  supabase: Supabase,
  userId: string | null,
  args: Record<string, unknown>
): Promise<ToolResult> {
  const status = args.status as string | undefined;
  const numero = args.numero as string | undefined;
  const overdueOnly = args.overdue === true;
  const clientId = args.client_id as string | undefined;
  const missionId = args.mission_id as string | undefined;

  let query = supabase
    .from('invoices')
    .select('*, client:clients(nom), mission:missions!invoices_mission_id_fkey(id, title), mission_invoices(mission:missions(id, title))')
    .is('deleted_at', null)
    .order('date_emission', { ascending: false });

  if (userId) {
    query = query.eq('user_id', userId);
  }

  if (overdueOnly) {
    query = query.eq('status', 'envoyee');
  } else if (status) {
    query = query.eq('status', status);
  }

  if (numero) {
    query = query.ilike('numero', `%${numero}%`);
  }
  if (clientId) {
    query = query.eq('client_id', clientId);
  }

  const { data, error } = await query.limit(overdueOnly || missionId ? 200 : 20);

  if (error) {
    return { success: false, message: `Erreur: ${error.message}` };
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- Supabase join rows
  type InvoiceRow = Record<string, any>;
  const missionOf = (i: InvoiceRow): { id: string; title: string } | null =>
    i.mission || (i.mission_invoices as Array<{ mission: { id: string; title: string } | null }> | null)?.find(mi => mi.mission)?.mission || null;

  let rows: InvoiceRow[] = data || [];
  if (missionId) rows = rows.filter(i => missionOf(i)?.id === missionId);

  const [collected, overdueDays] = await Promise.all([
    loadCollectedByInvoice(supabase, rows.map(i => i.id)),
    getOverdueDelayDays(supabase),
  ]);
  const enriched: InvoiceRow[] = rows.map(i => {
    const remaining = remainingOnInvoice(i as { status: string; total_ttc: number; amount_due?: number }, collected.get(i.id) || 0);
    return { ...i, remaining, days_overdue: daysOverdue(i as { status: string }, remaining, new Date(), overdueDays) };
  });
  const list = overdueOnly ? enriched.filter(i => i.days_overdue > 0) : enriched;

  if (list.length === 0) {
    return { success: true, data: [], message: overdueOnly ? 'Aucune facture en retard.' : 'Aucune facture trouvée.' };
  }

  const invoiceList = list.map(i => {
    const clientNom = (i.client as { nom: string })?.nom || 'N/A';
    const rate = toVatWithholdingRate(i.vat_withholding_rate);
    const parts = [
      `${money(i.total_ttc, i.devise)} TTC`,
      rate ? `retenue TVA ${rate} %, net ${money(i.amount_due ?? netToCollect(i.total_ttc, i.total_tva, rate), i.devise)}` : '',
      i.status === 'envoyee' ? `reste dû ${money(i.remaining, i.devise)}` : '',
      `émise le ${i.date_emission}`,
      i.date_echeance ? `échéance ${i.date_echeance}` : '',
      i.days_overdue > 0 ? `EN RETARD de ${i.days_overdue} j` : '',
    ].filter(Boolean);
    const mission = missionOf(i);
    return `- ${i.numero}${idTag(i.id)}: ${clientNom} – ${parts.join(', ')} (${i.status})${mission ? ` – mission « ${mission.title} »${idTag(mission.id)}` : ''}`;
  }).join('\n');

  // One invoice found (send, reminder…): give its billing contact right away,
  // so the agent does not need extra look-ups before writing the e-mail
  let contactLine = '';
  if (list.length === 1 && list[0].client_id && list[0].status !== 'annulee') {
    contactLine = `\n${await billingContactLine(supabase, list[0].client_id as string)}`;
  }

  return {
    success: true,
    data: list,
    message: `${list.length} facture(s)${overdueOnly ? ' en retard' : ''}:\n${invoiceList}${contactLine}`,
  };
}

/** "Contact facturation : …" for a client: billing contact, else primary contact, else the client's e-mail */
async function billingContactLine(supabase: Supabase, clientId: string): Promise<string> {
  const [{ data: links }, { data: client }] = await Promise.all([
    supabase
      .from('client_contacts')
      .select('is_primary, handles_billing, contact:contacts(id, nom, prenom, email)')
      .eq('client_id', clientId),
    supabase.from('clients').select('email').eq('id', clientId).maybeSingle(),
  ]);
  type Link = { is_primary: boolean; handles_billing: boolean; contact: unknown };
  const rows = ((links || []) as Link[])
    .map((l) => ({ ...l, contact: (Array.isArray(l.contact) ? l.contact[0] : l.contact) as { id: string; nom?: string; prenom?: string; email?: string | null } | null }))
    .filter((l) => l.contact?.email);
  const pick =
    rows.find((l) => l.handles_billing && l.is_primary) ||
    rows.find((l) => l.handles_billing) ||
    rows.find((l) => l.is_primary) ||
    rows[0];
  if (pick?.contact) {
    const c = pick.contact;
    return `Contact facturation : ${[c.prenom, c.nom].filter(Boolean).join(' ')} <${c.email}>${idTag(c.id)}${pick.handles_billing ? '' : ' (contact principal, pas de contact facturation désigné)'}`;
  }
  if (client?.email) return `Contact facturation : aucun contact, e-mail du client ${client.email}`;
  return "Contact facturation : aucune adresse e-mail connue pour ce client (demande-la à l'utilisateur).";
}

async function updateInvoice(
  supabase: Supabase,
  userId: string | null,
  args: Record<string, unknown>
): Promise<ToolResult> {
  let invoiceId = args.invoice_id as string | undefined;
  const invoiceNumero = args.invoice_numero as string | undefined;
  const newNumero = args.new_numero as string | undefined;
  const dateEmission = args.date_emission as string | undefined;
  const dateEcheance = args.date_echeance as string | undefined;
  const notes = args.notes as string | undefined;
  const withholdingArg = args.vat_withholding_rate;
  // La retenue concerne le paiement : modifiable même sur une facture envoyée
  const onlyWithholding = withholdingArg !== undefined && !newNumero && !dateEmission && !dateEcheance && notes === undefined;

  // Rechercher par numéro si pas d'ID
  if (!invoiceId && invoiceNumero) {
    let searchQuery = supabase
      .from('invoices')
      .select('id, status')
      .ilike('numero', `%${invoiceNumero}%`)
      .limit(1);

    if (userId) {
      searchQuery = searchQuery.eq('user_id', userId);
    }

    const { data: found } = await searchQuery.single();
    if (found) {
      invoiceId = found.id;
      if (found.status !== 'brouillon' && !onlyWithholding) {
        return {
          success: false,
          message: `La facture ${invoiceNumero} est en statut "${found.status}". Seules les factures en brouillon peuvent être modifiées.`,
        };
      }
    }
  }

  if (!invoiceId) {
    return { success: false, message: 'Veuillez spécifier une facture (ID ou numéro)' };
  }

  // Vérifier que la facture existe et est en brouillon
  const { data: invoice, error: fetchError } = await supabase
    .from('invoices')
    .select('id, numero, status, client:clients(nom)')
    .eq('id', invoiceId)
    .single();

  if (fetchError || !invoice) {
    return { success: false, message: 'Facture non trouvée.' };
  }

  if (invoice.status !== 'brouillon' && !onlyWithholding) {
    return {
      success: false,
      message: `La facture ${invoice.numero} est en statut "${invoice.status}". Seules les factures en brouillon peuvent être modifiées (sauf la retenue de TVA à la source).`,
    };
  }

  // Construire l'objet de mise à jour
  const updateData: Record<string, unknown> = {};
  const changes: string[] = [];

  if (withholdingArg !== undefined) {
    const rate = toVatWithholdingRate(withholdingArg);
    updateData.vat_withholding_rate = rate;
    changes.push(rate ? `Retenue de TVA à la source : ${rate} %` : 'Sans retenue de TVA à la source');
  }

  if (newNumero) {
    updateData.numero = newNumero;
    changes.push(`Numéro: ${invoice.numero} → ${newNumero}`);
  }
  if (dateEmission) {
    updateData.date_emission = dateEmission;
    changes.push(`Date d'émission: ${dateEmission}`);
  }
  if (dateEcheance) {
    updateData.date_echeance = dateEcheance;
    changes.push(`Date d'échéance: ${dateEcheance}`);
  }
  if (notes !== undefined) {
    updateData.notes = notes || null;
    changes.push(`Notes mises à jour`);
  }

  if (Object.keys(updateData).length === 0) {
    return { success: false, message: 'Aucune modification spécifiée.' };
  }

  // Effectuer la mise à jour
  const { error: updateError } = await supabase
    .from('invoices')
    .update(updateData)
    .eq('id', invoiceId);

  if (updateError) {
    return { success: false, message: `Erreur: ${updateError.message}` };
  }

  const clientData = invoice.client;
  const clientNom = (Array.isArray(clientData) ? clientData[0]?.nom : (clientData as { nom: string } | null)?.nom) || 'Client';
  const finalNumero = newNumero || invoice.numero;

  return {
    success: true,
    data: { id: invoiceId, numero: finalNumero },
    message: `Facture ${finalNumero} modifiée pour ${clientNom}.\nModifications:\n- ${changes.join('\n- ')}\n(ID: ${invoiceId})`,
  };
}

async function updateInvoiceStatus(
  supabase: Supabase,
  userId: string | null,
  args: Record<string, unknown>
): Promise<ToolResult> {
  const { invoice_id, invoice_numero, status } = args;

  if (!status) {
    return { success: false, message: 'Le nouveau statut est requis.' };
  }

  const validStatuses = ['brouillon', 'envoyee', 'payee', 'annulee'];
  if (!validStatuses.includes(status as string)) {
    return { success: false, message: `Statut invalide. Valeurs possibles: ${validStatuses.join(', ')}` };
  }

  // Paying goes through mark_invoice_paid so that a payment is recorded
  if (status === 'payee') {
    return markInvoicePaid(supabase, userId, { invoice_id, invoice_numero });
  }

  const found = await findInvoiceRef(supabase, userId, { id: invoice_id, numero: invoice_numero });
  if ('error' in found) return { success: false, message: found.error };
  const currentInvoice = found.invoice;
  const invoiceId = currentInvoice.id as string;

  // Update status
  const updateData: Record<string, unknown> = { status: status as string };

  const { data, error } = await supabase
    .from('invoices')
    .update(updateData)
    .eq('id', invoiceId)
    .select()
    .single();

  if (error) {
    return { success: false, message: `Erreur: ${error.message}` };
  }

  const statusLabels: Record<string, string> = {
    brouillon: 'Brouillon',
    envoyee: 'Envoyée',
    payee: 'Payée',
    annulee: 'Annulée',
  };

  const clientNom = (currentInvoice.client as { nom: string })?.nom || 'N/A';
  const statusLabel = statusLabels[status as string] || status;

  return {
    success: true,
    data,
    message: `Facture ${currentInvoice.numero} pour ${clientNom} marquée comme "${statusLabel}".`,
  };
}

async function convertQuoteToInvoice(
  supabase: Supabase,
  userId: string | null,
  args: Record<string, unknown>
): Promise<ToolResult> {
  let quoteId = args.quote_id as string | undefined;
  const quoteNumero = args.quote_numero as string | undefined;
  const clientName = args.client_name as string | undefined;

  // Rechercher par numéro si pas d'ID (numéro exact prioritaire, partiel seulement s'il est unique)
  if (!quoteId && quoteNumero) {
    let searchQuery = supabase
      .from('quotes')
      .select('id, numero')
      .ilike('numero', `%${quoteNumero}%`)
      .is('deleted_at', null)
      .limit(10);

    if (userId) {
      searchQuery = searchQuery.eq('user_id', userId);
    }

    const { data: found } = await searchQuery;
    const rows = found || [];
    const exact = rows.filter(q => String(q.numero).toLowerCase() === quoteNumero.toLowerCase());
    if (exact.length === 1) quoteId = exact[0].id;
    else if (rows.length === 1) quoteId = rows[0].id;
    else if (rows.length > 1) {
      return { success: false, message: `Plusieurs devis correspondent à "${quoteNumero}" : ${rows.map(q => q.numero).join(', ')}. Précisez le numéro exact.` };
    }
  }

  // Rechercher par nom de client si pas d'ID ni de numéro
  if (!quoteId && clientName) {
    // D'abord trouver le client
    const client = await findClientByName(supabase, userId, clientName);
    if (client) {
      // Puis trouver le devis le plus récent de ce client
      const clientQuoteQuery = supabase
        .from('quotes')
        .select('id')
        .eq('client_id', client.id)
        .order('created_at', { ascending: false })
        .limit(1);

      const { data: quoteData } = await clientQuoteQuery.single();

      if (quoteData) {
        quoteId = quoteData.id;
      } else {
        return { success: false, message: `Aucun devis trouvé pour le client "${client.nom}".` };
      }
    } else {
      return { success: false, message: `Client "${clientName}" non trouvé.` };
    }
  }

  if (!quoteId) {
    return { success: false, message: 'Devis non trouvé. Veuillez préciser le numéro du devis (ex: DEV-0001).' };
  }

  // Récupérer le devis avec ses lignes
  let quoteQuery = supabase
    .from('quotes')
    .select('*, items:quote_line_items(*), client:clients(nom)')
    .eq('id', quoteId);

  if (userId) {
    quoteQuery = quoteQuery.eq('user_id', userId);
  }

  const { data: quote, error: quoteError } = await quoteQuery.single();

  if (quoteError || !quote) {
    return { success: false, message: 'Devis non trouvé' };
  }

  // Every invoice belongs to a mission: the quote's, else the mission of its deal
  let missionId = (quote.mission_id as string | null) || null;
  if (!missionId && quote.deal_id) {
    const { data: deal } = await supabase.from('deals').select('id, title, status, mission_id').eq('id', quote.deal_id).maybeSingle();
    missionId = deal?.mission_id || null;
    if (!missionId) {
      return {
        success: false,
        message:
          `Le devis ${quote.numero} est rattaché au deal « ${deal?.title || '?'} »${idTag(quote.deal_id)}, qui n'a pas encore de mission. ` +
          (deal?.status === 'won'
            ? 'Crée la mission (create_mission), puis relance la conversion.'
            : "Propose de passer le deal en Gagné (update_deal_status), de créer la mission (create_mission), puis relance la conversion."),
      };
    }
  }
  if (!missionId) {
    return { success: false, message: `Le devis ${quote.numero} n'est rattaché à aucun deal ni mission : rattachez-le d'abord à un deal.` };
  }

  const { data: quoteClient } = await supabase.from('clients').select('vat_withholding_rate').eq('id', quote.client_id).maybeSingle();
  const withholding = toVatWithholdingRate(quoteClient?.vat_withholding_rate);

  // Récupérer le pattern de numérotation
  const { data: company } = userId
    ? await supabase
        .from('companies')
        .select('invoice_number_pattern')
        .eq('user_id', userId)
        .single()
    : { data: null };

  const pattern = company?.invoice_number_pattern || DEFAULT_PATTERNS.invoice;

  // Générer le numéro avec le nouveau système
  let numero: string;
  try {
    numero = await generateDocNumber({
      supabase,
      userId: userId as string, // garanti non nul par executeToolCall
      docType: 'invoice',
      pattern,
      date: new Date(),
    });
  } catch (error) {
    return {
      success: false,
      message: `Erreur de numérotation: ${error instanceof Error ? error.message : 'Erreur inconnue'}`,
    };
  }

  // Créer la facture
  const { data: invoice, error: invoiceError } = await supabase
    .from('invoices')
    .insert({
      user_id: userId || null,
      client_id: quote.client_id,
      quote_id: quote.id,
      mission_id: missionId,
      numero,
      date_emission: new Date().toISOString().split('T')[0],
      status: 'brouillon',
      devise: quote.devise,
      ...(withholding ? { vat_withholding_rate: withholding } : {}),
      total_ht: quote.total_ht,
      total_tva: quote.total_tva,
      total_ttc: quote.total_ttc,
      notes: quote.notes,
      // Optional columns (migration 103), copied only when set
      ...(quote.bc_number ? { bc_number: quote.bc_number } : {}),
      ...(Number(quote.discount_amount) > 0 ? { discount_amount: quote.discount_amount } : {}),
    })
    .select()
    .single();

  if (invoiceError || !invoice) {
    return { success: false, message: `Erreur: ${invoiceError?.message}` };
  }

  // Copier les lignes
  const items = quote.items || [];
  if (items.length > 0) {
    const invoiceItems = items.map((item: {
      description: string;
      quantite: number;
      prix_unitaire: number;
      tva_rate: number;
      montant_ht: number;
      montant_tva: number;
      montant_ttc: number;
      ordre: number;
      unite?: string | null;
    }) => ({
      invoice_id: invoice.id,
      description: item.description,
      quantite: item.quantite,
      prix_unitaire: item.prix_unitaire,
      tva_rate: item.tva_rate,
      montant_ht: item.montant_ht,
      montant_tva: item.montant_tva,
      montant_ttc: item.montant_ttc,
      ordre: item.ordre,
      ...(item.unite ? { unite: item.unite } : {}),
    }));

    await supabase.from('invoice_line_items').insert(invoiceItems);
  }

  // Link table used by the mission page and the views
  await supabase.from('mission_invoices').insert({ mission_id: missionId, invoice_id: invoice.id });

  const clientNom = (quote.client as { nom: string })?.nom || 'Client';
  const currencySymbol = getCurrencySymbol(quote.devise);

  return {
    success: true,
    data: invoice,
    message:
      `Facture ${numero} (brouillon) créée à partir du devis ${quote.numero} pour ${clientNom}, liée à la mission${idTag(missionId)}.` +
      `\nTotal: ${Number(quote.total_ttc).toFixed(2)} ${currencySymbol} TTC${withholding ? ` – retenue de TVA ${withholding} % appliquée` : ''}\n(ID: ${invoice.id})`,
  };
}

async function markInvoicePaid(
  supabase: Supabase,
  userId: string | null,
  args: Record<string, unknown>
): Promise<ToolResult> {
  const found = await findInvoiceRef(supabase, userId, { id: args.invoice_id, numero: args.invoice_numero });
  if ('error' in found) return { success: false, message: found.error };
  const invoice = found.invoice;

  if (invoice.status === 'payee') {
    return { success: true, data: invoice, message: `La facture ${invoice.numero} est déjà payée.` };
  }
  if (invoice.status !== 'envoyee') {
    return {
      success: false,
      message: `La facture ${invoice.numero} est au statut « ${invoice.status} » : seule une facture envoyée peut être marquée payée.`,
    };
  }

  // The remaining amount is recorded as a real payment, so balances and treasury stay right
  const paid = await recordRemainingPayment(supabase, userId as string, invoice as Parameters<typeof recordRemainingPayment>[2], {
    paymentDate: args.payment_date as string | undefined,
    paymentMethod: args.payment_method as string | undefined,
    reference: (args.reference as string) || null,
  });
  if (paid.error) return { success: false, message: `Paiement non enregistré : ${paid.error}` };
  const paymentLine = paid.amount > 0
    ? ` Encaissement de ${money(paid.amount, invoice.devise)} enregistré${paid.collectedBefore > 0 ? ` (en plus des ${money(paid.collectedBefore, invoice.devise)} déjà reçus)` : ''}.`
    : '';

  const { data: updated, error } = await supabase
    .from('invoices')
    .update({ status: 'payee' })
    .eq('id', invoice.id)
    .select()
    .single();
  if (error || !updated) return { success: false, message: `Erreur: ${error?.message || 'facture non mise à jour'}` };

  return {
    success: true,
    data: updated,
    message: `Facture ${invoice.numero}${idTag(invoice.id)} marquée comme payée.${paymentLine}`,
  };
}

async function sendEmailTool(
  supabase: Supabase,
  userId: string | null,
  args: Record<string, unknown>
): Promise<ToolResult> {
  if (!userId) return { success: false, message: 'Utilisateur non authentifié' };
  const entityType = args.entity_type;
  const entityId = args.entity_id;
  const to = parseRecipients(args.to_email);
  if ((entityType !== 'quote' && entityType !== 'invoice') || typeof entityId !== 'string' || to.length === 0) {
    return { success: false, message: 'Paramètres manquants (entity_type, entity_id, to_email)' };
  }
  const invalid = invalidRecipients(to);
  if (invalid.length) return { success: false, message: `Adresse invalide : ${invalid.join(', ')}` };
  return sendDocumentEmail({
    supabase,
    userId,
    docType: entityType,
    documentId: entityId,
    to,
    subject: typeof args.subject === 'string' ? args.subject : undefined,
    body: typeof args.body === 'string' ? args.body : undefined,
  });
}

async function sendCustomEmailTool(
  supabase: Supabase,
  userId: string | null,
  args: Record<string, unknown>
): Promise<ToolResult> {
  if (!userId) return { success: false, message: 'Utilisateur non authentifié' };
  const to = parseRecipients(args.to);
  const subject = typeof args.subject === 'string' ? args.subject.trim() : '';
  const body = typeof args.body === 'string' ? args.body.trim() : '';
  if (to.length === 0 || !subject || !body) {
    return { success: false, message: 'Paramètres manquants (to, subject, body)' };
  }
  const invalid = invalidRecipients(to);
  if (invalid.length) return { success: false, message: `Adresse invalide : ${invalid.join(', ')}` };
  const attachType = args.attach_entity_type;
  const attachId = args.attach_entity_id;
  const attach =
    (attachType === 'quote' || attachType === 'invoice') && typeof attachId === 'string'
      ? { docType: attachType as 'quote' | 'invoice', documentId: attachId }
      : undefined;
  return sendCustomEmail({ supabase, userId, to, subject, body, attach });
}

async function getFinancialSummary(
  supabase: Supabase,
  userId: string | null,
  args: Record<string, unknown>
): Promise<ToolResult> {
  const queryType = args.query_type as 'unpaid' | 'revenue' | 'by_client' | 'all';
  const clientName = args.client_name as string | undefined;
  const year = Number(args.year) || new Date().getFullYear();
  const inYear = (d: string | null | undefined) => !!d && d.slice(0, 4) === String(year);

  const { data: company } = userId
    ? await supabase.from('companies').select('default_currency').eq('user_id', userId).single()
    : { data: null };
  const currency = company?.default_currency as string | undefined;
  const fmt = (n: number) => money(n, currency);

  // Issued invoices only (drafts, cancelled and deleted ones are owed nothing)
  let query = supabase
    .from('invoices')
    .select('id, numero, status, client_id, date_emission, date_echeance, total_ht, total_ttc, amount_due, client:clients(nom)')
    .in('status', ['envoyee', 'payee'])
    .is('deleted_at', null);
  if (userId) query = query.eq('user_id', userId);

  const { data: invoices, error } = await query;
  if (error) return { success: false, message: `Erreur: ${error.message}` };

  let rows = invoices || [];
  if (clientName) {
    const lowerName = clientName.toLowerCase();
    rows = rows.filter(inv => (inv.client as unknown as { nom?: string } | null)?.nom?.toLowerCase().includes(lowerName));
  }
  if (rows.length === 0) return { success: true, data: [], message: 'Aucune facture émise trouvée.' };

  // Real payments per invoice
  const ids = rows.map(i => i.id);
  const { data: payments } = await supabase
    .from('payments')
    .select('invoice_id, amount, payment_type, payment_status, payment_date')
    .in('invoice_id', ids);
  const paidByInvoice = new Map<string, number>();
  let collectedInYear = 0;
  for (const p of payments || []) {
    if (!p.invoice_id || (p.payment_status && p.payment_status !== 'completed')) continue;
    const sign = p.payment_type === 'refund' ? -1 : p.payment_type === 'payment' || p.payment_type === 'advance' ? 1 : 0;
    const amount = sign * Math.abs(Number(p.amount) || 0);
    paidByInvoice.set(p.invoice_id, (paidByInvoice.get(p.invoice_id) || 0) + amount);
    if (inYear(p.payment_date)) collectedInYear += amount;
  }

  type Line = { id: string; numero: string; clientId: string; clientNom: string; remaining: number; daysLate: number };
  const lines: Line[] = [];
  let invoicedHtInYear = 0;
  const overdueDays = await getOverdueDelayDays(supabase);
  for (const inv of rows) {
    const due = Number(inv.amount_due ?? inv.total_ttc) || 0;
    const got = paidByInvoice.get(inv.id) || 0;
    // Paid invoices with no recorded payment (imported history) count as collected on their issue date
    if (inv.status === 'payee' && got < due && inYear(inv.date_emission)) collectedInYear += due - got;
    if (inYear(inv.date_emission)) invoicedHtInYear += Number(inv.total_ht) || 0;
    const remaining = remainingOnInvoice(inv, got);
    lines.push({
      id: inv.id,
      numero: inv.numero,
      clientId: inv.client_id || 'unknown',
      clientNom: (inv.client as unknown as { nom?: string } | null)?.nom || 'Inconnu',
      remaining,
      daysLate: daysOverdue(inv, remaining, new Date(), overdueDays),
    });
  }
  const unpaid = lines.filter(l => l.remaining > 0);
  const totalUnpaid = unpaid.reduce((s, l) => s + l.remaining, 0);
  const totalLate = unpaid.filter(l => l.daysLate > 0).reduce((s, l) => s + l.remaining, 0);

  const byClient = new Map<string, { nom: string; total: number; late: number; invoices: string[] }>();
  for (const l of unpaid) {
    const e = byClient.get(l.clientId) || { nom: l.clientNom, total: 0, late: 0, invoices: [] };
    e.total += l.remaining;
    if (l.daysLate > 0) e.late += l.remaining;
    e.invoices.push(`${l.numero}${l.daysLate > 0 ? ` (retard ${l.daysLate} j)` : ''}${idTag(l.id)}`);
    byClient.set(l.clientId, e);
  }
  const clientLines = [...byClient.entries()]
    .sort((a, b) => b[1].total - a[1].total)
    .map(([id, e]) => `• **${e.nom}**${idTag(id)} : ${fmt(e.total)}${e.late > 0 ? ` dont ${fmt(e.late)} en retard` : ''} – ${e.invoices.join(', ')}`)
    .join('\n');

  const unpaidText =
    unpaid.length === 0
      ? 'Aucune facture impayée. Tous les clients sont à jour ✅'
      : `💰 ${byClient.size} client(s) te doivent ${fmt(totalUnpaid)}${totalLate > 0 ? ` (dont ${fmt(totalLate)} en retard)` : ''} :\n${clientLines}`;
  const revenueText = `📊 ${year} : encaissé ${fmt(collectedInYear)} (TTC, net de retenue de TVA) · facturé ${fmt(invoicedHtInYear)} HT`;

  const data = { year, totalUnpaid, totalLate, collectedInYear, invoicedHtInYear, byClient: Object.fromEntries(byClient) };
  if (queryType === 'unpaid') return { success: true, data, message: unpaidText };
  if (queryType === 'revenue') return { success: true, data, message: revenueText };
  if (queryType === 'by_client' || queryType === 'all') {
    return { success: true, data, message: `${revenueText}\n\n${unpaidText}` };
  }
  return { success: false, message: 'Type de requête non reconnu.' };
}

async function getDebtsToSuppliers(
  supabase: Supabase,
  userId: string | null,
  args: Record<string, unknown>
): Promise<ToolResult> {
  const supplierName = args.supplier_name as string | undefined;
  const includeDetails = (args.include_details as boolean) ?? false;

  // Récupérer devise
  const { data: company } = userId
    ? await supabase
        .from('companies')
        .select('default_currency')
        .eq('user_id', userId)
        .single()
    : { data: null };

  const currencySymbol = getCurrencySymbol(company?.default_currency);

  // Requête factures fournisseurs impayées
  let query = supabase
    .from('supplier_invoices')
    // Suppliers are rows of the clients table (is_supplier)
    .select('*, supplier:clients!supplier_invoices_supplier_id_fkey(id, nom)')
    .neq('status', 'paid')
    .neq('status', 'cancelled')
    .is('deleted_at', null);

  if (userId) {
    query = query.eq('user_id', userId);
  }

  const { data: invoices, error } = await query;

  if (error) {
    return { success: false, message: `Erreur: ${error.message}` };
  }

  if (!invoices || invoices.length === 0) {
    return {
      success: true,
      data: [],
      message: 'Aucune dette envers les fournisseurs. Tout est réglé ! ✅',
    };
  }

  // Filtrer par nom si spécifié
  let filtered = invoices;
  if (supplierName) {
    const lowerName = supplierName.toLowerCase();
    filtered = invoices.filter((inv) => {
      const nom = (inv.supplier as { nom: string })?.nom;
      return nom?.toLowerCase().includes(lowerName);
    });
  }

  // Supplier payments already made on each invoice (partial payments)
  const { data: supplierPayments } = await supabase
    .from('payments')
    .select('supplier_invoice_id, amount, payment_type')
    .in('supplier_invoice_id', filtered.map(i => i.id));
  const paidOn = new Map<string, number>();
  for (const p of supplierPayments || []) {
    if (!p.supplier_invoice_id) continue;
    const sign = p.payment_type === 'supplier_refund' ? -1 : 1;
    paidOn.set(p.supplier_invoice_id, (paidOn.get(p.supplier_invoice_id) || 0) + sign * Math.abs(Number(p.amount) || 0));
  }
  const owed = (inv: { id: string; total_ttc: number | null }) =>
    Math.max((Number(inv.total_ttc) || 0) - (paidOn.get(inv.id) || 0), 0);
  filtered = filtered.filter(inv => owed(inv) > 0.009);
  if (filtered.length === 0) {
    return { success: true, data: [], message: 'Aucune dette envers les fournisseurs. Tout est réglé ! ✅' };
  }

  // Grouper par fournisseur
  const bySupplier = new Map<
    string,
    { id: string; nom: string; total: number; invoices: typeof filtered }
  >();

  filtered.forEach((inv) => {
    const supplier = inv.supplier as { id: string; nom: string };
    const supplierId = supplier?.id || 'unknown';
    const supplierNom = supplier?.nom || 'Inconnu';

    if (!bySupplier.has(supplierId)) {
      bySupplier.set(supplierId, {
        id: supplierId,
        nom: supplierNom,
        total: 0,
        invoices: [],
      });
    }
    const entry = bySupplier.get(supplierId)!;
    entry.total += owed(inv);
    entry.invoices.push(inv);
  });

  const totalDebt = filtered.reduce((sum, inv) => sum + owed(inv), 0);
  const supplierCount = bySupplier.size;

  // Format de réponse : ENTITÉS D'ABORD, puis optionnellement détails
  let message = `💸 Tu dois ${totalDebt.toFixed(2)} ${currencySymbol} à ${supplierCount} fournisseur(s) :\n\n`;

  Array.from(bySupplier.values())
    .sort((a, b) => b.total - a.total)
    .forEach((entry) => {
      message += `• **${entry.nom}**${idTag(entry.id)} : ${entry.total.toFixed(2)} ${currencySymbol}`;
      if (includeDetails && entry.invoices.length > 0) {
        message += '\n';
        entry.invoices.forEach((inv) => {
          message += `  └ ${inv.numero || 'Sans numéro'}${idTag(inv.id)} : reste ${owed(inv).toFixed(2)} ${currencySymbol}${inv.date_echeance ? ` (échéance ${inv.date_echeance})` : ''}\n`;
        });
      } else {
        message += ` (${entry.invoices.length} facture${entry.invoices.length > 1 ? 's' : ''})\n`;
      }
    });

  return {
    success: true,
    data: { bySupplier: Object.fromEntries(bySupplier), totalDebt },
    message,
  };
}

// ============================================================================
// SETTINGS HANDLERS
// ============================================================================

async function getCompanySettings(
  supabase: Supabase,
  userId: string | null
): Promise<ToolResult> {
  if (!userId) {
    return { success: false, message: 'Vous devez être connecté pour accéder aux paramètres.' };
  }

  // Récupérer les paramètres de l'entreprise
  const { data: company, error: companyError } = await supabase
    .from('companies')
    .select('*')
    .eq('user_id', userId)
    .single();

  if (companyError && companyError.code !== 'PGRST116') {
    return { success: false, message: `Erreur: ${companyError.message}` };
  }

  // Récupérer les champs personnalisés avec leurs valeurs
  const { data: fields } = await supabase
    .from('custom_fields')
    .select('id, key, label, scope')
    .eq('user_id', userId)
    .eq('scope', 'company')
    .eq('is_active', true);

  // Récupérer les valeurs des champs personnalisés
  let customFieldsInfo = '';
  if (fields && fields.length > 0 && company) {
    const { data: values } = await supabase
      .from('custom_field_values')
      .select('field_id, value_text')
      .eq('user_id', userId)
      .eq('entity_type', 'company')
      .eq('entity_id', company.id);

    const valueMap = new Map(values?.map(v => [v.field_id, v.value_text]) || []);

    const fieldsList = fields.map(f => {
      const value = valueMap.get(f.id) || '(non défini)';
      return `• ${f.label}: ${value}`;
    }).join('\n');

    if (fieldsList) {
      customFieldsInfo = `\n\nChamps personnalisés:\n${fieldsList}`;
    }
  }

  if (!company) {
    return {
      success: true,
      data: null,
      message: `Aucun paramètre d'entreprise configuré.\n\nVous pouvez configurer:\n• Nom de l'entreprise\n• Adresse\n• Email\n• Téléphone\n• Devise par défaut\n• Taux de TVA par défaut`,
    };
  }

  const info = [
    `Nom: ${company.display_name || '(non défini)'}`,
    `Adresse: ${company.address || '(non définie)'}`,
    `Email: ${company.email || '(non défini)'}`,
    `Téléphone: ${company.phone || '(non défini)'}`,
    `Devise: ${company.default_currency || DEFAULT_CURRENCY}`,
    `TVA par défaut: ${company.default_tax_rate || 20}%`,
    `Logo: ${company.logo_url ? 'Configuré' : 'Non configuré'}`,
  ].join('\n');

  return {
    success: true,
    data: company,
    message: `Paramètres de l'entreprise:\n${info}${customFieldsInfo}`,
  };
}

async function updateCompanySettings(
  supabase: Supabase,
  userId: string | null,
  args: Record<string, unknown>
): Promise<ToolResult> {
  if (!userId) {
    return { success: false, message: 'Vous devez être connecté pour modifier les paramètres.' };
  }

  const updates: Record<string, unknown> = {};

  if (args.display_name !== undefined) updates.display_name = args.display_name;
  if (args.address !== undefined) updates.address = args.address;
  if (args.email !== undefined) updates.email = args.email;
  if (args.phone !== undefined) updates.phone = args.phone;
  if (args.default_currency !== undefined) updates.default_currency = args.default_currency;
  if (args.default_tax_rate !== undefined) updates.default_tax_rate = args.default_tax_rate;

  if (Object.keys(updates).length === 0) {
    return { success: false, message: 'Aucun paramètre à modifier.' };
  }

  updates.updated_at = new Date().toISOString();

  // Vérifier si une company existe déjà
  const { data: existing } = await supabase
    .from('companies')
    .select('id')
    .eq('user_id', userId)
    .single();

  let result;
  if (existing) {
    result = await supabase
      .from('companies')
      .update(updates)
      .eq('user_id', userId)
      .select()
      .single();
  } else {
    result = await supabase
      .from('companies')
      .insert({
        user_id: userId,
        display_name: (args.display_name as string) || 'Mon entreprise',
        ...updates,
      })
      .select()
      .single();
  }

  if (result.error) {
    return { success: false, message: `Erreur: ${result.error.message}` };
  }

  const changedFields = Object.keys(updates)
    .filter(k => k !== 'updated_at')
    .map(k => {
      const labels: Record<string, string> = {
        display_name: 'Nom',
        address: 'Adresse',
        email: 'Email',
        phone: 'Téléphone',
        default_currency: 'Devise',
        default_tax_rate: 'TVA',
      };
      return labels[k] || k;
    })
    .join(', ');

  return {
    success: true,
    data: result.data,
    message: `Paramètres mis à jour: ${changedFields}`,
  };
}

async function listCustomFields(
  supabase: Supabase,
  userId: string | null,
  args: Record<string, unknown>
): Promise<ToolResult> {
  if (!userId) {
    return { success: false, message: 'Vous devez être connecté.' };
  }

  const scope = args.scope as 'company' | 'client' | 'all' | undefined;

  let query = supabase
    .from('custom_fields')
    .select('id, key, label, scope, is_active')
    .eq('user_id', userId)
    .eq('is_active', true)
    .order('label');

  if (scope && scope !== 'all') {
    query = query.eq('scope', scope);
  }

  const { data: fields, error } = await query;

  if (error) {
    return { success: false, message: `Erreur: ${error.message}` };
  }

  if (!fields || fields.length === 0) {
    return {
      success: true,
      data: [],
      message: 'Aucun champ personnalisé créé.\n\nVous pouvez créer des champs comme ICE, SIRET, TVA Intracommunautaire, etc.',
    };
  }

  // Récupérer les valeurs pour les champs entreprise
  const companyFields = fields.filter(f => f.scope === 'company');
  let valueMap = new Map<string, string>();

  if (companyFields.length > 0) {
    // D'abord récupérer l'ID de la company
    const { data: company } = await supabase
      .from('companies')
      .select('id')
      .eq('user_id', userId)
      .single();

    if (company) {
      const { data: values } = await supabase
        .from('custom_field_values')
        .select('field_id, value_text')
        .eq('user_id', userId)
        .eq('entity_type', 'company')
        .eq('entity_id', company.id);

      valueMap = new Map(values?.map(v => [v.field_id, v.value_text || '']) || []);
    }
  }

  const fieldsList = fields.map(f => {
    const scopeLabel = f.scope === 'company' ? 'Entreprise' : f.scope === 'client' ? 'Client' : f.scope;
    const value = f.scope === 'company' ? valueMap.get(f.id) : null;
    const valueInfo = value ? ` = "${value}"` : '';
    return `• ${f.label} (${scopeLabel})${valueInfo}`;
  }).join('\n');

  return {
    success: true,
    data: fields,
    message: `${fields.length} champ(s) personnalisé(s):\n${fieldsList}`,
  };
}

function generateKey(label: string): string {
  return label
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
}

async function createCustomField(
  supabase: Supabase,
  userId: string | null,
  args: Record<string, unknown>
): Promise<ToolResult> {
  if (!userId) {
    return { success: false, message: 'Vous devez être connecté.' };
  }

  const label = args.label as string;
  const appliesToCompany = args.applies_to_company as boolean | undefined;
  const appliesToClient = args.applies_to_client as boolean | undefined;
  const companyValue = args.company_value as string | undefined;

  if (!label?.trim()) {
    return { success: false, message: 'Le libellé est requis.' };
  }

  // Par défaut, applique à l'entreprise si rien n'est spécifié
  const forCompany = appliesToCompany ?? (!appliesToClient);
  const forClient = appliesToClient ?? false;

  if (!forCompany && !forClient) {
    return { success: false, message: 'Le champ doit s\'appliquer à au moins une cible (entreprise ou client).' };
  }

  const key = generateKey(label);
  const createdScopes: string[] = [];

  // Créer pour l'entreprise si demandé
  if (forCompany) {
    const { data: companyField, error } = await supabase
      .from('custom_fields')
      .insert({
        user_id: userId,
        scope: 'company',
        key,
        label: label.trim(),
        field_type: 'text',
        is_active: true,
        is_visible_default: true,
      })
      .select()
      .single();

    if (error) {
      if (error.code === '23505') {
        return { success: false, message: `Un champ "${label}" existe déjà pour l'entreprise.` };
      }
      return { success: false, message: `Erreur: ${error.message}` };
    }

    createdScopes.push('Entreprise');

    // Sauvegarder la valeur si fournie
    if (companyValue && companyField) {
      // D'abord obtenir ou créer la company
      let { data: company } = await supabase
        .from('companies')
        .select('id')
        .eq('user_id', userId)
        .single();

      if (!company) {
        const { data: newCompany } = await supabase
          .from('companies')
          .insert({
            user_id: userId,
            display_name: 'Mon entreprise',
          })
          .select('id')
          .single();
        company = newCompany;
      }

      if (company) {
        await supabase
          .from('custom_field_values')
          .upsert({
            user_id: userId,
            field_id: companyField.id,
            entity_type: 'company',
            entity_id: company.id,
            value_text: companyValue,
          }, {
            onConflict: 'field_id,entity_type,entity_id',
          });
      }
    }
  }

  // Créer pour les clients si demandé
  if (forClient) {
    const { error } = await supabase
      .from('custom_fields')
      .insert({
        user_id: userId,
        scope: 'client',
        key,
        label: label.trim(),
        field_type: 'text',
        is_active: true,
        is_visible_default: true,
      });

    if (error && error.code !== '23505') {
      return { success: false, message: `Erreur: ${error.message}` };
    }
    if (!error) {
      createdScopes.push('Clients');
    }
  }

  const valueInfo = forCompany && companyValue ? ` avec valeur "${companyValue}"` : '';

  return {
    success: true,
    data: { label, key, scopes: createdScopes },
    message: `Champ "${label}" créé pour: ${createdScopes.join(', ')}${valueInfo}`,
  };
}

async function updateCustomFieldValue(
  supabase: Supabase,
  userId: string | null,
  args: Record<string, unknown>
): Promise<ToolResult> {
  if (!userId) {
    return { success: false, message: 'Vous devez être connecté.' };
  }

  const fieldLabel = args.field_label as string;
  const value = args.value as string;
  const clientName = args.client_name as string | undefined;

  if (!fieldLabel?.trim()) {
    return { success: false, message: 'Le libellé du champ est requis.' };
  }

  // Chercher le champ
  const targetScope = clientName ? 'client' : 'company';
  const { data: field, error: fieldError } = await supabase
    .from('custom_fields')
    .select('id, label, scope')
    .eq('user_id', userId)
    .eq('scope', targetScope)
    .ilike('label', `%${fieldLabel}%`)
    .single();

  if (fieldError || !field) {
    return { success: false, message: `Champ "${fieldLabel}" non trouvé pour ${targetScope === 'company' ? 'l\'entreprise' : 'les clients'}.` };
  }

  // Déterminer l'entity_id
  let entityId: string;
  let entityName: string;

  if (clientName) {
    // Chercher le client
    const client = await findClientByName(supabase, userId, clientName);
    if (!client) {
      return { success: false, message: `Client "${clientName}" non trouvé.` };
    }
    entityId = client.id;
    entityName = client.nom;
  } else {
    // Utiliser la company
    let { data: company } = await supabase
      .from('companies')
      .select('id, display_name')
      .eq('user_id', userId)
      .single();

    if (!company) {
      const { data: newCompany } = await supabase
        .from('companies')
        .insert({
          user_id: userId,
          display_name: 'Mon entreprise',
        })
        .select('id, display_name')
        .single();
      company = newCompany;
    }

    if (!company) {
      return { success: false, message: 'Impossible de créer/trouver l\'entreprise.' };
    }

    entityId = company.id;
    entityName = company.display_name || 'Mon entreprise';
  }

  // Upsert la valeur
  const { error: valueError } = await supabase
    .from('custom_field_values')
    .upsert({
      user_id: userId,
      field_id: field.id,
      entity_type: targetScope,
      entity_id: entityId,
      value_text: value,
    }, {
      onConflict: 'user_id,field_id,entity_type,entity_id',
    });

  if (valueError) {
    return { success: false, message: `Erreur: ${valueError.message}` };
  }

  return {
    success: true,
    data: { field: field.label, value, entity: entityName },
    message: `${field.label} = "${value}" pour ${entityName}`,
  };
}

async function deleteCustomField(
  supabase: Supabase,
  userId: string | null,
  args: Record<string, unknown>
): Promise<ToolResult> {
  if (!userId) {
    return { success: false, message: 'Vous devez être connecté.' };
  }

  const fieldLabel = args.field_label as string;

  if (!fieldLabel?.trim()) {
    return { success: false, message: 'Le libellé du champ est requis.' };
  }

  // Chercher tous les champs avec ce label (company et client)
  const { data: fields, error: fieldsError } = await supabase
    .from('custom_fields')
    .select('id, label, scope')
    .eq('user_id', userId)
    .ilike('label', `%${fieldLabel}%`);

  if (fieldsError) {
    return { success: false, message: `Erreur: ${fieldsError.message}` };
  }

  if (!fields || fields.length === 0) {
    return { success: false, message: `Champ "${fieldLabel}" non trouvé.` };
  }

  // Supprimer tous les champs trouvés
  const { error: deleteError } = await supabase
    .from('custom_fields')
    .delete()
    .in('id', fields.map(f => f.id));

  if (deleteError) {
    return { success: false, message: `Erreur: ${deleteError.message}` };
  }

  const scopes = [...new Set(fields.map(f => f.scope === 'company' ? 'Entreprise' : 'Clients'))];

  return {
    success: true,
    data: { deleted: fields.length },
    message: `Champ "${fields[0].label}" supprimé (${scopes.join(', ')})`,
  };
}

// ============================================================================
// TEMPLATE HANDLERS
// ============================================================================

/**
 * Quotes and invoices all use one frozen layout (preset "reference", see
 * lib/pdf/frozenTemplate.ts). The old block-based templates no longer drive the
 * PDF, so these tools explain that instead of editing data nobody renders.
 */
const FROZEN_TEMPLATE_MESSAGE =
  "Les devis et factures utilisent un modèle unique figé (« reference », celui de vos anciennes factures AS Media Group). " +
  "Sa mise en page ne se modifie pas depuis l'assistant : elle se change dans le code, après validation sur des aperçus. " +
  "Ce qui est réglable ici : coordonnées société, mentions et banque (update_company_settings), lignes et notes du document (update_invoice).";

async function listTemplates(): Promise<ToolResult> {
  return { success: true, data: [{ preset: 'reference', frozen: true }], message: FROZEN_TEMPLATE_MESSAGE };
}

async function getTemplateBlocks(): Promise<ToolResult> {
  return { success: true, data: { preset: 'reference', frozen: true }, message: FROZEN_TEMPLATE_MESSAGE };
}

async function addTemplateBlock(): Promise<ToolResult> {
  return { success: false, message: FROZEN_TEMPLATE_MESSAGE };
}

async function updateTemplateBlock(): Promise<ToolResult> {
  return { success: false, message: FROZEN_TEMPLATE_MESSAGE };
}

async function removeTemplateBlock(): Promise<ToolResult> {
  return { success: false, message: FROZEN_TEMPLATE_MESSAGE };
}

async function findContactByName(
  supabase: Supabase,
  userId: string | null,
  name: string
): Promise<{ id: string; nom: string; email: string | null } | null> {
  let query = supabase
    .from('contacts')
    .select('id, nom, email')
    .ilike('nom', `%${name}%`)
    .limit(1);

  if (userId) {
    query = query.eq('user_id', userId);
  }

  const { data } = await query.single();
  return data;
}

async function createContact(
  supabase: Supabase,
  userId: string | null,
  args: Record<string, unknown>
): Promise<ToolResult> {
  const { nom, email, telephone, notes } = args;

  if (!nom) {
    return { success: false, message: 'Le nom du contact est requis.' };
  }

  const { data, error } = await supabase
    .from('contacts')
    .insert({
      user_id: userId || null,
      nom: nom as string,
      email: (email as string) || null,
      telephone: (telephone as string) || null,
      notes: (notes as string) || null,
    })
    .select()
    .single();

  if (error) {
    return { success: false, message: `Erreur: ${error.message}` };
  }

  const contactInfo = [
    data.nom,
    data.email ? `(${data.email})` : null,
    data.telephone ? `Tel: ${data.telephone}` : null,
  ].filter(Boolean).join(' ');

  return {
    success: true,
    data,
    message: `Contact "${contactInfo}" créé avec succès.\n(ID: ${data.id})`,
  };
}

async function listContacts(
  supabase: Supabase,
  userId: string | null,
  args: Record<string, unknown>
): Promise<ToolResult> {
  let clientId = args.client_id as string | undefined;
  const clientName = args.client_name as string | undefined;

  // Find client by name if needed
  if (!clientId && clientName) {
    const client = await findClientByName(supabase, userId, clientName);
    if (client) {
      clientId = client.id;
    } else {
      return { success: false, message: `Client "${clientName}" non trouvé.` };
    }
  }

  if (clientId) {
    // List contacts for a specific client
    const { data, error } = await supabase
      .from('client_contacts')
      .select(`
        *,
        contact:contacts(id, nom, email, telephone)
      `)
      .eq('client_id', clientId);
    // client_contacts rows carry the link; the contact itself is shown with its ID below

    if (error) {
      return { success: false, message: `Erreur: ${error.message}` };
    }

    if (!data || data.length === 0) {
      return { success: true, data: [], message: 'Aucun contact lié à ce client.' };
    }

    const contactList = data.map(cc => {
      const c = cc.contact as { id: string; nom: string; email: string | null; telephone: string | null };
      const flags = [
        cc.is_primary ? 'Principal' : null,
        cc.handles_billing ? 'Facturation' : null,
        cc.handles_ops ? 'Opérations' : null,
        cc.handles_management ? 'Direction' : null,
      ].filter(Boolean);
      const roleInfo = cc.role ? ` - ${cc.role}` : '';
      const flagsInfo = flags.length > 0 ? ` [${flags.join(', ')}]` : '';
      return `- ${c.nom}${idTag(c.id)}${roleInfo}${flagsInfo}${c.email ? ` (${c.email})` : ''}`;
    }).join('\n');

    return {
      success: true,
      data,
      message: `${data.length} contact(s) lié(s) au client:\n${contactList}`,
    };
  } else {
    // List all contacts
    let query = supabase.from('contacts').select('*').is('deleted_at', null).order('nom');
    if (userId) {
      query = query.eq('user_id', userId);
    }

    const { data, error } = await query;

    if (error) {
      return { success: false, message: `Erreur: ${error.message}` };
    }

    if (!data || data.length === 0) {
      return { success: true, data: [], message: 'Aucun contact trouvé.' };
    }

    const contactList = data.map(c =>
      `- ${c.nom}${idTag(c.id)}${c.email ? ` (${c.email})` : ''}${c.telephone ? ` - ${c.telephone}` : ''}`
    ).join('\n');

    return {
      success: true,
      data,
      message: `${data.length} contact(s) trouvé(s):\n${contactList}`,
    };
  }
}

async function linkContactToClient(
  supabase: Supabase,
  userId: string | null,
  args: Record<string, unknown>
): Promise<ToolResult> {
  let contactId = args.contact_id as string | undefined;
  let clientId = args.client_id as string | undefined;
  const contactName = args.contact_name as string | undefined;
  const clientName = args.client_name as string | undefined;

  // Resolve contact
  if (!contactId && contactName) {
    const contact = await findContactByName(supabase, userId, contactName);
    if (contact) {
      contactId = contact.id;
    } else {
      return { success: false, message: `Contact "${contactName}" non trouvé.` };
    }
  }

  // Resolve client
  if (!clientId && clientName) {
    const client = await findClientByName(supabase, userId, clientName);
    if (client) {
      clientId = client.id;
    } else {
      return { success: false, message: `Client "${clientName}" non trouvé.` };
    }
  }

  if (!contactId || !clientId) {
    return { success: false, message: 'Contact et client requis.' };
  }

  const linkData: Record<string, unknown> = {
    client_id: clientId,
    contact_id: contactId,
    role: (args.role as string) || null,
    handles_billing: (args.handles_billing as boolean) || false,
    handles_ops: (args.handles_ops as boolean) || false,
    handles_management: (args.handles_management as boolean) || false,
    is_primary: (args.is_primary as boolean) || false,
    preferred_channel: (args.preferred_channel as string) || null,
  };

  const { data, error } = await supabase
    .from('client_contacts')
    .insert(linkData)
    .select(`
      *,
      contact:contacts(nom),
      client:clients(nom)
    `)
    .single();

  if (error) {
    if (error.code === '23505') {
      return { success: false, message: 'Ce contact est déjà lié à ce client.' };
    }
    return { success: false, message: `Erreur: ${error.message}` };
  }

  const contactNom = (data.contact as { nom: string })?.nom;
  const clientNom = (data.client as { nom: string })?.nom;
  const roleInfo = data.role ? ` en tant que ${data.role}` : '';
  const count = await applySoleContactRule(supabase, clientId);
  const ruleInfo = count === 1
    ? ' Seul contact du client : il gère tous les rôles (opérations, facturation, direction) et devient le contact principal.'
    : count === 2 ? ` ${SECOND_CONTACT_NOTICE} Demande à l'utilisateur comment répartir les rôles.` : '';

  return {
    success: true,
    data,
    message: `Contact "${contactNom}" lié au client "${clientNom}"${roleInfo}.${ruleInfo}`,
  };
}

async function unlinkContactFromClient(
  supabase: Supabase,
  userId: string | null,
  args: Record<string, unknown>
): Promise<ToolResult> {
  let contactId = args.contact_id as string | undefined;
  let clientId = args.client_id as string | undefined;
  const contactName = args.contact_name as string | undefined;
  const clientName = args.client_name as string | undefined;

  // Resolve contact and client
  if (!contactId && contactName) {
    const contact = await findContactByName(supabase, userId, contactName);
    if (contact) contactId = contact.id;
  }
  if (!clientId && clientName) {
    const client = await findClientByName(supabase, userId, clientName);
    if (client) clientId = client.id;
  }

  if (!contactId || !clientId) {
    return { success: false, message: 'Contact et client requis.' };
  }

  const { error } = await supabase
    .from('client_contacts')
    .delete()
    .eq('contact_id', contactId)
    .eq('client_id', clientId);

  if (error) {
    return { success: false, message: `Erreur: ${error.message}` };
  }

  const count = await applySoleContactRule(supabase, clientId);

  return {
    success: true,
    data: { contact_id: contactId, client_id: clientId },
    message: count === 1
      ? 'Lien contact-client supprimé. Le contact restant gère désormais tous les rôles.'
      : 'Lien contact-client supprimé.',
  };
}

async function updateContact(
  supabase: Supabase,
  userId: string | null,
  args: Record<string, unknown>
): Promise<ToolResult> {
  let contactId = args.contact_id as string | undefined;
  const contactName = args.contact_name as string | undefined;

  if (!contactId && contactName) {
    const contact = await findContactByName(supabase, userId, contactName);
    if (contact) {
      contactId = contact.id;
    } else {
      return { success: false, message: `Contact "${contactName}" non trouvé.` };
    }
  }

  if (!contactId) {
    return { success: false, message: 'Contact non spécifié.' };
  }

  const updates: Record<string, unknown> = {};
  if (args.nom !== undefined) updates.nom = args.nom;
  if (args.email !== undefined) updates.email = args.email || null;
  if (args.telephone !== undefined) updates.telephone = args.telephone || null;
  if (args.notes !== undefined) updates.notes = args.notes || null;

  if (Object.keys(updates).length === 0) {
    return { success: false, message: 'Aucune modification spécifiée.' };
  }

  let query = supabase
    .from('contacts')
    .update(updates)
    .eq('id', contactId);

  if (userId) {
    query = query.eq('user_id', userId);
  }

  const { data, error } = await query.select().single();

  if (error) {
    return { success: false, message: `Erreur: ${error.message}` };
  }

  return {
    success: true,
    data,
    message: `Contact "${data.nom}" mis à jour.`,
  };
}

async function updateClientContact(
  supabase: Supabase,
  userId: string | null,
  args: Record<string, unknown>
): Promise<ToolResult> {
  let contactId = args.contact_id as string | undefined;
  let clientId = args.client_id as string | undefined;
  const contactName = args.contact_name as string | undefined;
  const clientName = args.client_name as string | undefined;

  // Resolve IDs
  if (!contactId && contactName) {
    const contact = await findContactByName(supabase, userId, contactName);
    if (contact) contactId = contact.id;
  }
  if (!clientId && clientName) {
    const client = await findClientByName(supabase, userId, clientName);
    if (client) clientId = client.id;
  }

  if (!contactId || !clientId) {
    return { success: false, message: 'Contact et client requis.' };
  }

  const updates: Record<string, unknown> = {};
  if (args.role !== undefined) updates.role = args.role || null;
  if (args.handles_billing !== undefined) updates.handles_billing = args.handles_billing;
  if (args.handles_ops !== undefined) updates.handles_ops = args.handles_ops;
  if (args.handles_management !== undefined) updates.handles_management = args.handles_management;
  if (args.is_primary !== undefined) updates.is_primary = args.is_primary;
  if (args.preferred_channel !== undefined) updates.preferred_channel = args.preferred_channel || null;

  if (Object.keys(updates).length === 0) {
    return { success: false, message: 'Aucune modification spécifiée.' };
  }

  const { data, error } = await supabase
    .from('client_contacts')
    .update(updates)
    .eq('contact_id', contactId)
    .eq('client_id', clientId)
    .select(`
      *,
      contact:contacts(nom),
      client:clients(nom)
    `)
    .single();

  if (error) {
    return { success: false, message: `Erreur: ${error.message}` };
  }

  const contactNom = (data.contact as { nom: string })?.nom;
  const count = await applySoleContactRule(supabase, clientId);
  return {
    success: true,
    data,
    message: count === 1
      ? `Lien mis à jour pour "${contactNom}". Seul contact du client : il garde tous les rôles.`
      : `Lien mis à jour pour "${contactNom}".`,
  };
}

async function getContactForContext(
  supabase: Supabase,
  userId: string | null,
  args: Record<string, unknown>
): Promise<ToolResult> {
  let clientId = args.client_id as string | undefined;
  const clientName = args.client_name as string | undefined;
  const context = args.context as 'FACTURATION' | 'OPERATIONNEL' | 'DIRECTION';

  if (!context) {
    return { success: false, message: 'Le contexte est requis (FACTURATION, OPERATIONNEL, DIRECTION).' };
  }

  // Resolve client
  if (!clientId && clientName) {
    const client = await findClientByName(supabase, userId, clientName);
    if (client) {
      clientId = client.id;
    } else {
      return { success: false, message: `Client "${clientName}" non trouvé.` };
    }
  }

  if (!clientId) {
    return { success: false, message: 'Client requis.' };
  }

  // Map context to flag
  const flagColumn = {
    FACTURATION: 'handles_billing',
    OPERATIONNEL: 'handles_ops',
    DIRECTION: 'handles_management',
  }[context];

  const contextLabels = {
    FACTURATION: 'la facturation',
    OPERATIONNEL: 'les opérations',
    DIRECTION: 'la direction',
  };

  // Step 1: Find contacts with matching flag for this client
  const { data: matchingContacts } = await supabase
    .from('client_contacts')
    .select(`
      *,
      contact:contacts(id, nom, email, telephone)
    `)
    .eq('client_id', clientId)
    .eq(flagColumn, true);

  if (matchingContacts && matchingContacts.length > 0) {
    // Prefer is_primary if multiple
    const primary = matchingContacts.find(cc => cc.is_primary);
    const chosen = primary || matchingContacts[0];
    const contact = chosen.contact as { id: string; nom: string; email: string | null; telephone: string | null };

    return {
      success: true,
      data: {
        found: true,
        contact,
        client_contact: chosen,
        match_type: 'exact',
      },
      message: `Contact pour ${contextLabels[context]}: ${contact.nom}${contact.email ? ` (${contact.email})` : ''}${chosen.role ? ` - ${chosen.role}` : ''}`,
    };
  }

  // Step 2: Fallback to general primary contact
  const { data: primaryContact } = await supabase
    .from('client_contacts')
    .select(`
      *,
      contact:contacts(id, nom, email, telephone)
    `)
    .eq('client_id', clientId)
    .eq('is_primary', true)
    .limit(1)
    .single();

  if (primaryContact) {
    const contact = primaryContact.contact as { id: string; nom: string; email: string | null; telephone: string | null };
    return {
      success: true,
      data: {
        found: true,
        contact,
        client_contact: primaryContact,
        match_type: 'primary_fallback',
      },
      message: `Pas de contact spécifique pour ${contextLabels[context]}. Contact principal: ${contact.nom}${contact.email ? ` (${contact.email})` : ''}`,
    };
  }

  // Step 3: No contact found
  return {
    success: true,
    data: {
      found: false,
      contact: null,
      client_contact: null,
      match_type: null,
      suggestion: `Créez un contact pour ce client et activez le flag "${flagColumn}" ou marquez-le comme contact principal.`,
    },
    message: `Aucun contact trouvé pour ${contextLabels[context]}. Vous pouvez créer un contact et le lier à ce client.`,
  };
}

// ============================================================================
// PROPOSAL HANDLERS
// ============================================================================

async function findProposalTemplateByName(
  supabase: Supabase,
  userId: string | null,
  name: string
): Promise<{ id: string; name: string } | null> {
  if (!userId) return null;
  // User templates and system templates, as in the UI
  const templates = await proposalLib.listProposalTemplates(supabase, userId);
  const lower = name.toLowerCase();
  return (
    templates.find(t => t.name.toLowerCase() === lower) ||
    templates.find(t => t.name.toLowerCase().includes(lower)) ||
    null
  );
}

const PROPOSAL_STATUS_LABELS: Record<string, string> = {
  DRAFT: 'Brouillon',
  SENT: 'Envoyée',
  ACCEPTED: 'Acceptée',
  REFUSED: 'Refusée',
};

/** Accepts draft/sent/accepted/refused in any case, as the DB stores upper case */
function toProposalStatus(value: unknown): 'DRAFT' | 'SENT' | 'ACCEPTED' | 'REFUSED' | null {
  const v = typeof value === 'string' ? value.toUpperCase() : '';
  return v === 'DRAFT' || v === 'SENT' || v === 'ACCEPTED' || v === 'REFUSED' ? v : null;
}

async function listProposalTemplates(
  supabase: Supabase,
  userId: string | null
): Promise<ToolResult> {
  if (!userId) {
    return { success: false, message: 'Vous devez être connecté.' };
  }

  const templates = await proposalLib.listProposalTemplates(supabase, userId);
  if (templates.length === 0) {
    return {
      success: true,
      data: [],
      message: 'Aucun modèle de proposition.\n\nCréez-en un avec create_proposal_template.',
    };
  }

  const templateList = templates
    .map(t => `• ${t.name}${idTag(t.id)} (style ${t.preset_id || 'classic'}${t.is_system ? ', modèle système' : ''}${t.is_default ? ', par défaut' : ''})`)
    .join('\n');

  return {
    success: true,
    data: templates,
    message: `${templates.length} modèle(s) de proposition:\n${templateList}`,
  };
}

async function createProposalTemplate(
  supabase: Supabase,
  userId: string | null,
  args: Record<string, unknown>
): Promise<ToolResult> {
  if (!userId) {
    return { success: false, message: 'Vous devez être connecté.' };
  }

  const name = (args.name as string | undefined)?.trim();
  if (!name) {
    return { success: false, message: 'Le nom du modèle est requis.' };
  }
  const styleKey = ['classic', 'modern', 'elegant'].includes(args.style_key as string) ? (args.style_key as string) : 'classic';

  const created = await proposalLib.createProposalTemplate(supabase, userId, {
    name,
    theme: args.accent_color ? { accentColor: args.accent_color as string } : undefined,
  });
  if (!created.success || !created.data) {
    return { success: false, message: `Erreur: ${created.error || 'modèle non créé'}` };
  }
  if (styleKey !== 'classic') {
    await supabase.from('proposal_templates').update({ preset_id: styleKey }).eq('id', created.data.id);
  }

  return {
    success: true,
    data: created.data,
    message: `Modèle "${created.data.name}"${idTag(created.data.id)} créé (style ${styleKey}).`,
  };
}

async function addProposalTemplateSection(
  supabase: Supabase,
  userId: string | null,
  args: Record<string, unknown>
): Promise<ToolResult> {
  if (!userId) {
    return { success: false, message: 'Vous devez être connecté.' };
  }

  let templateId = args.template_id as string | undefined;
  const templateName = args.template_name as string | undefined;
  const title = (args.title as string | undefined)?.trim();
  const body = (args.body as string | undefined)?.trim();

  if (!templateId && templateName) {
    const template = await findProposalTemplateByName(supabase, userId, templateName);
    if (!template) return { success: false, message: `Modèle "${templateName}" non trouvé.` };
    templateId = template.id;
  }
  if (!templateId) return { success: false, message: 'Modèle requis (template_id ou template_name).' };
  if (!title || !body) return { success: false, message: 'Titre et contenu requis.' };

  const added = await proposalLib.addTemplateSection(supabase, userId, templateId, { title, body });
  if (!added.success || !added.data) {
    return {
      success: false,
      message: added.error === 'Template not found' ? 'Modèle non trouvé (les modèles système ne sont pas modifiables).' : `Erreur: ${added.error}`,
    };
  }

  return {
    success: true,
    data: added.data,
    message: `Section "${title}" ajoutée au modèle${idTag(templateId)}.`,
  };
}

async function listProposalsHandler(
  supabase: Supabase,
  userId: string | null,
  args: Record<string, unknown>
): Promise<ToolResult> {
  if (!userId) {
    return { success: false, message: 'Vous devez être connecté.' };
  }

  let clientId = args.client_id as string | undefined;
  const clientName = args.client_name as string | undefined;
  if (!clientId && clientName) {
    const client = await findClientByName(supabase, userId, clientName);
    if (!client) return { success: false, message: `Client "${clientName}" non trouvé.` };
    clientId = client.id;
  }

  const proposals = await proposalLib.listProposals(supabase, userId, {
    client_id: clientId,
    deal_id: (args.deal_id as string) || undefined,
    status: toProposalStatus(args.status) || undefined,
  });

  if (proposals.length === 0) {
    return { success: true, data: [], message: 'Aucune proposition trouvée.' };
  }

  type Row = (typeof proposals)[number] & {
    client?: { nom?: string } | null;
    deal?: { id?: string; title?: string } | null;
  };
  const proposalList = (proposals as Row[])
    .slice(0, 20)
    .map(p => {
      const statusLabel = PROPOSAL_STATUS_LABELS[p.status] || p.status;
      return `• ${p.title}${idTag(p.id)} – ${p.client?.nom || 'N/A'} (${statusLabel})${p.deal?.id ? ` – deal « ${p.deal.title} »${idTag(p.deal.id)}` : ''}`;
    })
    .join('\n');

  return {
    success: true,
    data: proposals,
    message: `${proposals.length} proposition(s):\n${proposalList}`,
  };
}

async function createProposalHandler(
  supabase: Supabase,
  userId: string | null,
  args: Record<string, unknown>
): Promise<ToolResult> {
  if (!userId) {
    return { success: false, message: 'Vous devez être connecté.' };
  }

  const dealId = args.deal_id as string | undefined;
  if (!dealId) {
    return {
      success: false,
      message: 'deal_id obligatoire : une proposition est toujours rattachée à un deal. Utilise list_deals pour trouver son ID.',
    };
  }

  let templateId = args.template_id as string | undefined;
  const templateName = args.template_name as string | undefined;
  if (!templateId && templateName) {
    const template = await findProposalTemplateByName(supabase, userId, templateName);
    if (!template) return { success: false, message: `Modèle "${templateName}" non trouvé.` };
    templateId = template.id;
  }
  if (!templateId) {
    // Default template, else ask
    const templates = await proposalLib.listProposalTemplates(supabase, userId);
    const fallback = templates.find(t => t.is_default) || (templates.length === 1 ? templates[0] : undefined);
    if (!fallback) {
      return templates.length
        ? { success: false, message: `Quel modèle utiliser ?\n${templates.map(t => `• ${t.name}${idTag(t.id)}`).join('\n')}` }
        : { success: false, message: "Aucun modèle de proposition disponible : créez-en un d'abord." };
    }
    templateId = fallback.id;
  }

  const created = await proposalLib.createProposalFromDeal(supabase, userId, dealId, templateId, args.title as string | undefined);
  if (!created.success || !created.data) {
    const reason = created.error === 'Deal not found' ? 'deal non trouvé' : created.error === 'Template not found' ? 'modèle non trouvé' : created.error;
    return { success: false, message: `Proposition non créée : ${reason}.` };
  }

  return {
    success: true,
    data: created.data,
    message: `Proposition "${created.data.title}"${idTag(created.data.id)} créée en brouillon pour le deal${idTag(dealId)}.\nÉtapes suivantes : get_client_contacts_for_proposal puis set_proposal_recipients pour les destinataires.`,
  };
}

async function getClientContactsForProposal(
  supabase: Supabase,
  userId: string | null,
  args: Record<string, unknown>
): Promise<ToolResult> {
  if (!userId) {
    return { success: false, message: 'Vous devez être connecté.' };
  }

  let clientId = args.client_id as string | undefined;
  const clientName = args.client_name as string | undefined;

  // Resolve client
  if (!clientId && clientName) {
    const client = await findClientByName(supabase, userId, clientName);
    if (client) {
      clientId = client.id;
    } else {
      return { success: false, message: `Client "${clientName}" non trouvé.` };
    }
  }

  if (!clientId) {
    return { success: false, message: 'Client requis.' };
  }

  // Verify client ownership
  const { data: client } = await supabase
    .from('clients')
    .select('id, nom')
    .eq('id', clientId)
    .eq('user_id', userId)
    .single();

  if (!client) {
    return { success: false, message: 'Client non trouvé.' };
  }

  const { data: contacts, error } = await supabase
    .from('client_contacts')
    .select(`
      role,
      is_primary,
      contact:contacts(id, nom, prenom, email, telephone)
    `)
    .eq('client_id', clientId);

  if (error) {
    return { success: false, message: `Erreur: ${error.message}` };
  }

  if (!contacts || contacts.length === 0) {
    return {
      success: true,
      data: [],
      message: `Aucun contact lié au client "${client.nom}".`,
    };
  }

  const contactList = contacts.map(cc => {
    const contactData = cc.contact;
    const c = (Array.isArray(contactData) ? contactData[0] : contactData) as { id: string; nom: string; prenom: string | null; email: string | null } | null;
    if (!c) return null;
    const fullName = c.prenom ? `${c.prenom} ${c.nom}` : c.nom;
    const roleInfo = cc.role ? ` (${cc.role})` : '';
    const primaryMark = cc.is_primary ? ' [Principal]' : '';
    return `• ${fullName}${roleInfo}${primaryMark} - ID: ${c.id}`;
  }).filter(Boolean).join('\n');

  return {
    success: true,
    data: contacts,
    message: `Contacts du client "${client.nom}":\n${contactList}\n\nUtilisez les IDs pour set_proposal_recipients.`,
  };
}

async function setProposalRecipientsHandler(
  supabase: Supabase,
  userId: string | null,
  args: Record<string, unknown>
): Promise<ToolResult> {
  if (!userId) {
    return { success: false, message: 'Vous devez être connecté.' };
  }

  const proposalId = args.proposal_id as string;
  const contactIds = args.contact_ids as string[];
  if (!proposalId) return { success: false, message: 'ID de proposition requis.' };
  if (!Array.isArray(contactIds)) return { success: false, message: 'Liste de contact_ids requise.' };

  const res = await proposalLib.setProposalRecipients(supabase, userId, proposalId, contactIds);
  if (!res.success) return { success: false, message: `Erreur: ${res.error || 'proposition non trouvée'}` };

  return {
    success: true,
    data: { proposal_id: proposalId, recipient_count: contactIds.length },
    message: `${contactIds.length} destinataire(s) défini(s) pour la proposition${idTag(proposalId)}.`,
  };
}

async function setProposalStatusHandler(
  supabase: Supabase,
  userId: string | null,
  args: Record<string, unknown>
): Promise<ToolResult> {
  if (!userId) {
    return { success: false, message: 'Vous devez être connecté.' };
  }

  const proposalId = args.proposal_id as string;
  const status = toProposalStatus(args.status);
  if (!proposalId) return { success: false, message: 'ID de proposition requis.' };
  if (!status) return { success: false, message: 'Statut invalide : draft, sent, accepted ou refused.' };

  const res = await proposalLib.setProposalStatus(supabase, userId, proposalId, status);
  if (!res.success || !res.data) return { success: false, message: 'Proposition non trouvée.' };

  const note =
    status === 'SENT'
      ? "\nAucun e-mail n'a été envoyé : partagez le lien (get_proposal_public_link) ou envoyez-le avec send_custom_email."
      : '';
  return {
    success: true,
    data: res.data,
    message: `Proposition "${res.data.title}"${idTag(res.data.id)} : ${PROPOSAL_STATUS_LABELS[status].toLowerCase()}.${note}`,
  };
}

async function getProposalPublicLink(
  supabase: Supabase,
  userId: string | null,
  args: Record<string, unknown>
): Promise<ToolResult> {
  if (!userId) {
    return { success: false, message: 'Vous devez être connecté.' };
  }

  const proposalId = args.proposal_id as string;
  if (!proposalId) return { success: false, message: 'ID de proposition requis.' };

  const { data: proposal } = await supabase
    .from('proposals')
    .select('id, title, public_token, status')
    .eq('id', proposalId)
    .eq('owner_user_id', userId)
    .is('deleted_at', null)
    .maybeSingle();
  if (!proposal) return { success: false, message: 'Proposition non trouvée.' };

  const publicLink = `${appUrl()}/p/${proposal.public_token}`;

  return {
    success: true,
    data: { proposal_id: proposal.id, public_token: proposal.public_token, public_link: publicLink, status: proposal.status },
    message: `Lien public de "${proposal.title}" : ${publicLink}\nStatut : ${PROPOSAL_STATUS_LABELS[proposal.status] || proposal.status}`,
  };
}

// ============================================================================
// PROPOSAL PAGE EDITING TOOLS
// ============================================================================

async function proposalCreatePage(
  supabase: Supabase,
  userId: string | null,
  args: Record<string, unknown>
): Promise<ToolResult> {
  if (!userId) {
    return { success: false, message: 'Vous devez être connecté.' };
  }

  const proposalId = args.proposal_id as string;
  const title = args.title as string;
  const content = args.content as string | undefined;

  if (!proposalId || !title) {
    return { success: false, message: 'ID de proposition et titre requis.' };
  }

  // Verify proposal belongs to user
  const { data: proposal, error: propError } = await supabase
    .from('proposals')
    .select('id, owner_user_id')
    .eq('id', proposalId)
    .eq('owner_user_id', userId)
    .single();

  if (propError || !proposal) {
    return { success: false, message: 'Proposition non trouvée.' };
  }

  // Get max sort_order
  const { data: lastPage } = await supabase
    .from('proposal_pages')
    .select('sort_order')
    .eq('proposal_id', proposalId)
    .order('sort_order', { ascending: false })
    .limit(1)
    .single();

  const sortOrder = (lastPage?.sort_order ?? -1) + 1;

  // Convert text to TipTap JSON
  const tiptapContent = content
    ? {
        type: 'doc',
        content: content.split('\n\n').map(p => ({
          type: 'paragraph',
          content: p.trim() ? [{ type: 'text', text: p.trim() }] : [],
        })),
      }
    : { type: 'doc', content: [{ type: 'paragraph' }] };

  const { data: page, error } = await supabase
    .from('proposal_pages')
    .insert({
      proposal_id: proposalId,
      title,
      sort_order: sortOrder,
      content: tiptapContent,
      is_cover: false,
      is_visible: true,
    })
    .select()
    .single();

  if (error) {
    return { success: false, message: `Erreur: ${error.message}` };
  }

  return {
    success: true,
    data: { page_id: page.id, title: page.title },
    message: `Page "${title}" créée avec succès.`,
  };
}

async function proposalUpdatePage(
  supabase: Supabase,
  userId: string | null,
  args: Record<string, unknown>
): Promise<ToolResult> {
  if (!userId) {
    return { success: false, message: 'Vous devez être connecté.' };
  }

  const proposalId = args.proposal_id as string;
  const pageId = args.page_id as string;
  const content = args.content as string;
  const title = args.title as string | undefined;

  if (!proposalId || !pageId || !content) {
    return { success: false, message: 'ID de proposition, ID de page et contenu requis.' };
  }

  // Verify proposal belongs to user
  const { data: proposal, error: propError } = await supabase
    .from('proposals')
    .select('id')
    .eq('id', proposalId)
    .eq('owner_user_id', userId)
    .single();

  if (propError || !proposal) {
    return { success: false, message: 'Proposition non trouvée.' };
  }

  // Convert text to TipTap JSON
  const tiptapContent = {
    type: 'doc',
    content: content.split('\n\n').map(p => ({
      type: 'paragraph',
      content: p.trim() ? [{ type: 'text', text: p.trim() }] : [],
    })),
  };

  const updateData: Record<string, unknown> = { content: tiptapContent };
  if (title) {
    updateData.title = title;
  }

  const { error } = await supabase
    .from('proposal_pages')
    .update(updateData)
    .eq('id', pageId)
    .eq('proposal_id', proposalId);

  if (error) {
    return { success: false, message: `Erreur: ${error.message}` };
  }

  return {
    success: true,
    message: `Page mise à jour avec succès.`,
  };
}

async function proposalListPages(
  supabase: Supabase,
  userId: string | null,
  args: Record<string, unknown>
): Promise<ToolResult> {
  if (!userId) {
    return { success: false, message: 'Vous devez être connecté.' };
  }

  const proposalId = args.proposal_id as string;

  if (!proposalId) {
    return { success: false, message: 'ID de proposition requis.' };
  }

  // Verify proposal belongs to user
  const { data: proposal, error: propError } = await supabase
    .from('proposals')
    .select('id, title')
    .eq('id', proposalId)
    .eq('owner_user_id', userId)
    .single();

  if (propError || !proposal) {
    return { success: false, message: 'Proposition non trouvée.' };
  }

  // Get pages
  const { data: pages, error } = await supabase
    .from('proposal_pages')
    .select('id, title, sort_order, is_cover, is_visible, content')
    .eq('proposal_id', proposalId)
    .order('sort_order', { ascending: true });

  if (error) {
    return { success: false, message: `Erreur: ${error.message}` };
  }

  if (!pages || pages.length === 0) {
    return {
      success: true,
      data: { pages: [] },
      message: 'Aucune page dans cette proposition.',
    };
  }

  // Extract text content from TipTap for preview
  const extractText = (content: unknown): string => {
    if (!content || typeof content !== 'object') return '';
    const doc = content as { content?: Array<{ content?: Array<{ text?: string }> }> };
    return (
      doc.content
        ?.map(node => node.content?.map(c => c.text || '').join('') || '')
        .join(' ')
        .substring(0, 100) || ''
    );
  };

  const pageList = pages.map(p => {
    const preview = extractText(p.content);
    return `${p.is_cover ? '[Couverture]' : `[Page ${p.sort_order + 1}]`} ${p.title}${preview ? ` - "${preview}..."` : ''}`;
  }).join('\n');

  return {
    success: true,
    data: {
      proposal_title: proposal.title,
      pages: pages.map(p => ({
        id: p.id,
        title: p.title,
        is_cover: p.is_cover,
        is_visible: p.is_visible,
        preview: extractText(p.content),
      })),
    },
    message: `Pages de la proposition "${proposal.title}":\n${pageList}`,
  };
}

async function proposalRewriteContent(
  args: Record<string, unknown>
): Promise<ToolResult> {
  const originalText = args.original_text as string;
  const style = args.style as string;

  if (!originalText || !style) {
    return { success: false, message: 'Texte original et style requis.' };
  }

  // Pour l'instant, retourner le texte avec une indication du style
  // En production, on pourrait appeler GPT pour réécrire
  const styleDescriptions: Record<string, string> = {
    formel: 'dans un ton professionnel et formel',
    decontracte: 'dans un ton amical et décontracté',
    persuasif: 'dans un ton persuasif et engageant',
    concis: 'de manière plus concise',
  };

  return {
    success: true,
    data: {
      original: originalText,
      style,
      rewritten: originalText, // En production: résultat de GPT
    },
    message: `Pour réécrire ce texte ${styleDescriptions[style] || style}, voici une proposition:\n\n"${originalText}"\n\n(Fonctionnalité de réécriture IA à venir)`,
  };
}

// ============================================================================
// DEAL HANDLERS
// ============================================================================

async function createDeal(
  supabase: Supabase,
  userId: string | null,
  args: Record<string, unknown>
): Promise<ToolResult> {
  const { client_id, client_name, title, description, estimated_amount } = args;
  const service_type = isServiceType(args.service_type) ? args.service_type : null;

  if (!title) {
    return { success: false, message: 'Le titre du deal est requis.' };
  }

  // Trouver le client
  let clientId = client_id as string | undefined;
  if (!clientId && client_name) {
    const { data: client } = await supabase
      .from('clients')
      .select('id, nom')
      .eq('user_id', userId)
      .ilike('nom', `%${client_name}%`)
      .limit(1)
      .single();

    if (client) {
      clientId = client.id;
    } else {
      return { success: false, message: `Client "${client_name}" non trouvé. Créez d'abord le client.` };
    }
  }

  if (!clientId) {
    return { success: false, message: 'Un client est requis pour créer un deal. Précisez client_id ou client_name.' };
  }

  const { data, error } = await supabase
    .from('deals')
    .insert({
      user_id: userId,
      client_id: clientId,
      title: title as string,
      description: (description as string) || null,
      estimated_amount: (estimated_amount as number) || null,
      service_type,
      brief_notes: typeof args.brief_notes === 'string' && args.brief_notes.trim() ? args.brief_notes.trim() : null,
      status: 'new',
    })
    .select(`
      *,
      client:clients(nom)
    `)
    .single();

  if (error) {
    return { success: false, message: `Erreur lors de la création du deal: ${error.message}` };
  }

  // Dates de prestation (jour J), inscrites à l'agenda
  const dateLines: string[] = [];
  const rawDates = Array.isArray(args.performance_dates) ? (args.performance_dates as Record<string, unknown>[]) : [];
  if (userId) {
    for (const d of rawDates.slice(0, 10)) {
      const r = await createPerformanceDate(supabase, userId, { dealId: data.id }, {
        performance_date: String(d.date ?? ''),
        start_time: typeof d.time === 'string' ? d.time : null,
        location: typeof d.location === 'string' ? d.location : null,
        note: typeof d.note === 'string' ? d.note : null,
      });
      if ('error' in r) dateLines.push(`⚠️ Date ${String(d.date)} non enregistrée : ${r.error}`);
      else
        dateLines.push(
          `📅 ${formatPerformanceDate(r.date)}${r.calendar === true ? ' (inscrite dans Google Agenda)' : r.calendar === false ? ' (Google Agenda non connecté)' : ` (Google Agenda : ${r.calendar})`}`
        );
    }
  }

  return {
    success: true,
    data,
    message: `Deal "${data.title}" créé avec succès pour le client ${data.client?.nom}. Statut: nouveau.${dateLines.length ? `\n${dateLines.join('\n')}` : ''}\n(ID: ${data.id})`,
  };
}

async function listDeals(
  supabase: Supabase,
  userId: string | null,
  args: Record<string, unknown>
): Promise<ToolResult> {
  const { client_id, client_name, status } = args;

  let query = supabase
    .from('deals')
    .select(`
      id, title, status, estimated_amount, final_amount,
      created_at, sent_at, won_at, lost_at,
      mission_id,
      client:clients(id, nom)
    `)
    .eq('user_id', userId)
    .is('deleted_at', null)
    .order('created_at', { ascending: false });

  if (status) {
    query = query.eq('status', status);
  }

  if (client_id) {
    query = query.eq('client_id', client_id);
  }

  const { data, error } = await query.limit(20);

  if (error) {
    return { success: false, message: `Erreur: ${error.message}` };
  }

  // Filtrer par nom de client si spécifié
  let deals = data || [];
  if (client_name && !client_id) {
    const searchTerm = (client_name as string).toLowerCase();
    deals = deals.filter(d => {
      const clientNom = (d.client as { nom?: string } | null)?.nom;
      return clientNom?.toLowerCase().includes(searchTerm);
    });
  }

  if (deals.length === 0) {
    return { success: true, data: [], message: 'Aucun deal trouvé.' };
  }

  const statusLabels: Record<string, string> = {
    new: '🆕 Nouveau',
    draft: '📝 Brouillon',
    sent: '📤 Envoyé',
    won: '🏆 Gagné',
    lost: '❌ Perdu',
    archived: '📦 Archivé',
  };

  const summary = deals.map(d => {
    const amount = d.final_amount || d.estimated_amount;
    const amountStr = amount ? ` - ${money(amount)} HT` : '';
    const clientNom = (d.client as { nom?: string } | null)?.nom || 'N/A';
    const mission = d.mission_id ? ` – mission${idTag(d.mission_id)}` : '';
    return `• ${d.title}${idTag(d.id)} (${clientNom}) ${statusLabels[d.status] || d.status}${amountStr}${mission}`;
  }).join('\n');

  return {
    success: true,
    data: deals,
    message: `${deals.length} deal(s) trouvé(s):\n${summary}`,
  };
}

async function getDeal(
  supabase: Supabase,
  userId: string | null,
  args: Record<string, unknown>
): Promise<ToolResult> {
  const { deal_id } = args;

  if (!deal_id) {
    return { success: false, message: 'ID du deal requis.' };
  }

  const { data, error } = await supabase
    .from('deals')
    .select(`
      *,
      client:clients(id, nom, email),
      deal_contacts(contact:contacts(id, nom, email)),
      quotes(id, numero, status, total_ttc, deleted_at)
    `)
    .eq('id', deal_id)
    .eq('user_id', userId)
    .single();

  if (error || !data) {
    return { success: false, message: 'Deal non trouvé.' };
  }

  const statusLabels: Record<string, string> = {
    new: 'Nouveau',
    draft: 'Brouillon',
    sent: 'Envoyé',
    won: 'Gagné',
    lost: 'Perdu',
    archived: 'Archivé',
  };

  const amount = data.final_amount || data.estimated_amount;
  const amountStr = amount ? `${money(amount)} HT` : 'Non défini';
  type DealQuote = { id: string; numero: string; status: string; total_ttc: number; deleted_at: string | null };
  const quotes =
    ((data.quotes as DealQuote[] | null) || [])
      .filter(q => !q.deleted_at)
      .map(q => `${q.numero} (${q.status}, ${money(q.total_ttc)} TTC)${idTag(q.id)}`)
      .join(', ') || 'aucun';
  const contacts =
    ((data.deal_contacts as Array<{ contact: { id: string; nom: string; email: string | null } | null }> | null) || [])
      .map(dc => dc.contact)
      .filter(Boolean)
      .map(c => `${c!.nom}${c!.email ? ` <${c!.email}>` : ''}${idTag(c!.id)}`)
      .join(', ') || 'aucun';

  return {
    success: true,
    data,
    message: [
      `Deal: ${data.title}${idTag(data.id)}`,
      `Client: ${data.client?.nom || 'N/A'}${idTag(data.client?.id)}`,
      `Statut: ${statusLabels[data.status] || data.status}`,
      `Montant: ${amountStr}`,
      `Mission: ${data.mission_id ? `liée${idTag(data.mission_id)}` : 'aucune'}`,
      `Devis: ${quotes}`,
      `Contacts: ${contacts}`,
      `Description: ${data.description || 'Aucune'}`,
    ].join('\n'),
  };
}

async function updateDealStatus(
  supabase: Supabase,
  userId: string | null,
  args: Record<string, unknown>
): Promise<ToolResult> {
  const { deal_id, status } = args;

  if (!deal_id || !status) {
    return { success: false, message: 'ID du deal et nouveau statut requis.' };
  }

  const validStatuses = ['new', 'draft', 'sent', 'won', 'lost', 'archived'];
  if (!validStatuses.includes(status as string)) {
    return { success: false, message: `Statut invalide. Valeurs possibles: ${validStatuses.join(', ')}` };
  }

  // Récupérer le deal actuel
  const { data: currentDeal, error: fetchError } = await supabase
    .from('deals')
    .select('*, client:clients(id, nom)')
    .eq('id', deal_id)
    .eq('user_id', userId)
    .single();

  if (fetchError || !currentDeal) {
    return { success: false, message: 'Deal non trouvé.' };
  }

  // Mettre à jour le statut
  const { data, error } = await supabase
    .from('deals')
    .update({ status: status as string })
    .eq('id', deal_id)
    .select()
    .single();

  if (error) {
    return { success: false, message: `Erreur: ${error.message}` };
  }

  let extraMessage = '';

  // Si statut devient "won", suggérer la création d'une mission (sans l'exécuter)
  if (status === 'won' && currentDeal.status !== 'won') {
    extraMessage = ` Voulez-vous créer une mission pour ce deal ?`;
  }

  const statusLabels: Record<string, string> = {
    new: 'Nouveau',
    draft: 'Brouillon',
    sent: 'Envoyé',
    won: 'Gagné 🏆',
    lost: 'Perdu',
    archived: 'Archivé',
  };

  return {
    success: true,
    data,
    message: `Deal "${currentDeal.title}" mis à jour: ${statusLabels[currentDeal.status]} → ${statusLabels[status as string]}.${extraMessage}`,
  };
}

// ============================================================================
// MISSION HANDLERS
// ============================================================================

async function createMission(
  supabase: Supabase,
  userId: string | null,
  args: Record<string, unknown>
): Promise<ToolResult> {
  const { title, description } = args;
  let dealId = args.deal_id as string | undefined;
  const service_type = isServiceType(args.service_type) ? args.service_type : null;

  if (!title) {
    return { success: false, message: 'Titre de la mission requis.' };
  }

  // Direct mission (client called directly): a won deal is created with it, so
  // every mission and its documents stay attached to a deal
  let createdDeal = false;
  if (!dealId) {
    let clientId = args.client_id as string | undefined;
    if (!clientId && args.client_name) {
      const client = await findClientByName(supabase, userId, args.client_name as string);
      if (!client) return { success: false, message: `Client "${args.client_name}" non trouvé.` };
      clientId = client.id;
    }
    if (!clientId) {
      return { success: false, message: 'Précisez le deal (deal_id) ou, pour une mission directe, le client (client_id ou client_name).' };
    }
    const { data: deal, error: dealError } = await supabase
      .from('deals')
      .insert({
        user_id: userId,
        client_id: clientId,
        title: title as string,
        description: (description as string) || null,
        estimated_amount: (args.estimated_amount as number) || null,
        service_type,
        status: 'won',
        won_at: new Date().toISOString(),
      })
      .select('id')
      .single();
    if (dealError || !deal) return { success: false, message: `Deal non créé : ${dealError?.message}` };
    dealId = deal.id as string;
    createdDeal = true;
  }

  const { data: deal } = await supabase
    .from('deals')
    .select('id, client_id, title, status, mission_id, estimated_amount, final_amount, service_type')
    .eq('id', dealId)
    .eq('user_id', userId)
    .is('deleted_at', null)
    .maybeSingle();
  if (!deal) return { success: false, message: 'Deal non trouvé.' };

  // One mission per deal: give back the existing one
  const { data: existing } = await supabase
    .from('missions')
    .select('id, title, deleted_at')
    .eq('deal_id', deal.id)
    .maybeSingle();
  if (existing && !existing.deleted_at) {
    if (!deal.mission_id) await supabase.from('deals').update({ mission_id: existing.id }).eq('id', deal.id);
    return {
      success: true,
      data: existing,
      message: `Ce deal a déjà une mission : « ${existing.title} »${idTag(existing.id)}.`,
    };
  }
  if (existing?.deleted_at) {
    return { success: false, message: `La mission de ce deal est dans la corbeille${idTag(existing.id)} : restaurez-la plutôt que d'en créer une nouvelle.` };
  }

  // A mission starts from a won deal
  if (deal.status !== 'won') {
    return {
      success: false,
      message:
        `Le deal « ${deal.title} »${idTag(deal.id)} n'est pas gagné (statut : ${deal.status}). ` +
        "Une mission se lance depuis un deal gagné : propose à l'utilisateur de passer le deal en Gagné " +
        '(update_deal_status, status "won"), puis relance create_mission.',
    };
  }

  const { data, error } = await supabase
    .from('missions')
    .insert({
      user_id: userId,
      deal_id: deal.id,
      client_id: deal.client_id,
      title: title as string,
      description: (description as string) || null,
      estimated_amount: (args.estimated_amount as number) || deal.final_amount || deal.estimated_amount || null,
      service_type: service_type || deal.service_type || null,
      status: 'in_progress',
      started_at: new Date().toISOString(),
      visible_on_verifolio: false,
    })
    .select()
    .single();

  if (error) {
    return { success: false, message: `Erreur: ${error.message}` };
  }

  // Same links as the "Créer la mission" button: deal ↔ mission, contacts, tags
  const [contacts, tags] = await Promise.all([
    supabase.from('deal_contacts').select('contact_id, role, is_primary').eq('deal_id', deal.id),
    supabase.from('deal_tags').select('tag, color').eq('deal_id', deal.id),
    supabase.from('deals').update({ mission_id: data.id }).eq('id', deal.id),
  ]);
  if (contacts.data?.length) {
    await supabase.from('mission_contacts').insert(contacts.data.map(c => ({ ...c, mission_id: data.id })));
  }
  if (tags.data?.length) {
    await supabase.from('mission_tags').insert(tags.data.map(t => ({ ...t, mission_id: data.id })));
  }

  return {
    success: true,
    data,
    message:
      `Mission "${data.title}"${idTag(data.id)} créée (en cours), liée au deal « ${deal.title} »${idTag(deal.id)}.` +
      (createdDeal ? ' Mission directe : un deal gagné a été créé avec elle.' : ''),
  };
}

async function listMissions(
  supabase: Supabase,
  userId: string | null,
  args: Record<string, unknown>
): Promise<ToolResult> {
  if (!userId) {
    return {
      success: false,
      message: 'Vous devez être connecté pour voir vos missions.',
    };
  }

  const { client_id, client_name, status } = args;

  let query = supabase
    .from('missions')
    .select(`
      id, title, status, estimated_amount, final_amount,
      started_at, delivered_at, invoiced_at, paid_at,
      client:clients(id, nom),
      deal:deals!missions_deal_id_fkey(id, title)
    `)
    .eq('user_id', userId)
    .is('deleted_at', null)
    .order('created_at', { ascending: false });

  if (status) {
    query = query.eq('status', status);
  }

  if (client_id) {
    query = query.eq('client_id', client_id);
  }

  const { data, error } = await query.limit(20);

  if (error) {
    return { success: false, message: `Erreur: ${error.message}` };
  }

  let missions = data || [];
  if (client_name && !client_id) {
    const searchTerm = (client_name as string).toLowerCase();
    missions = missions.filter(m => {
      const clientNom = (m.client as { nom?: string } | null)?.nom;
      return clientNom?.toLowerCase().includes(searchTerm);
    });
  }

  if (missions.length === 0) {
    return { success: true, data: [], message: 'Aucune mission trouvée.' };
  }

  const statusLabels: Record<string, string> = {
    in_progress: '🔄 En cours',
    delivered: '📦 Livrée',
    to_invoice: '💰 À facturer',
    invoiced: '📄 Facturée',
    paid: '✅ Payée',
    closed: '🔒 Terminée',
    cancelled: '❌ Annulée',
  };

  const financials = await loadMissionFinancials(supabase, missions);
  const summary = missions.map(m => {
    const clientNom = (m.client as { nom?: string } | null)?.nom || 'N/A';
    const deal = m.deal as { id?: string; title?: string } | null;
    const f = financials.get(m.id);
    const figures = f ? `\n  ${describeMissionFinancials(f, n => money(n))}` : '';
    return `• ${m.title}${idTag(m.id)} (${clientNom}) ${statusLabels[m.status] || m.status}${deal?.id ? ` – deal${idTag(deal.id)}` : ''}${figures}`;
  }).join('\n');

  return {
    success: true,
    data: missions,
    message: `${missions.length} mission(s) trouvée(s):\n${summary}`,
  };
}

async function getMission(
  supabase: Supabase,
  userId: string | null,
  args: Record<string, unknown>
): Promise<ToolResult> {
  const { mission_id } = args;

  if (!mission_id) {
    return { success: false, message: 'ID de la mission requis.' };
  }

  const { data, error } = await supabase
    .from('missions')
    .select(`
      *,
      client:clients(id, nom, email),
      deal:deals!missions_deal_id_fkey(id, title, status),
      mission_invoices(invoice:invoices(id, numero, status, total_ttc, deleted_at))
    `)
    .eq('id', mission_id)
    .eq('user_id', userId)
    .single();

  if (error || !data) {
    return { success: false, message: 'Mission non trouvée.' };
  }

  const statusLabels: Record<string, string> = {
    in_progress: 'En cours',
    delivered: 'Livrée',
    to_invoice: 'À facturer',
    invoiced: 'Facturée',
    paid: 'Payée',
    closed: 'Terminée',
    cancelled: 'Annulée',
  };

  type LinkedInvoice = { id: string; numero: string; status: string; deleted_at: string | null } | null;
  const invoices =
    (data.mission_invoices as Array<{ invoice: LinkedInvoice }> | null)
      ?.map(mi => mi.invoice)
      .filter((i): i is NonNullable<LinkedInvoice> => !!i && !i.deleted_at)
      .map(i => `${i.numero} (${i.status})${idTag(i.id)}`)
      .join(', ') || 'Aucune';
  const f = (await loadMissionFinancials(supabase, [data])).get(data.id);

  return {
    success: true,
    data,
    message: [
      `Mission: ${data.title}${idTag(data.id)}`,
      `Client: ${data.client?.nom || 'N/A'}${idTag(data.client?.id)}`,
      `Deal: ${data.deal ? `${data.deal.title}${idTag(data.deal.id)}` : 'aucun'}`,
      `Statut: ${statusLabels[data.status] || data.status}`,
      f ? `Chiffres: ${describeMissionFinancials(f, n => money(n))}` : '',
      `Factures: ${invoices}`,
    ].filter(Boolean).join('\n'),
  };
}

async function updateMissionStatus(
  supabase: Supabase,
  userId: string | null,
  args: Record<string, unknown>
): Promise<ToolResult> {
  const { mission_id, status } = args;

  if (!mission_id || !status) {
    return { success: false, message: 'ID de la mission et nouveau statut requis.' };
  }

  const validStatuses = ['in_progress', 'delivered', 'to_invoice', 'invoiced', 'paid', 'closed', 'cancelled'];
  if (!validStatuses.includes(status as string)) {
    return { success: false, message: `Statut invalide. Valeurs possibles: ${validStatuses.join(', ')}` };
  }

  const { data: currentMission } = await supabase
    .from('missions')
    .select('*, client:clients(nom)')
    .eq('id', mission_id)
    .eq('user_id', userId)
    .single();

  if (!currentMission) {
    return { success: false, message: 'Mission non trouvée.' };
  }

  const { data, error } = await supabase
    .from('missions')
    .update({ status: status as string })
    .eq('id', mission_id)
    .select()
    .single();

  if (error) {
    return { success: false, message: `Erreur: ${error.message}` };
  }

  const statusLabels: Record<string, string> = {
    in_progress: 'En cours',
    delivered: 'Livrée',
    to_invoice: 'À facturer',
    invoiced: 'Facturée',
    paid: 'Payée',
    closed: 'Terminée',
    cancelled: 'Annulée',
  };

  let nextAction = '';
  if (status === 'delivered' || status === 'to_invoice') {
    nextAction = ' Prochaine étape: créer une facture.';
  }

  return {
    success: true,
    data,
    message: `Mission "${currentMission.title}" mise à jour: ${statusLabels[currentMission.status]} → ${statusLabels[status as string]}.${nextAction}`,
  };
}

// ============================================================================
// BRIEF HANDLERS
// ============================================================================

async function listBriefTemplates(
  supabase: Supabase,
  userId: string | null
): Promise<ToolResult> {
  const { data, error } = await supabase
    .from('brief_templates')
    .select('id, name, description, is_default')
    .eq('user_id', userId)
    .order('name');

  if (error) {
    return { success: false, message: `Erreur: ${error.message}` };
  }

  if (!data || data.length === 0) {
    return { success: true, data: [], message: 'Aucun template de brief trouvé. Créez-en un depuis les paramètres.' };
  }

  const summary = data.map(t =>
    `• ${t.name}${t.is_default ? ' (par défaut)' : ''}${t.description ? ` - ${t.description}` : ''}`
  ).join('\n');

  return {
    success: true,
    data,
    message: `${data.length} template(s) de brief:\n${summary}`,
  };
}

async function createBrief(
  supabase: Supabase,
  userId: string | null,
  args: Record<string, unknown>
): Promise<ToolResult> {
  const { deal_id, template_id, template_name, title } = args;

  if (!deal_id || !title) {
    return { success: false, message: 'ID du deal et titre du brief requis.' };
  }

  // Vérifier le deal
  const { data: deal, error: dealError } = await supabase
    .from('deals')
    .select('id, client_id, title, client:clients(nom)')
    .eq('id', deal_id)
    .eq('user_id', userId)
    .single();

  if (dealError || !deal) {
    return { success: false, message: 'Deal non trouvé.' };
  }

  // Trouver le template si spécifié
  let templateIdToUse = template_id as string | undefined;
  if (!templateIdToUse && template_name) {
    const { data: template } = await supabase
      .from('brief_templates')
      .select('id')
      .eq('user_id', userId)
      .ilike('name', `%${template_name}%`)
      .limit(1)
      .single();

    if (template) {
      templateIdToUse = template.id;
    }
  }

  // Créer le brief
  const { data, error } = await supabase
    .from('briefs')
    .insert({
      user_id: userId,
      deal_id: deal_id as string,
      client_id: deal.client_id,
      template_id: templateIdToUse || null,
      title: title as string,
      status: 'DRAFT',
    })
    .select()
    .single();

  if (error) {
    return { success: false, message: `Erreur: ${error.message}` };
  }

  // Si template, copier les questions
  if (templateIdToUse) {
    const { data: templateQuestions } = await supabase
      .from('brief_template_questions')
      .select('*')
      .eq('template_id', templateIdToUse)
      .order('position');

    if (templateQuestions && templateQuestions.length > 0) {
      const questionsToInsert = templateQuestions.map(q => ({
        brief_id: data.id,
        type: q.type,
        label: q.label,
        position: q.position,
        is_required: q.is_required,
        config: q.config,
      }));

      await supabase.from('brief_questions').insert(questionsToInsert);
    }
  }

  return {
    success: true,
    data,
    message: `Brief "${data.title}" créé pour le deal "${deal.title}" (client: ${(deal.client as { nom?: string } | null)?.nom || 'N/A'}). Statut: Brouillon.\n(ID: ${data.id})`,
  };
}

async function listBriefs(
  supabase: Supabase,
  userId: string | null,
  args: Record<string, unknown>
): Promise<ToolResult> {
  const { deal_id, client_id, client_name, status } = args;

  let query = supabase
    .from('briefs')
    .select(`
      id, title, status, created_at, sent_at, responded_at,
      client:clients(id, nom),
      deal:deals(id, title)
    `)
    .eq('user_id', userId)
    .is('deleted_at', null)
    .order('created_at', { ascending: false });

  if (status) {
    query = query.eq('status', status);
  }

  if (deal_id) {
    query = query.eq('deal_id', deal_id);
  }

  if (client_id) {
    query = query.eq('client_id', client_id);
  }

  const { data, error } = await query.limit(20);

  if (error) {
    return { success: false, message: `Erreur: ${error.message}` };
  }

  let briefs = data || [];
  if (client_name && !client_id) {
    const searchTerm = (client_name as string).toLowerCase();
    briefs = briefs.filter(b => {
      const clientNom = (b.client as { nom?: string } | null)?.nom;
      return clientNom?.toLowerCase().includes(searchTerm);
    });
  }

  if (briefs.length === 0) {
    return { success: true, data: [], message: 'Aucun brief trouvé.' };
  }

  const statusLabels: Record<string, string> = {
    DRAFT: '📝 Brouillon',
    SENT: '📤 Envoyé',
    RESPONDED: '✅ Répondu',
  };

  const summary = briefs.map(b => {
    const clientNom = (b.client as { nom?: string } | null)?.nom || 'N/A';
    const deal = b.deal as { id?: string; title?: string } | null;
    return `• ${b.title}${idTag(b.id)} (${clientNom}) ${statusLabels[b.status] || b.status}${deal?.id ? ` – deal « ${deal.title} »${idTag(deal.id)}` : ''}`;
  }).join('\n');

  return {
    success: true,
    data: briefs,
    message: `${briefs.length} brief(s) trouvé(s):\n${summary}`,
  };
}

async function sendBrief(
  supabase: Supabase,
  userId: string | null,
  args: Record<string, unknown>
): Promise<ToolResult> {
  const { brief_id } = args;

  if (!brief_id) {
    return { success: false, message: 'ID du brief requis.' };
  }

  // Récupérer le brief
  const { data: brief, error: briefError } = await supabase
    .from('briefs')
    .select('*, client:clients(nom, email)')
    .eq('id', brief_id)
    .eq('user_id', userId)
    .single();

  if (briefError || !brief) {
    return { success: false, message: 'Brief non trouvé.' };
  }

  if (brief.status !== 'DRAFT') {
    return { success: false, message: 'Ce brief a déjà été envoyé.' };
  }

  // Générer un token public si nécessaire
  const publicToken = brief.public_token || crypto.randomUUID().replace(/-/g, '').substring(0, 32);

  // Mettre à jour le brief
  const { data, error } = await supabase
    .from('briefs')
    .update({
      status: 'SENT',
      sent_at: new Date().toISOString(),
      public_token: publicToken,
    })
    .eq('id', brief_id)
    .select()
    .single();

  if (error) {
    return { success: false, message: `Erreur: ${error.message}` };
  }

  const publicUrl = `/b/${publicToken}`;

  return {
    success: true,
    data: { ...data, public_url: publicUrl },
    message: `Brief "${brief.title}" prêt à être partagé avec ${brief.client?.nom} (statut : envoyé).\nLien public: ${publicUrl}\nAucun e-mail n'est parti : propose d'envoyer ce lien avec send_custom_email.`,
  };
}

async function updateBriefStatus(
  supabase: Supabase,
  userId: string | null,
  args: Record<string, unknown>
): Promise<ToolResult> {
  const { brief_id, status } = args;

  if (!brief_id) {
    return { success: false, message: 'ID du brief requis.' };
  }

  if (!status) {
    return { success: false, message: 'Le nouveau statut est requis.' };
  }

  const validStatuses = ['DRAFT', 'SENT', 'RESPONDED'];
  if (!validStatuses.includes(status as string)) {
    return { success: false, message: `Statut invalide. Valeurs possibles: ${validStatuses.join(', ')}` };
  }

  // Get current brief
  const { data: currentBrief } = await supabase
    .from('briefs')
    .select('*, client:clients(nom)')
    .eq('id', brief_id)
    .eq('user_id', userId)
    .single();

  if (!currentBrief) {
    return { success: false, message: 'Brief non trouvé.' };
  }

  // Update status
  const updateData: Record<string, unknown> = { status: status as string };

  // Set sent_at if marking as sent
  if (status === 'SENT' && !currentBrief.sent_at) {
    updateData.sent_at = new Date().toISOString();
  }

  // Set responded_at if marking as responded
  if (status === 'RESPONDED') {
    updateData.responded_at = new Date().toISOString();
  }

  const { data, error } = await supabase
    .from('briefs')
    .update(updateData)
    .eq('id', brief_id)
    .select()
    .single();

  if (error) {
    return { success: false, message: `Erreur: ${error.message}` };
  }

  const statusLabels: Record<string, string> = {
    DRAFT: 'Brouillon',
    SENT: 'Envoyé',
    RESPONDED: 'Répondu',
  };

  const clientNom = (currentBrief.client as { nom: string })?.nom || 'N/A';
  const statusLabel = statusLabels[status as string] || status;

  return {
    success: true,
    data,
    message: `Brief "${currentBrief.title}" pour ${clientNom} marqué comme "${statusLabel}".`,
  };
}

// ============================================================================
// REVIEW HANDLERS
// ============================================================================

async function createReviewRequest(
  supabase: Supabase,
  userId: string | null,
  args: Record<string, unknown>
): Promise<ToolResult> {
  const { title, context_text } = args;
  const contactIds = Array.isArray(args.contact_ids) ? (args.contact_ids as string[]) : [];

  if (!title) {
    return { success: false, message: "Titre de la demande d'avis requis." };
  }

  // Rule: one request per issued invoice; the mission's latest one when only the mission is given
  let invoiceId = args.invoice_id as string | undefined;
  if (!invoiceId && args.mission_id) {
    const { data: links } = await supabase
      .from('mission_invoices')
      .select('invoice:invoices(id, status, date_emission, deleted_at)')
      .eq('mission_id', args.mission_id as string);
    type L = { invoice: { id: string; status: string; date_emission: string; deleted_at: string | null } | null };
    const issued = ((links || []) as unknown as L[])
      .map(l => l.invoice)
      .filter((i): i is NonNullable<L['invoice']> => !!i && !i.deleted_at && (i.status === 'envoyee' || i.status === 'payee'))
      .sort((a, b) => b.date_emission.localeCompare(a.date_emission));
    invoiceId = issued[0]?.id;
  }
  if (!invoiceId) {
    return { success: false, message: "Précisez la facture (invoice_id) ou une mission ayant une facture envoyée : une demande d'avis part d'une facture envoyée." };
  }

  const { data: invoice } = await supabase
    .from('invoices')
    .select('id, numero, status, client_id, mission_id, mission_invoices(mission_id)')
    .eq('id', invoiceId)
    .eq('user_id', userId)
    .is('deleted_at', null)
    .maybeSingle();
  if (!invoice) return { success: false, message: 'Facture non trouvée.' };
  if (invoice.status !== 'envoyee' && invoice.status !== 'payee') {
    return { success: false, message: `La facture ${invoice.numero} n'est pas envoyée : la demande d'avis se fait une fois la facture envoyée.` };
  }
  const missionId =
    (invoice.mission_id as string | null) ||
    ((invoice.mission_invoices as Array<{ mission_id: string }> | null)?.[0]?.mission_id ?? null);

  // One per invoice
  const { data: sameInvoice } = await supabase.from('review_requests').select('id').eq('invoice_id', invoice.id).maybeSingle();
  if (sameInvoice) {
    return { success: false, message: `Une demande d'avis existe déjà pour la facture ${invoice.numero}${idTag(sameInvoice.id)}.` };
  }
  // A second invoice of the same mission needs the user's explicit go-ahead
  if (missionId && args.confirm_same_mission !== true) {
    const { data: sameMission } = await supabase.from('review_requests').select('id, title').eq('mission_id', missionId).limit(1);
    if (sameMission?.length) {
      return {
        success: false,
        message:
          `Une demande d'avis existe déjà pour cette mission (« ${sameMission[0].title} »${idTag(sameMission[0].id)}). ` +
          "Demande à l'utilisateur s'il en veut une autre pour cette facture ; si oui, relance avec confirm_same_mission: true.",
      };
    }
  }

  // Recipients: proposed (main contact first), always chosen by the user
  const { data: clientContacts } = await supabase
    .from('client_contacts')
    .select('is_primary, contact:contacts(id, nom, prenom, email)')
    .eq('client_id', invoice.client_id);
  type CC = { is_primary: boolean; contact: { id: string; nom: string; prenom: string | null; email: string | null } | null };
  const available = ((clientContacts || []) as unknown as CC[])
    .filter(c => c.contact?.email)
    .sort((a, b) => Number(b.is_primary) - Number(a.is_primary));
  if (contactIds.length === 0) {
    if (available.length === 0) {
      return { success: false, message: "Aucun contact avec e-mail pour ce client : ajoutez-en un avant de demander un avis." };
    }
    const list = available
      .map(c => `• ${[c.contact!.prenom, c.contact!.nom].filter(Boolean).join(' ')} <${c.contact!.email}>${c.is_primary ? ' (principal)' : ''}${idTag(c.contact!.id)}`)
      .join('\n');
    return {
      success: false,
      message: `À qui envoyer la demande d'avis ? Je propose le contact principal ; plusieurs destinataires sont possibles.\n${list}\nRelance avec contact_ids.`,
    };
  }
  const recipients = available.filter(c => contactIds.includes(c.contact!.id));
  if (recipients.length !== contactIds.length) {
    return { success: false, message: "Certains contacts choisis n'appartiennent pas à ce client ou n'ont pas d'e-mail." };
  }

  const publicToken = crypto.randomUUID().replace(/-/g, '').substring(0, 32);
  const { data, error } = await supabase
    .from('review_requests')
    .insert({
      user_id: userId,
      invoice_id: invoice.id,
      mission_id: missionId,
      client_id: invoice.client_id,
      title: title as string,
      context_text: (context_text as string) || null,
      status: 'pending',
      public_token: publicToken,
    })
    .select('*, client:clients(nom)')
    .single();

  if (error) {
    if (error.code === '23505') return { success: false, message: "Une demande d'avis existe déjà pour cette facture." };
    return { success: false, message: `Erreur: ${error.message}` };
  }

  await supabase.from('review_request_recipients').insert(
    recipients.map(r => ({ review_request_id: data.id, contact_id: r.contact!.id, email: r.contact!.email }))
  );

  const publicUrl = `${appUrl()}/r/${publicToken}`;
  const emails = recipients.map(r => r.contact!.email).join(', ');
  return {
    success: true,
    data: { ...data, public_url: publicUrl, recipients: emails },
    message:
      `Demande d'avis "${data.title}"${idTag(data.id)} créée pour ${data.client?.nom} (facture ${invoice.numero}).\n` +
      `Lien : ${publicUrl}\nDestinataires : ${emails}\n` +
      "Aucun e-mail n'est encore parti : propose d'envoyer ce lien avec send_custom_email.",
  };
}

async function listReviews(
  supabase: Supabase,
  userId: string | null,
  args: Record<string, unknown>
): Promise<ToolResult> {
  const { client_id, is_published } = args;

  let query = supabase
    .from('reviews')
    .select(`
      id, reviewer_name, reviewer_company, rating_overall, comment,
      is_published, created_at,
      client:clients(id, nom)
    `)
    .eq('user_id', userId)
    .order('created_at', { ascending: false });

  if (client_id) {
    query = query.eq('client_id', client_id);
  }

  if (typeof is_published === 'boolean') {
    query = query.eq('is_published', is_published);
  }

  const { data, error } = await query.limit(20);

  if (error) {
    return { success: false, message: `Erreur: ${error.message}` };
  }

  if (!data || data.length === 0) {
    return { success: true, data: [], message: 'Aucun avis trouvé.' };
  }

  const summary = data.map(r => {
    const stars = r.rating_overall ? '⭐'.repeat(r.rating_overall) : '';
    const published = r.is_published ? '✅' : '📝';
    const excerpt = r.comment ? r.comment.substring(0, 50) + (r.comment.length > 50 ? '...' : '') : '';
    const clientNom = (r.client as { nom?: string } | null)?.nom || 'N/A';
    return `${published} ${r.reviewer_name || 'Anonyme'} (${clientNom}) ${stars}\n   "${excerpt}"`;
  }).join('\n');

  return {
    success: true,
    data,
    message: `${data.length} avis trouvé(s):\n${summary}`,
  };
}

async function listReviewRequests(
  supabase: Supabase,
  userId: string | null,
  args: Record<string, unknown>
): Promise<ToolResult> {
  const { status, client_id } = args;

  let query = supabase
    .from('review_requests')
    .select(`
      id, title, status, sent_at, last_reminded_at, invoice_id, mission_id,
      client:clients(id, nom)
    `)
    .eq('user_id', userId)
    .order('sent_at', { ascending: false });

  if (status) {
    query = query.eq('status', status);
  }

  if (client_id) {
    query = query.eq('client_id', client_id);
  }

  const { data, error } = await query.limit(20);

  if (error) {
    return { success: false, message: `Erreur: ${error.message}` };
  }

  if (!data || data.length === 0) {
    return { success: true, data: [], message: 'Aucune demande d\'avis trouvée.' };
  }

  const statusLabels: Record<string, string> = {
    sent: '📤 Envoyée',
    pending: '⏳ En attente',
    responded: '✅ Répondue',
  };

  const summary = data.map(r => {
    const clientNom = (r.client as { nom?: string } | null)?.nom || 'N/A';
    return `• ${r.title}${idTag(r.id)} (${clientNom}) ${statusLabels[r.status] || r.status}${r.invoice_id ? ` – facture${idTag(r.invoice_id)}` : ''}${r.mission_id ? ` – mission${idTag(r.mission_id)}` : ''}`;
  }).join('\n');

  return {
    success: true,
    data,
    message: `${data.length} demande(s) d'avis:\n${summary}`,
  };
}

// ============================================================================
// PAYMENT HANDLERS
// ============================================================================

const PAYMENT_METHOD_LABELS: Record<string, string> = {
  virement: 'Virement',
  cheque: 'Chèque',
  especes: 'Espèces',
  cb: 'CB',
  prelevement: 'Prélèvement',
  autre: 'Autre',
};

const PAYMENT_TYPE_LABELS: Record<string, string> = {
  payment: 'Paiement',
  advance: 'Avance',
  refund: 'Remboursement',
};

async function createPayment(
  supabase: Supabase,
  userId: string | null,
  args: Record<string, unknown>
): Promise<ToolResult> {
  const {
    client_id,
    client_name,
    invoice_id,
    invoice_numero,
    mission_id,
    amount,
    payment_date,
    payment_method,
    payment_type,
    reference,
    notes,
  } = args;

  if (!amount || amount === 0) {
    return { success: false, message: 'Le montant est requis et doit être différent de 0' };
  }

  // Résoudre client_id depuis le nom si nécessaire
  let resolvedClientId = client_id as string | undefined;
  if (!resolvedClientId && client_name) {
    const { data: clients } = await supabase
      .from('clients')
      .select('id, nom')
      .eq('user_id', userId)
      .ilike('nom', `%${client_name}%`)
      .limit(1);

    if (clients && clients.length > 0) {
      resolvedClientId = clients[0].id;
    } else {
      return { success: false, message: `Client "${client_name}" non trouvé` };
    }
  }

  // Résoudre la facture (ID ou numéro exact)
  let resolvedInvoiceId: string | undefined;
  let resolvedMissionId = (mission_id as string) || null;
  let invoiceCurrency: string | null = null;
  if (invoice_id || invoice_numero) {
    const found = await findInvoiceRef(supabase, userId, { id: invoice_id, numero: invoice_numero });
    if ('error' in found) return { success: false, message: found.error };
    const inv = found.invoice;
    if (inv.status === 'brouillon' || inv.status === 'annulee') {
      return { success: false, message: `La facture ${inv.numero} est au statut « ${inv.status} » : un paiement ne peut être rattaché qu'à une facture envoyée.` };
    }
    resolvedInvoiceId = inv.id;
    invoiceCurrency = inv.devise || null;
    if (!resolvedClientId) resolvedClientId = inv.client_id;
    if (!resolvedMissionId) {
      const { data: links } = await supabase.from('mission_invoices').select('mission_id').eq('invoice_id', inv.id).limit(1);
      resolvedMissionId = inv.mission_id || links?.[0]?.mission_id || null;
    }
    // No overpayment on an invoice: the extra must be recorded as an advance
    const type = (payment_type as string) || 'payment';
    if (type === 'payment' || type === 'advance') {
      const collected = (await loadCollectedByInvoice(supabase, [inv.id])).get(inv.id) || 0;
      const remaining = remainingOnInvoice(inv as { status: string; total_ttc: number; amount_due?: number }, collected);
      if (Math.abs(Number(amount)) > remaining + 0.009) {
        return {
          success: false,
          message: `Le montant dépasse le reste dû sur ${inv.numero} (${money(remaining, inv.devise)}). Enregistrez le surplus comme avance sur le client.`,
        };
      }
    }
  }

  // Validation: au moins client_id ou invoice_id doit être fourni
  if (!resolvedClientId && !resolvedInvoiceId) {
    return { success: false, message: 'Un client ou une facture est requis' };
  }

  // Une avance est toujours rattachée à une mission : demander laquelle, sans deviner
  const resolvedType = (payment_type as string) || (resolvedInvoiceId ? 'payment' : 'advance');
  if (resolvedType === 'advance' && !resolvedInvoiceId && !resolvedMissionId) {
    const { data: clientMissions } = await supabase
      .from('missions')
      .select('id, title, status')
      .eq('user_id', userId)
      .eq('client_id', resolvedClientId as string)
      .is('deleted_at', null)
      .not('status', 'in', '(closed,cancelled)')
      .order('created_at', { ascending: false })
      .limit(10);
    const list = (clientMissions ?? []).map((m) => `- ${m.title} (id ${m.id})`).join('\n');
    return {
      success: false,
      message: list
        ? `Une avance doit être rattachée à une mission. À quelle mission la rattacher ?\n${list}`
        : 'Une avance doit être rattachée à une mission, et ce client n’a aucune mission ouverte. Créez d’abord la mission.',
    };
  }

  const { data, error } = await supabase
    .from('payments')
    .insert({
      user_id: userId,
      client_id: resolvedClientId || null,
      invoice_id: resolvedInvoiceId || null,
      mission_id: resolvedMissionId,
      amount: amount as number,
      payment_date: (payment_date as string) || new Date().toISOString().split('T')[0],
      payment_method: (payment_method as string) || 'virement',
      payment_type: resolvedType,
      reference: (reference as string) || null,
      notes: (notes as string) || null,
    })
    .select('*')
    .single();

  if (error) {
    return { success: false, message: `Erreur: ${error.message}` };
  }

  const typeLabel = PAYMENT_TYPE_LABELS[data.payment_type] || data.payment_type;
  const methodLabel = PAYMENT_METHOD_LABELS[data.payment_method] || data.payment_method;
  const settled = resolvedInvoiceId ? await settleInvoiceIfPaid(supabase, resolvedInvoiceId) : null;
  const after = settled
    ? settled.status === 'payee'
      ? ' La facture est maintenant soldée (payée).'
      : ` Reste dû sur la facture : ${money(settled.remaining, invoiceCurrency)}.`
    : '';

  return {
    success: true,
    data,
    message: `${typeLabel} de ${money(Math.abs(data.amount), invoiceCurrency)} enregistré (${methodLabel})${idTag(data.id)}.${after}`,
  };
}

async function listPaymentsHandler(
  supabase: Supabase,
  userId: string | null,
  args: Record<string, unknown>
): Promise<ToolResult> {
  const { client_id, client_name, invoice_id, mission_id, payment_type } = args;

  let query = supabase
    .from('payments')
    .select(`
      *,
      client:clients!payments_client_id_fkey(id, nom),
      invoice:invoices(id, numero)
    `)
    .eq('user_id', userId)
    .order('payment_date', { ascending: false })
    .limit(50);

  // Résoudre client_id depuis le nom si nécessaire
  let resolvedClientId = client_id as string | undefined;
  if (!resolvedClientId && client_name) {
    const { data: clients } = await supabase
      .from('clients')
      .select('id')
      .eq('user_id', userId)
      .ilike('nom', `%${client_name}%`)
      .limit(1);

    if (clients && clients.length > 0) {
      resolvedClientId = clients[0].id;
    }
  }

  if (resolvedClientId) {
    query = query.eq('client_id', resolvedClientId);
  }
  if (invoice_id) {
    query = query.eq('invoice_id', invoice_id);
  }
  if (mission_id) {
    query = query.eq('mission_id', mission_id);
  }
  if (payment_type) {
    query = query.eq('payment_type', payment_type);
  }

  const { data, error } = await query;

  if (error) {
    return { success: false, message: `Erreur: ${error.message}` };
  }

  if (!data || data.length === 0) {
    return { success: true, data: [], message: 'Aucun paiement trouvé' };
  }

  const summary = data.map(p => {
    const clientNom = (p.client as { nom?: string } | null)?.nom || 'N/A';
    const invoiceNum = (p.invoice as { numero?: string } | null)?.numero;
    const typeLabel = PAYMENT_TYPE_LABELS[p.payment_type] || p.payment_type;
    const methodLabel = PAYMENT_METHOD_LABELS[p.payment_method] || p.payment_method;
    const sign = p.amount >= 0 ? '+' : '';
    const invoiceInfo = invoiceNum ? ` → ${invoiceNum}${idTag(p.invoice_id)}` : ' (non rattaché à une facture)';
    return `• ${p.payment_date}: ${sign}${money(p.amount)} (${typeLabel}, ${methodLabel}) - ${clientNom}${invoiceInfo}${idTag(p.id)}`;
  }).join('\n');

  return {
    success: true,
    data,
    message: `${data.length} paiement(s):\n${summary}`,
  };
}

async function updatePaymentHandler(
  supabase: Supabase,
  userId: string | null,
  args: Record<string, unknown>
): Promise<ToolResult> {
  const { payment_id, amount, payment_date, payment_method, reference, notes } = args;

  if (!payment_id) {
    return { success: false, message: 'ID du paiement requis' };
  }

  const updates: Record<string, unknown> = {};
  if (amount !== undefined) updates.amount = amount;
  if (payment_date) updates.payment_date = payment_date;
  if (payment_method) updates.payment_method = payment_method;
  if (reference !== undefined) updates.reference = reference;
  if (notes !== undefined) updates.notes = notes;

  if (Object.keys(updates).length === 0) {
    return { success: false, message: 'Aucune modification fournie' };
  }

  const { data, error } = await supabase
    .from('payments')
    .update(updates)
    .eq('id', payment_id)
    .eq('user_id', userId)
    .select('*')
    .single();

  if (error) {
    return { success: false, message: `Erreur: ${error.message}` };
  }

  return {
    success: true,
    data,
    message: `Paiement modifié: ${money(data.amount)} le ${data.payment_date}`,
  };
}

async function deletePaymentHandler(
  supabase: Supabase,
  userId: string | null,
  args: Record<string, unknown>
): Promise<ToolResult> {
  const { payment_id } = args;

  if (!payment_id) {
    return { success: false, message: 'ID du paiement requis' };
  }

  // Get payment details first for the message
  const { data: payment } = await supabase
    .from('payments')
    .select('amount, payment_date, payment_type')
    .eq('id', payment_id)
    .eq('user_id', userId)
    .single();

  if (!payment) {
    return { success: false, message: 'Paiement non trouvé' };
  }

  const { error } = await supabase
    .from('payments')
    .delete()
    .eq('id', payment_id)
    .eq('user_id', userId);

  if (error) {
    return { success: false, message: `Erreur: ${error.message}` };
  }

  const typeLabel = PAYMENT_TYPE_LABELS[payment.payment_type] || payment.payment_type;

  return {
    success: true,
    message: `${typeLabel} de ${money(Math.abs(payment.amount))} du ${payment.payment_date} supprimé`,
  };
}

async function getClientPaymentBalanceHandler(
  supabase: Supabase,
  userId: string | null,
  args: Record<string, unknown>
): Promise<ToolResult> {
  const { client_id, client_name } = args;

  // Résoudre client_id depuis le nom si nécessaire
  let resolvedClientId = client_id as string | undefined;
  let clientNom = '';

  if (!resolvedClientId && client_name) {
    const { data: clients } = await supabase
      .from('clients')
      .select('id, nom')
      .eq('user_id', userId)
      .ilike('nom', `%${client_name}%`)
      .limit(1);

    if (clients && clients.length > 0) {
      resolvedClientId = clients[0].id;
      clientNom = clients[0].nom;
    } else {
      return { success: false, message: `Client "${client_name}" non trouvé` };
    }
  }

  if (!resolvedClientId) {
    return { success: false, message: 'Client requis (client_id ou client_name)' };
  }

  // Get balance from the view
  const { data, error } = await supabase
    .from('client_payment_balance')
    .select('*')
    .eq('client_id', resolvedClientId)
    .eq('user_id', userId)
    .single();

  if (error) {
    return { success: false, message: `Erreur: ${error.message}` };
  }

  if (!data) {
    return { success: true, data: null, message: 'Aucune donnée de solde trouvée pour ce client' };
  }

  const balanceStatus = data.balance > 0 ? '⚠️ Doit' : data.balance < 0 ? '💰 Crédit' : '✅ Soldé';

  return {
    success: true,
    data,
    message: `Solde ${clientNom || data.nom}:\n` +
      `• Facturé: ${money(Number(data.total_invoiced))}\n` +
      `• Payé sur factures: ${money(Number(data.total_paid_invoices))}\n` +
      `• Avances: ${money(Number(data.total_advances))}\n` +
      `• Remboursements: ${money(Number(data.total_refunds))}\n` +
      `• ${balanceStatus}: ${money(Math.abs(Number(data.balance)))}`,
  };
}

async function getMissionPaymentsHandler(
  supabase: Supabase,
  userId: string | null,
  args: Record<string, unknown>
): Promise<ToolResult> {
  const { mission_id } = args;

  if (!mission_id) {
    return { success: false, message: 'ID de la mission requis' };
  }

  const { data: mission } = await supabase
    .from('missions')
    .select('id, title, final_amount, estimated_amount')
    .eq('id', mission_id)
    .eq('user_id', userId)
    .maybeSingle();
  if (!mission) {
    return { success: false, message: 'Mission non trouvée' };
  }

  // Same figures as the mission page and the assistant context
  const f = (await loadMissionFinancials(supabase, [mission])).get(mission.id);
  return {
    success: true,
    data: { mission_id: mission.id, title: mission.title, ...f },
    message: `Mission "${mission.title}"${idTag(mission.id)} : ${f ? describeMissionFinancials(f, n => money(n)) : 'aucun chiffre'}`,
  };
}

async function getInvoicePaymentsHandler(
  supabase: Supabase,
  userId: string | null,
  args: Record<string, unknown>
): Promise<ToolResult> {
  const { invoice_id, invoice_numero } = args;

  // Résoudre invoice_id depuis le numéro si nécessaire
  let resolvedInvoiceId = invoice_id as string | undefined;

  if (!resolvedInvoiceId && invoice_numero) {
    const { data: invoices } = await supabase
      .from('invoices')
      .select('id')
      .eq('user_id', userId)
      .eq('numero', invoice_numero)
      .limit(1);

    if (invoices && invoices.length > 0) {
      resolvedInvoiceId = invoices[0].id;
    } else {
      return { success: false, message: `Facture "${invoice_numero}" non trouvée` };
    }
  }

  if (!resolvedInvoiceId) {
    return { success: false, message: 'Facture requise (invoice_id ou invoice_numero)' };
  }

  // Get invoice summary from the view
  const { data, error } = await supabase
    .from('invoice_payment_summary')
    .select('*')
    .eq('id', resolvedInvoiceId)
    .eq('user_id', userId)
    .single();

  if (error) {
    return { success: false, message: `Erreur: ${error.message}` };
  }

  if (!data) {
    return { success: true, data: null, message: 'Facture non trouvée' };
  }

  const statusLabels: Record<string, string> = {
    non_paye: '❌ Non payée',
    partiel: '⏳ Partiellement payée',
    paye: '✅ Payée',
  };
  const statusLabel = statusLabels[data.payment_status] || data.payment_status;

  // Get payment list
  const { data: payments } = await supabase
    .from('payments')
    .select('*')
    .eq('invoice_id', resolvedInvoiceId)
    .order('payment_date', { ascending: false });

  const paymentsList = payments && payments.length > 0
    ? '\n\nPaiements:\n' + payments.map(p => {
        const methodLabel = PAYMENT_METHOD_LABELS[p.payment_method] || p.payment_method;
        return `• ${p.payment_date}: ${money(p.amount)} (${methodLabel})`;
      }).join('\n')
    : '';

  return {
    success: true,
    data: { ...data, payments },
    message: `Facture ${data.numero} - ${statusLabel}\n` +
      `• Total TTC: ${money(Number(data.total_ttc))}\n` +
      `• Payé: ${money(Number(data.total_paid))}\n` +
      `• Reste: ${money(Number(data.remaining))}${paymentsList}`,
  };
}

// ============================================================================
// TASK TEMPLATE HANDLERS
// ============================================================================

async function findTaskTemplateByName(
  supabase: Supabase,
  userId: string,
  name: string
): Promise<TaskTemplateWithCounts | null> {
  const templates = await listTaskTemplates(supabase, userId);
  return templates.find(t => t.name.toLowerCase().includes(name.toLowerCase())) || null;
}

async function findEntityByName(
  supabase: Supabase,
  userId: string | null,
  entityType: string,
  name: string
): Promise<{ id: string; title: string } | null> {
  // Helper to search in a specific table
  async function searchInTable(
    table: string,
    titleField: string
  ): Promise<{ id: string; title: string } | null> {
    let query = supabase
      .from(table)
      .select('*')
      .ilike(titleField, `%${name}%`)
      .limit(1);

    if (userId) {
      query = query.eq('user_id', userId);
    }

    const { data } = await query.single();
    if (!data) return null;

    const record = data as Record<string, unknown>;
    return {
      id: record.id as string,
      title: record[titleField] as string,
    };
  }

  switch (entityType) {
    case 'deal':
      return searchInTable('deals', 'title');
    case 'mission':
      return searchInTable('missions', 'title');
    case 'client':
      return searchInTable('clients', 'nom');
    case 'contact':
      return searchInTable('contacts', 'nom');
    default:
      return null;
  }
}

async function createTaskTemplateHandler(
  supabase: Supabase,
  userId: string | null,
  args: Record<string, unknown>
): Promise<ToolResult> {
  if (!userId) {
    return { success: false, message: 'Vous devez être connecté.' };
  }

  const { name, description, target_entity_type, items } = args;

  if (!name) {
    return { success: false, message: 'Le nom du template est requis.' };
  }

  if (!items || !Array.isArray(items) || items.length === 0) {
    return { success: false, message: 'Au moins un item est requis dans le template.' };
  }

  const result = await createTaskTemplate(supabase, userId, {
    name: name as string,
    description: description as string | undefined,
    target_entity_type: target_entity_type as TemplateTargetEntityType | undefined,
    items: items as Array<{
      title: string;
      description?: string;
      day_offset?: number;
      owner_scope?: 'me' | 'client' | 'supplier';
    }>,
  });

  if (!result.success) {
    return { success: false, message: `Erreur: ${result.error}` };
  }

  const template = result.data!;
  const entityTypeLabel = template.target_entity_type
    ? ` (pour ${template.target_entity_type}s)`
    : '';

  return {
    success: true,
    data: template,
    message: `Template "${template.name}" créé avec ${template.items.length} tâche(s)${entityTypeLabel}.\n(ID: ${template.id})`,
  };
}

async function listTaskTemplatesHandler(
  supabase: Supabase,
  userId: string | null,
  args: Record<string, unknown>
): Promise<ToolResult> {
  if (!userId) {
    return { success: false, message: 'Vous devez être connecté.' };
  }

  const { target_entity_type } = args;

  const templates = await listTaskTemplates(supabase, userId, {
    target_entity_type: target_entity_type as TemplateTargetEntityType | undefined,
    is_active: true,
  });

  if (templates.length === 0) {
    return {
      success: true,
      data: [],
      message: 'Aucun template de tâches trouvé.',
    };
  }

  const templateList = templates.map(t => {
    const entityLabel = t.target_entity_type ? ` [${t.target_entity_type}]` : ' [tous]';
    const daysInfo = t.max_day_offset > 0 ? ` • Délai max: ${t.max_day_offset}j` : '';
    return `- ${t.name}${entityLabel}: ${t.item_count} tâche(s)${daysInfo}`;
  }).join('\n');

  return {
    success: true,
    data: templates,
    message: `${templates.length} template(s) trouvé(s):\n${templateList}`,
  };
}

async function listTaskTemplateCategoriesHandler(
  supabase: Supabase,
  userId: string | null
): Promise<ToolResult> {
  if (!userId) {
    return { success: false, message: 'Vous devez être connecté.' };
  }

  const categories = await listTaskTemplateCategories(supabase, userId);

  if (categories.length === 0) {
    return {
      success: true,
      data: [],
      message: 'Aucune catégorie de templates trouvée. Créez des templates avec des catégories pour les organiser.',
    };
  }

  const categoryList = categories
    .map(c => `- ${c.category} (${c.item_count} tâche${c.item_count !== 1 ? 's' : ''})`)
    .join('\n');

  return {
    success: true,
    data: categories,
    message: `${categories.length} catégorie(s) de templates:\n${categoryList}`,
  };
}

async function getTaskTemplateHandler(
  supabase: Supabase,
  userId: string | null,
  args: Record<string, unknown>
): Promise<ToolResult> {
  if (!userId) {
    return { success: false, message: 'Vous devez être connecté.' };
  }

  let templateId = args.template_id as string | undefined;
  const templateName = args.template_name as string | undefined;

  // Find template by name if needed
  if (!templateId && templateName) {
    const found = await findTaskTemplateByName(supabase, userId, templateName);
    if (found) {
      templateId = found.id;
    } else {
      return { success: false, message: `Template "${templateName}" non trouvé.` };
    }
  }

  if (!templateId) {
    return { success: false, message: 'Template requis (template_id ou template_name).' };
  }

  const template = await getTaskTemplate(supabase, userId, templateId);

  if (!template) {
    return { success: false, message: 'Template non trouvé.' };
  }

  // Group items by category for display
  const itemsByCategory = template.items.reduce((acc, item) => {
    const cat = item.category || 'Général';
    if (!acc[cat]) acc[cat] = [];
    acc[cat].push(item);
    return acc;
  }, {} as Record<string, typeof template.items>);

  const itemsList = Object.entries(itemsByCategory).map(([category, items]) => {
    const itemsStr = items.map(item => {
      const daysInfo = item.day_offset > 0 ? ` (+${item.day_offset}j)` : '';
      const ownerInfo = item.owner_scope !== 'me' ? ` [${item.owner_scope}]` : '';
      const subgroupInfo = item.subgroup ? ` (${item.subgroup})` : '';
      return `    • ${item.title}${subgroupInfo}${daysInfo}${ownerInfo}`;
    }).join('\n');
    return `  ${category}:\n${itemsStr}`;
  }).join('\n');

  return {
    success: true,
    data: template,
    message: `Template: ${template.name}\n` +
      (template.description ? `Description: ${template.description}\n` : '') +
      `Cible: ${template.target_entity_type || 'tous'}\n` +
      `Tâches:\n${itemsList}`,
  };
}

async function updateTaskTemplateHandler(
  supabase: Supabase,
  userId: string | null,
  args: Record<string, unknown>
): Promise<ToolResult> {
  if (!userId) {
    return { success: false, message: 'Vous devez être connecté.' };
  }

  let templateId = args.template_id as string | undefined;
  const templateName = args.template_name as string | undefined;

  // Find template by name if needed
  if (!templateId && templateName) {
    const found = await findTaskTemplateByName(supabase, userId, templateName);
    if (found) {
      templateId = found.id;
    } else {
      return { success: false, message: `Template "${templateName}" non trouvé.` };
    }
  }

  if (!templateId) {
    return { success: false, message: 'Template requis.' };
  }

  const updates: Record<string, unknown> = {};
  if (args.name !== undefined) updates.name = args.name;
  if (args.description !== undefined) updates.description = args.description;
  if (args.target_entity_type !== undefined) updates.target_entity_type = args.target_entity_type;
  if (args.is_active !== undefined) updates.is_active = args.is_active;

  if (Object.keys(updates).length === 0) {
    return { success: false, message: 'Aucune modification spécifiée.' };
  }

  const result = await updateTaskTemplate(supabase, userId, templateId, updates);

  if (!result.success) {
    return { success: false, message: `Erreur: ${result.error}` };
  }

  return {
    success: true,
    data: result.data,
    message: `Template "${result.data!.name}" mis à jour.`,
  };
}

async function deleteTaskTemplateHandler(
  supabase: Supabase,
  userId: string | null,
  args: Record<string, unknown>
): Promise<ToolResult> {
  if (!userId) {
    return { success: false, message: 'Vous devez être connecté.' };
  }

  let templateId = args.template_id as string | undefined;
  const templateName = args.template_name as string | undefined;

  // Find template by name if needed
  if (!templateId && templateName) {
    const found = await findTaskTemplateByName(supabase, userId, templateName);
    if (found) {
      templateId = found.id;
    } else {
      return { success: false, message: `Template "${templateName}" non trouvé.` };
    }
  }

  if (!templateId) {
    return { success: false, message: 'Template requis.' };
  }

  // Get template name before deletion
  const template = await getTaskTemplate(supabase, userId, templateId);
  const name = template?.name || 'Template';

  const result = await deleteTaskTemplate(supabase, userId, templateId);

  if (!result.success) {
    return { success: false, message: `Erreur: ${result.error}` };
  }

  return {
    success: true,
    data: { deleted: templateId },
    message: `Template "${name}" supprimé.`,
  };
}

async function applyTaskTemplateHandler(
  supabase: Supabase,
  userId: string | null,
  args: Record<string, unknown>
): Promise<ToolResult> {
  if (!userId) {
    return { success: false, message: 'Vous devez être connecté.' };
  }

  let templateId = args.template_id as string | undefined;
  const templateName = args.template_name as string | undefined;
  const entityType = args.entity_type as string;
  let entityId = args.entity_id as string | undefined;
  const entityName = args.entity_name as string | undefined;
  const referenceDate = args.reference_date as string | undefined;

  if (!entityType) {
    return { success: false, message: 'Type d\'entité requis (deal, mission, client, contact).' };
  }

  // Find template by name if needed
  if (!templateId && templateName) {
    const found = await findTaskTemplateByName(supabase, userId, templateName);
    if (found) {
      templateId = found.id;
    } else {
      return { success: false, message: `Template "${templateName}" non trouvé.` };
    }
  }

  if (!templateId) {
    // List available templates
    const templates = await listTaskTemplates(supabase, userId, { is_active: true });
    if (templates.length === 0) {
      return { success: false, message: 'Aucun template disponible. Créez-en un d\'abord.' };
    }
    const templateList = templates.map(t => `- ${t.name} (${t.item_count} tâches)`).join('\n');
    return {
      success: false,
      message: `Template requis. Templates disponibles:\n${templateList}`,
    };
  }

  // Find entity by name if needed
  if (!entityId && entityName) {
    const found = await findEntityByName(supabase, userId, entityType, entityName);
    if (found) {
      entityId = found.id;
    } else {
      return { success: false, message: `${entityType} "${entityName}" non trouvé(e).` };
    }
  }

  if (!entityId) {
    return { success: false, message: `ID de ${entityType} requis.` };
  }

  const result = await applyTaskTemplate(supabase, userId, {
    template_id: templateId,
    entity_type: entityType as TaskEntityType,
    entity_id: entityId,
    reference_date: referenceDate,
  });

  if (!result.success) {
    return { success: false, message: `Erreur: ${result.error}` };
  }

  const tasks = result.data || [];
  const template = await getTaskTemplate(supabase, userId, templateId);

  return {
    success: true,
    data: { tasks, template_name: template?.name },
    message: `Template "${template?.name}" appliqué: ${tasks.length} tâche(s) créée(s) pour ${entityType} ${entityId.slice(0, 8)}...`,
  };
}

async function getEntityTasksHandler(
  supabase: Supabase,
  userId: string | null,
  args: Record<string, unknown>
): Promise<ToolResult> {
  if (!userId) {
    return { success: false, message: 'Vous devez être connecté.' };
  }

  const entityType = args.entity_type as string;
  let entityId = args.entity_id as string | undefined;
  const entityName = args.entity_name as string | undefined;

  if (!entityType) {
    return { success: false, message: 'Type d\'entité requis (deal, mission, client, contact, invoice).' };
  }

  // Find entity by name if needed
  if (!entityId && entityName) {
    const found = await findEntityByName(supabase, userId, entityType, entityName);
    if (found) {
      entityId = found.id;
    } else {
      return { success: false, message: `${entityType} "${entityName}" non trouvé(e).` };
    }
  }

  if (!entityId) {
    return { success: false, message: `ID de ${entityType} requis.` };
  }

  const result = await getEntityTasks(supabase, userId, entityType as TaskEntityType, entityId);

  const { tasks, progress } = result;

  if (tasks.length === 0) {
    return {
      success: true,
      data: { tasks: [], progress: null },
      message: `Aucune tâche pour ce ${entityType}.`,
    };
  }

  const tasksList = tasks.map(t => {
    const status = t.status === 'done' ? '✓' : '○';
    const dueDate = t.due_date ? ` (échéance: ${t.due_date})` : '';
    return `  ${status} ${t.title}${dueDate}`;
  }).join('\n');

  const progressInfo = progress
    ? `Progression: ${progress.completed_tasks}/${progress.total_tasks} (${progress.progress_percent}%)\n`
    : '';

  return {
    success: true,
    data: { tasks, progress },
    message: `Tâches du ${entityType}:\n${progressInfo}${tasksList}`,
  };
}

// ============================================================================
// UI Navigation Handler
// ============================================================================

function openTabHandler(args: Record<string, unknown>): ToolResult {
  const { entity_type, entity_id, title } = args;

  if (!entity_type || !entity_id || !title) {
    return { success: false, message: 'entity_type, entity_id et title sont requis' };
  }

  const pathMap: Record<string, string> = {
    client: '/clients',
    invoice: '/invoices',
    quote: '/quotes',
    deal: '/deals',
    mission: '/missions',
    proposal: '/proposals',
    brief: '/briefs',
    contact: '/contacts',
    supplier: '/suppliers',
    expense: '/expenses',
  };

  const basePath = pathMap[entity_type as string];
  if (!basePath) {
    return { success: false, message: `Type d'entité inconnu: ${entity_type}` };
  }

  return {
    success: true,
    data: {
      action: 'open_tab',
      tab: {
        type: entity_type,
        path: `${basePath}/${entity_id}`,
        title: title,
        entityId: entity_id,
      },
    },
    message: `Ouverture de ${title}`,
  };
}
