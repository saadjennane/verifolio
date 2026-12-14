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
