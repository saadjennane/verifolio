import { describe, it, expect } from 'vitest';
import { computeMissionFinancials, type FinancialInvoice, type FinancialPayment } from '@/lib/missions/financials';

const mission = { id: 'm1', final_amount: 20000 };
const inv = (id: string, status: string, ht: number, extra: Partial<FinancialInvoice> = {}): FinancialInvoice => ({
  id,
  status,
  total_ht: ht,
  total_ttc: ht * 1.2,
  amount_due: ht * 1.2,
  ...extra,
});
const pay = (amount: number, extra: Partial<FinancialPayment> = {}): FinancialPayment => ({
  invoice_id: 'i1',
  mission_id: null,
  amount,
  payment_type: 'payment',
  payment_status: 'completed',
  ...extra,
});

describe('computeMissionFinancials', () => {
  it('mission 20 000 HT, invoiced 15 000 HT, 10 000 collected', () => {
    const f = computeMissionFinancials(mission, [inv('i1', 'envoyee', 15000)], [pay(10000)]);
    expect(f).toMatchObject({
      plannedHt: 20000,
      invoicedHt: 15000,
      toInvoiceHt: 5000,
      dueTtc: 18000,
      collected: 10000,
      toCollect: 8000,
      invoiceCount: 1,
    });
  });

  it('ignores drafts, cancelled and deleted invoices in invoiced amounts', () => {
    const f = computeMissionFinancials(
      mission,
      [inv('i1', 'brouillon', 5000), inv('i2', 'annulee', 3000), inv('i3', 'envoyee', 4000, { deleted_at: '2026-01-01' })],
      []
    );
    expect(f.invoicedHt).toBe(0);
    expect(f.draftHt).toBe(5000);
    expect(f.toInvoiceHt).toBe(20000);
  });

  it('uses the amount due after VAT withheld at source', () => {
    // 10 000 HT, VAT 2 000 withheld at 100 % → client pays 10 000
    const f = computeMissionFinancials(mission, [inv('i1', 'payee', 10000, { total_ttc: 12000, amount_due: 10000 })], [pay(10000)]);
    expect(f.dueTtc).toBe(10000);
    expect(f.toCollect).toBe(0);
  });

  it('counts mission advances, subtracts refunds, skips pending payments', () => {
    const f = computeMissionFinancials(
      mission,
      [inv('i1', 'envoyee', 10000)],
      [
        pay(3000, { invoice_id: null, mission_id: 'm1', payment_type: 'advance' }),
        pay(500, { payment_type: 'refund' }),
        pay(4000, { payment_status: 'scheduled' }),
      ]
    );
    expect(f.collected).toBe(2500);
  });

  it('never shows negative remainders', () => {
    const f = computeMissionFinancials({ id: 'm1', estimated_amount: 1000 }, [inv('i1', 'payee', 2000)], [pay(5000)]);
    expect(f.toInvoiceHt).toBe(0);
    expect(f.toCollect).toBe(0);
  });
});

describe('computeMissionFinancials with imported history', () => {
  it('treats a paid invoice without recorded payment as collected', () => {
    const f = computeMissionFinancials(
      { id: 'm1', final_amount: 10000 },
      [{ id: 'i1', status: 'payee', total_ht: 10000, total_ttc: 12000, amount_due: 12000 }],
      []
    );
    expect(f.collected).toBe(12000);
    expect(f.toCollect).toBe(0);
  });
});
