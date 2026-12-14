import { createClient } from '@/lib/supabase/server';
import { type ContextType } from '@/lib/chat/context';
import { DEFAULT_CURRENCY } from '@/lib/constants/locale';
import { getCurrencySymbol } from '@/lib/utils/currency';
import { loadMissionFinancials, type MissionFinancials } from '@/lib/missions/financials';
import { loadCollectedByInvoice, remainingOnInvoice } from '@/lib/invoices/collected';
import { daysOverdue, getOverdueDelayDays } from '@/lib/invoices/overdue';

// ============================================================================
// Types
// ============================================================================

interface ParsedContext {
  type: ContextType;
  id: string;
}

interface EntityData {
  [key: string]: unknown;
  client?: { id?: string; nom?: string } | null;
}

// ============================================================================
// Context Parsing
// ============================================================================

/**
 * Parse le contextId format "type:id" (ex: "invoice:abc-123")
 */
export function parseContextId(contextId: string | null): ParsedContext | null {
  if (!contextId || contextId === 'global' || contextId === 'dashboard:global') {
    return null;
  }

  const [type, ...idParts] = contextId.split(':');
  const id = idParts.join(':');

  if (!type || !id || id === 'global' || id === 'list') {
    return null;
  }

  const validTypes: ContextType[] = [
    'deal', 'mission', 'invoice', 'quote',
    'client', 'contact', 'proposal', 'brief', 'review'
  ];

  if (!validTypes.includes(type as ContextType)) {
    return null;
  }

  return { type: type as ContextType, id };
}

// ============================================================================
// Entity Data Fetching
// ============================================================================

const TABLE_MAP: Partial<Record<ContextType, string>> = {
  deal: 'deals',
  mission: 'missions',
  invoice: 'invoices',
  quote: 'quotes',
  client: 'clients',
  contact: 'contacts',
  proposal: 'proposals',
  brief: 'briefs',
  review: 'reviews',
};

/**
 * Récupère les données d'une entité depuis Supabase
 */
export async function fetchEntityData(
  supabase: Awaited<ReturnType<typeof createClient>>,
  type: ContextType,
  id: string
): Promise<EntityData | null> {
  const tableName = TABLE_MAP[type];
  if (!tableName) return null;

  try {
    // Première requête pour l'entité
    const { data: entityData, error: entityError } = await supabase
      .from(tableName)
      .select('*')
      .eq('id', id)
      .single();

    if (entityError || !entityData) {
      console.log('[EntityContext] Error fetching entity:', entityError?.message);
      return null;
    }

    // Si l'entité a un client_id, récupérer le client séparément
    const hasClient = ['deal', 'mission', 'invoice', 'quote', 'proposal', 'brief', 'review'].includes(type);
    const clientId = (entityData as Record<string, unknown>).client_id;

    if (hasClient && clientId && typeof clientId === 'string') {
      const { data: clientData } = await supabase
        .from('clients')
        .select('id, nom, email, type')
        .eq('id', clientId)
        .single();

      return {
        ...entityData,
        client: clientData || null,
      } as EntityData;
    }

    return entityData as EntityData;
  } catch (err) {
    console.error('[EntityContext] Fetch error:', err);
    return null;
  }
}

// ============================================================================
// Entity Summary Formatting
// ============================================================================

/** Status labels, keyed by the values actually stored in the database */
const STATUS_LABELS: Partial<Record<ContextType, Record<string, string>>> = {
  invoice: { brouillon: 'Brouillon', envoyee: 'Envoyée (en attente de paiement)', payee: 'Payée', annulee: 'Annulée' },
  quote: { brouillon: 'Brouillon', envoye: 'Envoyé', accepted: 'Accepté', refused: 'Refusé' },
  deal: { new: 'Nouveau', draft: 'En préparation', sent: 'Proposition envoyée', won: 'Gagné', lost: 'Perdu', archived: 'Archivé' },
  mission: {
    in_progress: 'En cours',
    delivered: 'Livrée',
    to_invoice: 'À facturer',
    invoiced: 'Facturée',
    paid: 'Payée',
    closed: 'Clôturée',
    cancelled: 'Annulée',
  },
  proposal: { DRAFT: 'Brouillon', SENT: 'Envoyée', ACCEPTED: 'Acceptée', REFUSED: 'Refusée' },
  brief: { DRAFT: 'Brouillon', SENT: 'Envoyé', RESPONDED: 'Répondu' },
};

