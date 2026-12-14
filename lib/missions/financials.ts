import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * Mission figures, computed from the real documents and payments (never from
 * statuses): planned and invoiced amounts are compared HT, collection uses the
 * amount actually due (TTC minus VAT withheld at source).
 */
export interface MissionFinancials {
  /** final_amount, else estimated_amount (HT) */
  plannedHt: number;
  /** Sent or paid invoices (HT) */
  invoicedHt: number;
  /** Draft invoices not sent yet (HT) */
  draftHt: number;
  /** plannedHt − invoicedHt, never negative */
  toInvoiceHt: number;
  /** What the client owes on sent or paid invoices (amount_due) */
  dueTtc: number;
  /** Completed payments on those invoices, plus advances on the mission itself */
  collected: number;
  /** dueTtc − collected, never negative */
  toCollect: number;
  invoiceCount: number;
}

export interface FinancialInvoice {
  id: string;
  status: string;
  total_ht: number | string | null;
  total_ttc: number | string | null;
  amount_due?: number | string | null;
  deleted_at?: string | null;
}

export interface FinancialPayment {
  invoice_id: string | null;
  mission_id: string | null;
  amount: number | string;
  payment_type: string;
  payment_status?: string | null;
}

const num = (v: unknown) => Number(v) || 0;
const round = (v: number) => Math.round(v * 100) / 100;

export function computeMissionFinancials(
  mission: { id: string; final_amount?: number | string | null; estimated_amount?: number | string | null },
  invoices: FinancialInvoice[],
  payments: FinancialPayment[]
): MissionFinancials {
  const live = invoices.filter((i) => !i.deleted_at && i.status !== 'annulee');
  const issued = live.filter((i) => i.status === 'envoyee' || i.status === 'payee');
  const issuedIds = new Set(issued.map((i) => i.id));

  const plannedHt = num(mission.final_amount) || num(mission.estimated_amount);
  const invoicedHt = issued.reduce((s, i) => s + num(i.total_ht), 0);
  const draftHt = live.filter((i) => i.status === 'brouillon').reduce((s, i) => s + num(i.total_ht), 0);
  const dueTtc = issued.reduce((s, i) => s + num(i.amount_due ?? i.total_ttc), 0);

  const perInvoice = new Map<string, number>();
  let advances = 0;
  for (const p of payments) {
    if (p.payment_status && p.payment_status !== 'completed') continue;
    const sign = p.payment_type === 'refund' ? -1 : p.payment_type === 'payment' || p.payment_type === 'advance' ? 1 : 0;
    const amount = sign * Math.abs(num(p.amount));
    if (p.invoice_id !== null && issuedIds.has(p.invoice_id)) {
      perInvoice.set(p.invoice_id, (perInvoice.get(p.invoice_id) || 0) + amount);
    } else if (p.invoice_id === null && p.mission_id === mission.id) {
      advances += amount;
    }
  }
  // A paid invoice counts as fully collected even if older payments were never recorded
  let collected = advances;
  for (const i of issued) {
    const got = perInvoice.get(i.id) || 0;
    collected += i.status === 'payee' ? Math.max(got, num(i.amount_due ?? i.total_ttc)) : got;
  }

  return {
    plannedHt: round(plannedHt),
    invoicedHt: round(invoicedHt),
    draftHt: round(draftHt),
    toInvoiceHt: round(Math.max(plannedHt - invoicedHt, 0)),
    dueTtc: round(dueTtc),
    collected: round(collected),
    toCollect: round(Math.max(dueTtc - collected, 0)),
    invoiceCount: issued.length,
  };
}

/** Loads invoices (mission_invoices and invoices.mission_id) and payments for several missions */
export async function loadMissionFinancials(
  supabase: SupabaseClient,
  missions: Array<{ id: string; final_amount?: number | string | null; estimated_amount?: number | string | null }>
): Promise<Map<string, MissionFinancials>> {
  const result = new Map<string, MissionFinancials>();
  if (missions.length === 0) return result;
  const ids = missions.map((m) => m.id);

  const cols = 'id, status, total_ht, total_ttc, amount_due, deleted_at, mission_id';
  const [links, direct] = await Promise.all([
    supabase.from('mission_invoices').select(`mission_id, invoice:invoices(${cols})`).in('mission_id', ids),
    supabase.from('invoices').select(cols).in('mission_id', ids),
  ]);

  const byMission = new Map<string, Map<string, FinancialInvoice>>();
  const add = (missionId: string, inv: FinancialInvoice | null) => {
    if (!inv) return;
    if (!byMission.has(missionId)) byMission.set(missionId, new Map());
    byMission.get(missionId)!.set(inv.id, inv);
  };
  for (const row of (links.data || []) as unknown as Array<{ mission_id: string; invoice: FinancialInvoice | null }>) {
    add(row.mission_id, row.invoice);
  }
  for (const inv of (direct.data || []) as Array<FinancialInvoice & { mission_id: string }>) add(inv.mission_id, inv);

  const invoiceIds = [...byMission.values()].flatMap((m) => [...m.keys()]);
  const paymentCols = 'invoice_id, mission_id, amount, payment_type, payment_status';
  const [onInvoices, onMissions] = await Promise.all([
    invoiceIds.length
      ? supabase.from('payments').select(paymentCols).in('invoice_id', invoiceIds)
      : Promise.resolve({ data: [] as FinancialPayment[] }),
    supabase.from('payments').select(paymentCols).in('mission_id', ids).is('invoice_id', null),
  ]);
  const payments = [...((onInvoices.data || []) as FinancialPayment[]), ...((onMissions.data || []) as FinancialPayment[])];

  for (const m of missions) {
    const invoices = [...(byMission.get(m.id)?.values() || [])];
    const ids = new Set(invoices.map((i) => i.id));
    const own = payments.filter((p) => (p.invoice_id && ids.has(p.invoice_id)) || (!p.invoice_id && p.mission_id === m.id));
    result.set(m.id, computeMissionFinancials(m, invoices, own));
  }
  return result;
}

/** One line for the assistant: "prévu 20 000 HT · facturé 15 000 HT · reste à facturer 5 000 HT · …" */
export function describeMissionFinancials(f: MissionFinancials, fmt: (n: number) => string): string {
  const parts = [
    `prévu ${fmt(f.plannedHt)} HT`,
    `facturé ${fmt(f.invoicedHt)} HT`,
    `reste à facturer ${fmt(f.toInvoiceHt)} HT`,
    `encaissé ${fmt(f.collected)}`,
    `reste à encaisser ${fmt(f.toCollect)}`,
  ];
  if (f.draftHt > 0) parts.push(`brouillons ${fmt(f.draftHt)} HT`);
  return parts.join(' · ');
}
