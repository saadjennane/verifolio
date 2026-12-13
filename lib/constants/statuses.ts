/**
 * Registre unique des statuts : un libellé et une « tonalité » de couleur par statut.
 *
 * Une couleur = un sens, partout dans l'app (validé sur la page « Design & statuts ») :
 *   draft     gris clair   à préparer, pas encore parti
 *   sent      bleu         chez le client, en attente de réponse
 *   progress  orange       en cours, partiel, bientôt dû
 *   delivered turquoise    prestation réalisée
 *   internal  violet       action de ma part (nouveau lead, à facturer)
 *   done      vert         gagné, accepté, payé, signé
 *   late      rouge        en retard, refusé, perdu
 *   closed    gris foncé   annulé, archivé, clôturé
 *
 * Les tonalités sont des variantes du composant Badge.
 */

export type StatusTone =
  | 'draft'
  | 'sent'
  | 'progress'
  | 'delivered'
  | 'internal'
  | 'done'
  | 'late'
  | 'closed';

type StatusDef = { label: string; tone: StatusTone };
type StatusMap = Record<string, StatusDef>;

/** Classes Tailwind des pastilles pleines, pour les endroits qui n'utilisent pas Badge. */
export const STATUS_TONE_CLASSES: Record<StatusTone, string> = {
  draft: 'bg-[#c4c7d4] text-[#1f2024]',
  sent: 'bg-[#0067d6] text-white',
  progress: 'bg-[#fdab3d] text-[#1f2024]',
  delivered: 'bg-[#00a9a5] text-[#1f2024]',
  internal: 'bg-[#8e4bd0] text-white',
  done: 'bg-[#00c875] text-[#1f2024]',
  late: 'bg-[#d1304a] text-white',
  closed: 'bg-[#676879] text-white',
};

/** Couleur de texte seule (indicateurs discrets, ex. échéance d'abonnement). */
export const STATUS_TONE_TEXT: Record<StatusTone, string> = {
  draft: 'text-gray-600',
  sent: 'text-[#0067d6]',
  progress: 'text-[#b06506]',
  delivered: 'text-[#006b68]',
  internal: 'text-[#8e4bd0]',
  done: 'text-[#00854e]',
  late: 'text-[#d1304a]',
  closed: 'text-gray-500',
};

// ============================================================================
// Statuts par élément
// ============================================================================

export const INVOICE_STATUSES: StatusMap = {
  brouillon: { label: 'Brouillon', tone: 'draft' },
  envoyee: { label: 'Envoyée', tone: 'sent' },
  partielle: { label: 'Partiellement payée', tone: 'progress' },
  payee: { label: 'Payée', tone: 'done' },
  en_retard: { label: 'En retard', tone: 'late' }, // calculé
  annulee: { label: 'Annulée', tone: 'closed' },
};

export const QUOTE_STATUSES: StatusMap = {
  brouillon: { label: 'Brouillon', tone: 'draft' },
  envoye: { label: 'Envoyé', tone: 'sent' },
  accepted: { label: 'Accepté', tone: 'done' },
  refused: { label: 'Refusé', tone: 'late' },
  expire: { label: 'Expiré', tone: 'closed' }, // calculé
};

export const DEAL_STATUSES: StatusMap = {
  new: { label: 'Nouveau', tone: 'internal' },
  draft: { label: 'En préparation', tone: 'progress' },
  sent: { label: 'Proposition envoyée', tone: 'sent' },
  won: { label: 'Gagné', tone: 'done' },
  lost: { label: 'Perdu', tone: 'late' },
  archived: { label: 'Archivé', tone: 'closed' },
};

export const MISSION_STATUSES: StatusMap = {
  in_progress: { label: 'En cours', tone: 'progress' },
  delivered: { label: 'Livrée', tone: 'delivered' },
  to_invoice: { label: 'À facturer', tone: 'internal' },
  invoiced: { label: 'Facturée', tone: 'sent' },
  paid: { label: 'Payée', tone: 'done' },
  closed: { label: 'Clôturée', tone: 'closed' },
  cancelled: { label: 'Annulée', tone: 'closed' },
};

export const PROPOSAL_STATUSES: StatusMap = {
  DRAFT: { label: 'Brouillon', tone: 'draft' },
  SENT: { label: 'Envoyée', tone: 'sent' },
  ACCEPTED: { label: 'Acceptée', tone: 'done' },
  REFUSED: { label: 'Refusée', tone: 'late' },
};

export const BRIEF_STATUSES: StatusMap = {
  DRAFT: { label: 'Brouillon', tone: 'draft' },
  SENT: { label: 'Envoyé', tone: 'sent' },
  RESPONDED: { label: 'Répondu', tone: 'done' },
};

export const REVIEW_REQUEST_STATUSES: StatusMap = {
  sent: { label: 'Demande envoyée', tone: 'sent' },
  pending: { label: 'En attente', tone: 'progress' },
  responded: { label: 'Avis reçu', tone: 'done' },
};

export const INVOICE_PAYMENT_STATUSES: StatusMap = {
  non_paye: { label: 'Non payé', tone: 'draft' },
  partiel: { label: 'Partiel', tone: 'progress' },
  paye: { label: 'Payé', tone: 'done' },
};

export const SUBSCRIPTION_STATUSES: StatusMap = {
  active: { label: 'Actif', tone: 'done' },
  suspended: { label: 'Suspendu', tone: 'draft' },
  cancelled: { label: 'Résilié', tone: 'closed' },
};

