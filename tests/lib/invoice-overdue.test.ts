import { describe, it, expect } from 'vitest';
import { daysOverdue, effectiveDueDate } from '@/lib/invoices/overdue';

const today = new Date('2026-12-14T10:00:00');

describe('invoice overdue', () => {
  it('uses the due date when there is one', () => {
    expect(daysOverdue({ status: 'envoyee', date_emission: '2026-12-01', date_echeance: '2026-12-10' }, 100, today)).toBe(4);
  });

  it('falls back to 60 days after issue', () => {
    expect(effectiveDueDate({ date_emission: '2026-10-01' })?.toISOString().slice(0, 10)).toBe(
      new Date('2026-11-30T00:00:00').toISOString().slice(0, 10)
    );
    expect(daysOverdue({ status: 'envoyee', date_emission: '2026-10-01' }, 100, today)).toBe(14);
    expect(daysOverdue({ status: 'envoyee', date_emission: '2026-11-01' }, 100, today)).toBe(0);
  });

  it('is never late when paid, draft, cancelled or nothing is left to collect', () => {
    const old = { date_emission: '2025-01-01' };
    expect(daysOverdue({ ...old, status: 'payee' }, 100, today)).toBe(0);
    expect(daysOverdue({ ...old, status: 'brouillon' }, 100, today)).toBe(0);
    expect(daysOverdue({ ...old, status: 'annulee' }, 100, today)).toBe(0);
    expect(daysOverdue({ ...old, status: 'envoyee' }, 0, today)).toBe(0);
  });
});

import { normalizeDelayDays, getOverdueDelayDays } from '@/lib/invoices/overdue';

describe('overdue delay setting', () => {
  it('keeps valid delays and falls back to 60 otherwise', () => {
    expect(normalizeDelayDays(30)).toBe(30);
    expect(normalizeDelayDays('45')).toBe(45);
    for (const bad of [0, -5, 400, 'abc', null, undefined]) expect(normalizeDelayDays(bad)).toBe(60);
  });

  it('reads the company setting, 60 when missing or on error', async () => {
    const client = (data: unknown, fail = false) => ({
      from: () => ({ select: () => ({ limit: () => ({ maybeSingle: async () => { if (fail) throw new Error('x'); return { data, error: null }; } }) }) }),
    });
    expect(await getOverdueDelayDays(client({ overdue_after_days: 30 }))).toBe(30);
    expect(await getOverdueDelayDays(client(null))).toBe(60);
    expect(await getOverdueDelayDays(client(null, true))).toBe(60);
  });
});
