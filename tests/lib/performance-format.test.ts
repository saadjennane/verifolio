import { describe, expect, it } from 'vitest';
import {
  cleanPerformanceInput,
  formatPerformanceDate,
  performanceEventSummary,
  sortPerformanceDates,
} from '@/lib/performance/format';

describe('cleanPerformanceInput', () => {
  it('accepts a day without time (whole day)', () => {
    const r = cleanPerformanceInput({ performance_date: '2026-12-25' });
    expect(r).toEqual({ ok: true, value: { performance_date: '2026-12-25', start_time: null, location: null, note: null } });
  });

  it('normalises times written 20h30, 9:05 or 20h', () => {
    for (const [raw, want] of [['20h30', '20:30'], ['9:05', '09:05'], ['20h', '20:00'], ['21:15:00', '21:15']]) {
      const r = cleanPerformanceInput({ performance_date: '2026-12-25', start_time: raw });
      expect(r.ok && r.value.start_time).toBe(want);
    }
  });

  it('rejects an invalid day or time', () => {
    expect(cleanPerformanceInput({ performance_date: '25/12/2026' }).ok).toBe(false);
    expect(cleanPerformanceInput({ performance_date: '2026-12-25', start_time: '25:00' }).ok).toBe(false);
  });

  it('trims place and note, empty becomes null', () => {
    const r = cleanPerformanceInput({ performance_date: '2026-12-25', location: '  Mazagan ', note: '   ' });
    expect(r.ok && r.value.location).toBe('Mazagan');
    expect(r.ok && r.value.note).toBeNull();
  });
});

describe('display helpers', () => {
  it('formats day and time', () => {
    expect(formatPerformanceDate({ performance_date: '2026-12-25', start_time: '20:30:00' })).toBe('ven. 25 déc. 2026 · 20:30');
    expect(formatPerformanceDate({ performance_date: '2026-12-25', start_time: null })).toBe('ven. 25 déc. 2026 · journée');
  });

  it('builds the agenda title', () => {
    expect(performanceEventSummary('Soirée de fin d’année', 'The Game Changer')).toBe('Prestation · The Game Changer — Soirée de fin d’année');
    expect(performanceEventSummary('Soirée', null)).toBe('Prestation · Soirée');
  });

  it('sorts by day then time, whole days first', () => {
    const sorted = sortPerformanceDates([
      { performance_date: '2026-12-26', start_time: null },
      { performance_date: '2026-12-25', start_time: '21:00' },
      { performance_date: '2026-12-25', start_time: null },
    ]);
    expect(sorted.map((d) => `${d.performance_date} ${d.start_time}`)).toEqual(['2026-12-25 null', '2026-12-25 21:00', '2026-12-26 null']);
  });
});
