import type { SupabaseClient } from '@supabase/supabase-js';
import type { TreasuryMovement } from './types';

/**
 * Reads the treasury_movements view. Its columns are named entity_name,
 * document_number, client_id / supplier_id: they are mapped here to the
 * TreasuryMovement shape the screens use, and each movement gets the amount of
 * its document so a payment reads "14 000 / 20 000".
 */

export interface MovementFilters {
  from_date?: string | null;
  to_date?: string | null;
  direction?: string | null;
  movement_type?: string | null;
  payment_method?: string | null;
  counterpart_id?: string | null;
  search?: string | null;
}

type ViewRow = Record<string, unknown>;

export function toMovement(row: ViewRow, totals: Map<string, number>): TreasuryMovement {
  const invoiceId = (row.invoice_id as string | null) ?? null;
  const supplierInvoiceId = (row.supplier_invoice_id as string | null) ?? null;
  const documentId = invoiceId ?? supplierInvoiceId;
  return {
    ...(row as unknown as TreasuryMovement),
    amount: Number(row.amount) || 0,
    invoice_id: invoiceId,
    supplier_invoice_id: supplierInvoiceId,
    counterpart_id: (row.client_id as string | null) ?? (row.supplier_id as string | null) ?? null,
    counterpart_name: (row.entity_name as string | null) ?? null,
    document_numero: (row.document_number as string | null) ?? null,
    document_type: invoiceId ? 'invoice' : supplierInvoiceId ? 'supplier_invoice' : null,
    mission_id: (row.mission_id as string | null) ?? null,
    document_total: documentId ? totals.get(documentId) ?? null : null,
  };
}

export async function listMovements(
  supabase: SupabaseClient,
  userId: string,
  filters: MovementFilters = {}
): Promise<{ data: TreasuryMovement[]; error: string | null }> {
  let query = supabase
    .from('treasury_movements')
    .select('*')
    .eq('user_id', userId)
    .order('date', { ascending: false })
    .order('created_at', { ascending: false });

  if (filters.from_date) query = query.gte('date', filters.from_date);
  if (filters.to_date) query = query.lte('date', filters.to_date);
  if (filters.direction) query = query.eq('direction', filters.direction);
  if (filters.movement_type) query = query.eq('movement_type', filters.movement_type);
  if (filters.payment_method) query = query.eq('payment_method', filters.payment_method);
  if (filters.counterpart_id) {
    query = query.or(`client_id.eq.${filters.counterpart_id},supplier_id.eq.${filters.counterpart_id}`);
  }
  if (filters.search) {
    const q = filters.search.replace(/[,()]/g, ' ');
    query = query.or(
      `reference.ilike.%${q}%,notes.ilike.%${q}%,entity_name.ilike.%${q}%,document_number.ilike.%${q}%`
    );
  }

  const { data, error } = await query;
  if (error) return { data: [], error: error.message };
  const rows = (data ?? []) as ViewRow[];

  const invoiceIds = [...new Set(rows.map((r) => r.invoice_id as string | null).filter(Boolean))] as string[];
  const supplierIds = [...new Set(rows.map((r) => r.supplier_invoice_id as string | null).filter(Boolean))] as string[];
  const totals = new Map<string, number>();
  const [inv, sup] = await Promise.all([
    invoiceIds.length
      ? supabase.from('invoices').select('id, total_ttc, amount_due').in('id', invoiceIds)
      : Promise.resolve({ data: [] as Record<string, unknown>[] }),
    supplierIds.length
      ? supabase.from('supplier_invoices').select('id, total_ttc').in('id', supplierIds)
      : Promise.resolve({ data: [] as Record<string, unknown>[] }),
  ]);
  for (const i of (inv.data ?? []) as Record<string, unknown>[]) {
    totals.set(i.id as string, Number(i.amount_due ?? i.total_ttc) || 0);
  }
  for (const i of (sup.data ?? []) as Record<string, unknown>[]) {
    totals.set(i.id as string, Number(i.total_ttc) || 0);
  }

  return { data: rows.map((r) => toMovement(r, totals)), error: null };
}
