import { describe, it, expect } from 'vitest';
import { getInvoiceDisplayStatus } from '@/lib/constants/statuses';

const today = new Date().toISOString().slice(0, 10);
const daysAgo = (n: number) => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10);
const pay = (amount: number, payment_type = 'payment', payment_status = 'completed') => ({ amount, payment_type, payment_status });

describe('getInvoiceDisplayStatus', () => {
  it('keeps non-sent statuses as stored', () => {
    expect(getInvoiceDisplayStatus({ status: 'brouillon' })).toBe('brouillon');
    expect(getInvoiceDisplayStatus({ status: 'payee' })).toBe('payee');
    expect(getInvoiceDisplayStatus({ status: 'annulee' })).toBe('annulee');
  });

  it('sent without payment and not late stays envoyee', () => {
    expect(getInvoiceDisplayStatus({ status: 'envoyee', date_emission: today, amount_due: 1000, payments: [] })).toBe('envoyee');
  });

  it('partial payment shows partielle', () => {
    expect(getInvoiceDisplayStatus({ status: 'envoyee', date_emission: today, amount_due: 1000, payments: [pay(400)] })).toBe('partielle');
  });

  it('fully paid by payments shows payee', () => {
    expect(getInvoiceDisplayStatus({ status: 'envoyee', date_emission: today, amount_due: 1000, payments: [pay(600), pay(400)] })).toBe('payee');
  });

  it('refunds and pending payments are not collected', () => {
    expect(getInvoiceDisplayStatus({
      status: 'envoyee', date_emission: today, amount_due: 1000,
      payments: [pay(1000), pay(300, 'refund'), pay(300, 'payment', 'pending')],
    })).toBe('partielle');
  });

  it('late after the default 60 days shows en_retard', () => {
    expect(getInvoiceDisplayStatus({ status: 'envoyee', date_emission: daysAgo(61), amount_due: 1000, payments: [pay(100)] })).toBe('en_retard');
    expect(getInvoiceDisplayStatus({ status: 'envoyee', date_emission: daysAgo(30), amount_due: 1000, payments: [] })).toBe('envoyee');
  });
});

describe('getInvoiceDisplayStatus — company delay', () => {
  it('uses the configured delay instead of 60 days', () => {
    const inv = { status: 'envoyee', date_emission: daysAgo(40), amount_due: 1000, payments: [] };
    expect(getInvoiceDisplayStatus(inv)).toBe('envoyee');
    expect(getInvoiceDisplayStatus(inv, 30)).toBe('en_retard');
    expect(getInvoiceDisplayStatus(inv, 45)).toBe('envoyee');
  });
});