export const SUBSCRIPTION_DUE_STATUSES: StatusMap = {
  overdue: { label: 'Échéance dépassée', tone: 'late' },
  due_today: { label: "Aujourd'hui", tone: 'progress' },
  due_soon: { label: 'Échéance proche', tone: 'progress' },
  upcoming: { label: 'À venir', tone: 'draft' },
};

export const SUBSCRIPTION_PAYMENT_STATUSES: StatusMap = {
  pending: { label: 'À payer', tone: 'sent' },
  scheduled: { label: 'Programmé', tone: 'draft' },
  completed: { label: 'Payé', tone: 'done' },
  overdue: { label: 'En retard', tone: 'late' },
};

export const DELIVERY_NOTE_STATUSES: StatusMap = {
  brouillon: { label: 'Brouillon', tone: 'draft' },
  envoye: { label: 'Envoyé', tone: 'sent' },
  signe: { label: 'Signé', tone: 'done' },
};

export const SUPPLIER_INVOICE_STATUSES: StatusMap = {
  pending: { label: 'À payer', tone: 'sent' },
  paid: { label: 'Payée', tone: 'done' },
  overdue: { label: 'En retard', tone: 'late' },
  cancelled: { label: 'Annulée', tone: 'closed' },
};

export const SUPPLIER_QUOTE_STATUSES: StatusMap = {
  pending: { label: 'En attente', tone: 'sent' },
  accepted: { label: 'Accepté', tone: 'done' },
  rejected: { label: 'Refusé', tone: 'late' },
};

export const CONSULTATION_STATUSES: StatusMap = {
  open: { label: 'En cours', tone: 'progress' },
  closed: { label: 'Clôturée', tone: 'done' },
  cancelled: { label: 'Annulée', tone: 'closed' },
};

export const PURCHASE_ORDER_STATUSES: StatusMap = {
  brouillon: { label: 'Brouillon', tone: 'draft' },
  envoye: { label: 'Envoyé', tone: 'sent' },
  confirme: { label: 'Confirmé', tone: 'progress' },
  livre: { label: 'Livré', tone: 'done' },
  annule: { label: 'Annulé', tone: 'closed' },
};

export const TASK_STATUSES: StatusMap = {
  open: { label: 'À faire', tone: 'draft' },
  en_attente: { label: 'En attente', tone: 'progress' },
  done: { label: 'Terminée', tone: 'done' },
};

/** Deals + missions (fiches client / contact qui listent les deux). */
export const DEAL_MISSION_STATUSES: StatusMap = { ...MISSION_STATUSES, ...DEAL_STATUSES };

/** Vue « Documents » qui mélange devis, factures, propositions, briefs, BL, achats. */
export const DOCUMENT_STATUSES: StatusMap = {
  ...SUPPLIER_QUOTE_STATUSES,
  ...SUPPLIER_INVOICE_STATUSES,
  ...PURCHASE_ORDER_STATUSES,
  ...DELIVERY_NOTE_STATUSES,
  ...QUOTE_STATUSES,
  ...INVOICE_STATUSES,
  draft: { label: 'Brouillon', tone: 'draft' },
  sent: { label: 'Envoyé', tone: 'sent' },
  refused: { label: 'Refusé', tone: 'late' },
  paid: { label: 'Payée', tone: 'done' },
  open: { label: 'En cours', tone: 'progress' },
  closed: { label: 'Clôturée', tone: 'done' },
  ...PROPOSAL_STATUSES,
  ...BRIEF_STATUSES,
};

// ============================================================================
// Helpers
// ============================================================================

export function statusLabels(map: StatusMap): Record<string, string> {
  return Object.fromEntries(Object.entries(map).map(([k, v]) => [k, v.label]));
}

export function statusVariants(map: StatusMap): Record<string, StatusTone> {
  return Object.fromEntries(Object.entries(map).map(([k, v]) => [k, v.tone]));
}

export function statusConfig(map: StatusMap): Record<string, { label: string; variant: StatusTone }> {
  return Object.fromEntries(Object.entries(map).map(([k, v]) => [k, { label: v.label, variant: v.tone }]));
}

function isPast(date: string | null | undefined): boolean {
  if (!date) return false;
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return false;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return d < today;
}

/** Statut affiché d'une facture : « En retard » si envoyée/partielle et échéance dépassée. */
export function getInvoiceDisplayStatus(invoice: {
  status: string;
  date_echeance?: string | null;
}): string {
  if ((invoice.status === 'envoyee' || invoice.status === 'partielle') && isPast(invoice.date_echeance)) {
    return 'en_retard';
  }
  return invoice.status;
}

/** Statut affiché d'un devis : « Expiré » si envoyé et date de validité dépassée. */
export function getQuoteDisplayStatus(quote: {
  status: string;
  date_validite?: string | null;
}): string {
  if (quote.status === 'envoye' && isPast(quote.date_validite)) {
    return 'expire';
  }
  return quote.status;
}

/** Classes de pastille pleine par statut (composants qui n'utilisent pas Badge). */
export function statusClasses(map: StatusMap): Record<string, string> {
  return Object.fromEntries(Object.entries(map).map(([k, v]) => [k, STATUS_TONE_CLASSES[v.tone]]));
}

/** Classes de couleur de texte par statut. */
export function statusTextClasses(map: StatusMap): Record<string, string> {
  return Object.fromEntries(Object.entries(map).map(([k, v]) => [k, STATUS_TONE_TEXT[v.tone]]));
}
