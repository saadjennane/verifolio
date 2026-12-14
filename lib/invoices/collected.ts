import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * Money actually received per client invoice, from the payments table (the
 * invoice status is not trusted for this): payments and advances on the
 * invoice, minus refunds, completed ones only.
 */
export async function loadCollectedByInvoice(
  supabase: SupabaseClient,
  invoiceIds: string[]
): Promise<Map<string, number>> {
  const collected = new Map<string, number>();
  if (invoiceIds.length === 0) return collected;

  const { data } = await supabase
    .from('payments')
    .select('invoice_id, amount, payment_type, payment_status')
    .in('invoice_id', invoiceIds);

  for (const p of data || []) {
    if (!p.invoice_id || (p.payment_status && p.payment_status !== 'completed')) continue;
    const amount = Math.abs(Number(p.amount) || 0);
    const sign = p.payment_type === 'refund' ? -1 : p.payment_type === 'payment' || p.payment_type === 'advance' ? 1 : 0;
    collected.set(p.invoice_id, (collected.get(p.invoice_id) || 0) + sign * amount);
  }
  return collected;
}

/** What the client still owes on a sent invoice (amount_due = TTC minus VAT withheld at source) */
export function remainingOnInvoice(
  invoice: { status: string; total_ttc: number | string | null; amount_due?: number | string | null },
  collected: number
): number {
  // Drafts and cancelled invoices are owed nothing; a paid invoice is settled
  // even when older payments were never recorded (imported history)
  if (invoice.status !== 'envoyee') return 0;
  const due = Number(invoice.amount_due ?? invoice.total_ttc) || 0;
  return Math.max(Math.round((due - collected) * 100) / 100, 0);
}

/**
 * Records what is still owed on a sent invoice as a real payment (dated today
 * unless given), so a "paid" status always matches a movement in the treasury.
 * Returns the amount recorded (0 when nothing was left).
 */
export async function recordRemainingPayment(
  supabase: SupabaseClient,
  userId: string,
  invoice: { id: string; status: string; client_id: string | null; mission_id?: string | null; total_ttc: number | string | null; amount_due?: number | string | null },
  options: { paymentDate?: string; paymentMethod?: string; reference?: string | null } = {}
): Promise<{ amount: number; collectedBefore: number; error?: string }> {
  const collectedBefore = (await loadCollectedByInvoice(supabase, [invoice.id])).get(invoice.id) || 0;
  const amount = remainingOnInvoice(invoice, collectedBefore);
  if (amount <= 0) return { amount: 0, collectedBefore };

  let missionId = invoice.mission_id || null;
  if (!missionId) {
    const { data: links } = await supabase.from('mission_invoices').select('mission_id').eq('invoice_id', invoice.id).limit(1);
    missionId = links?.[0]?.mission_id || null;
  }

  const { error } = await supabase.from('payments').insert({
    user_id: userId,
    client_id: invoice.client_id,
    invoice_id: invoice.id,
    mission_id: missionId,
    amount,
    payment_date: options.paymentDate || new Date().toISOString().split('T')[0],
    payment_method: options.paymentMethod || 'virement',
    payment_type: 'payment',
    reference: options.reference || null,
  });
  return error ? { amount: 0, collectedBefore, error: error.message } : { amount, collectedBefore };
}