function formatStatus(status: string | undefined | null, type: ContextType): string {
  if (!status) return 'Inconnu';
  return STATUS_LABELS[type]?.[status] || status;
}

function formatDate(dateStr: string | null | undefined): string {
  if (!dateStr) return 'Non définie';
  const date = new Date(dateStr);
  if (Number.isNaN(date.getTime())) return dateStr;
  return date.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
}

function formatAmount(amount: number | string | null | undefined, currency?: string | null): string {
  if (amount === null || amount === undefined || amount === '') return 'Non défini';
  return `${(Number(amount) || 0).toLocaleString('fr-FR', { maximumFractionDigits: 2 })} ${getCurrencySymbol(currency || DEFAULT_CURRENCY)}`;
}

const lines = (...parts: Array<string | false | null | undefined>) => parts.filter(Boolean).join('\n');

/** Figures computed from documents and payments, added by getEntityContextSummary */
export interface EntityExtras {
  financials?: MissionFinancials;
  remaining?: number;
  daysLate?: number;
}

/**
 * Formate les données d'une entité en résumé lisible pour le LLM.
 * L'ID est toujours donné : le modèle peut l'utiliser directement dans ses outils.
 */
export function formatEntitySummary(type: ContextType, data: EntityData, extras: EntityExtras = {}): string {
  const d = data as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  const client = data.client as { id?: string; nom?: string } | null | undefined;
  const clientLine = client?.nom ? `- Client : ${client.nom} (ID: ${client.id})` : '';
  const head = (what: string) => `CONTEXTE ACTUEL :\nTu es sur ${what} (ID: ${d.id}).`;

  switch (type) {
    case 'invoice':
      return lines(
        head(`la page de la facture ${d.numero || 'N/A'}`),
        clientLine,
        `- Montant : ${formatAmount(d.total_ttc, d.devise)} TTC (${formatAmount(d.total_ht, d.devise)} HT)`,
        Number(d.vat_withholding_rate) > 0 && `- Retenue de TVA à la source ${d.vat_withholding_rate} % : net à percevoir ${formatAmount(d.amount_due, d.devise)}`,
        `- Statut : ${formatStatus(d.status, 'invoice')}`,
        extras.remaining !== undefined && d.status === 'envoyee' && `- Reste dû : ${formatAmount(extras.remaining, d.devise)}`,
        `- Émise le : ${formatDate(d.date_emission)}`,
        d.date_echeance && `- Échéance : ${formatDate(d.date_echeance)}`,
        extras.daysLate ? `- EN RETARD de ${extras.daysLate} jour(s)` : '',
        d.mission_id && `- Mission liée (ID: ${d.mission_id})`
      );

    case 'quote':
      return lines(
        head(`la page du devis ${d.numero || 'N/A'}`),
        clientLine,
        `- Montant : ${formatAmount(d.total_ttc, d.devise)} TTC`,
        `- Statut : ${formatStatus(d.status, 'quote')}`,
        `- Émis le : ${formatDate(d.date_emission)}`,
        d.date_validite && `- Valide jusqu'au : ${formatDate(d.date_validite)}`,
        d.deal_id && `- Deal lié (ID: ${d.deal_id})`
      );

    case 'deal':
      return lines(
        head(`la page du deal « ${d.title || 'Sans titre'} »`),
        clientLine,
        `- Montant : ${formatAmount(d.final_amount || d.estimated_amount)} HT`,
        `- Statut : ${formatStatus(d.status, 'deal')}`,
        `- Créé le : ${formatDate(d.created_at)}`,
        d.mission_id ? `- Mission liée (ID: ${d.mission_id})` : '- Aucune mission liée'
      );

    case 'mission': {
      const f = extras.financials;
      return lines(
        head(`la page de la mission « ${d.title || 'Sans titre'} »`),
        clientLine,
        `- Statut : ${formatStatus(d.status, 'mission')}`,
        f && `- Prévu : ${formatAmount(f.plannedHt)} HT`,
        f && `- Facturé : ${formatAmount(f.invoicedHt)} HT${f.draftHt > 0 ? ` (+ ${formatAmount(f.draftHt)} HT en brouillon)` : ''}`,
        f && `- Reste à facturer : ${formatAmount(f.toInvoiceHt)} HT`,
        f && `- Encaissé : ${formatAmount(f.collected)} · reste à encaisser : ${formatAmount(f.toCollect)}`,
        d.delivered_at && `- Livrée le : ${formatDate(d.delivered_at)}`,
        d.deal_id && `- Deal lié (ID: ${d.deal_id})`
      );
    }

    case 'client':
      return lines(
        head(`la fiche du client « ${d.nom || 'Sans nom'} »`),
        `- Type : ${d.type === 'entreprise' ? 'Entreprise' : 'Particulier'}${d.is_supplier ? ', fournisseur' : ''}`,
        d.email && `- Email : ${d.email}`,
        d.telephone && `- Téléphone : ${d.telephone}`,
        Number(d.vat_withholding_rate) > 0 && `- Retenue de TVA à la source par défaut : ${d.vat_withholding_rate} %`
      );

    case 'contact':
      return lines(
        head(`la fiche du contact « ${[d.prenom, d.nom].filter(Boolean).join(' ') || 'Sans nom'} »`),
        d.email && `- Email : ${d.email}`,
        d.telephone && `- Téléphone : ${d.telephone}`
      );

    case 'proposal':
      return lines(
        head(`la page de la proposition « ${d.title || 'Sans titre'} »`),
        clientLine,
        `- Statut : ${formatStatus(d.status, 'proposal')}`,
        d.sent_at && `- Envoyée le : ${formatDate(d.sent_at)}`,
        d.deal_id && `- Deal lié (ID: ${d.deal_id})`
      );

    case 'brief':
      return lines(
        head(`la page du brief « ${d.title || 'Sans titre'} »`),
        clientLine,
        `- Statut : ${formatStatus(d.status, 'brief')}`,
        d.sent_at && `- Envoyé le : ${formatDate(d.sent_at)}`,
        d.responded_at && `- Répondu le : ${formatDate(d.responded_at)}`,
        d.deal_id && `- Deal lié (ID: ${d.deal_id})`
      );

    case 'review':
      return lines(
        head("la page de l'avis client"),
        clientLine,
        d.reviewer_name && `- Auteur : ${d.reviewer_name}${d.reviewer_company ? ` (${d.reviewer_company})` : ''}`,
        d.rating_overall && `- Note : ${d.rating_overall}/5`,
        `- Publié : ${d.is_published ? 'Oui' : 'Non'}`,
        `- Reçu le : ${formatDate(d.created_at)}`
      );

    default:
      return `CONTEXTE ACTUEL :\nTu es sur une page de type "${type}".`;
  }
}

// ============================================================================
// Main Export
// ============================================================================

/**
 * Récupère et formate le contexte complet d'une entité
 */
export async function getEntityContextSummary(
  supabase: Awaited<ReturnType<typeof createClient>>,
  contextId: string | null
): Promise<string | null> {
  const parsed = parseContextId(contextId);
  if (!parsed) return null;

  const data = await fetchEntityData(supabase, parsed.type, parsed.id);
  if (!data) return null;

  const extras: EntityExtras = {};
  try {
    if (parsed.type === 'mission') {
      const m = data as { id: string; final_amount?: number; estimated_amount?: number };
      extras.financials = (await loadMissionFinancials(supabase, [m])).get(m.id);
    } else if (parsed.type === 'invoice') {
      const inv = data as { id: string; status: string; total_ttc: number; amount_due?: number; date_emission?: string; date_echeance?: string };
      const collected = (await loadCollectedByInvoice(supabase, [inv.id])).get(inv.id) || 0;
      extras.remaining = remainingOnInvoice(inv, collected);
      extras.daysLate = daysOverdue(inv, extras.remaining, new Date(), await getOverdueDelayDays(supabase));
    }
  } catch (err) {
    console.error('[EntityContext] Figures unavailable:', err);
  }

  return formatEntitySummary(parsed.type, data, extras);
}
