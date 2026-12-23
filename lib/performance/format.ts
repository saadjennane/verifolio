/**
 * Dates de prestation : règles pures (validation, affichage, créneau d'agenda).
 * Sans heure, une date occupe la journée entière ; avec une heure, le créneau
 * d'agenda dure DEFAULT_DURATION_MIN.
 */

import type { PerformanceAct } from './acts-format';

export const DEFAULT_DURATION_MIN = 120;

export interface PerformanceDate {
  id: string;
  deal_id: string | null;
  mission_id: string | null;
  performance_date: string; // YYYY-MM-DD
  start_time: string | null; // HH:MM or HH:MM:SS
  location: string | null;
  note: string | null;
  google_event_id: string | null;
  /** Set of acts, in order (migration 111) */
  acts?: PerformanceAct[];
}

export interface PerformanceDateInput {
  performance_date: string;
  start_time?: string | null;
  location?: string | null;
  note?: string | null;
}

/** Normalises user input; returns an error message when invalid */
export function cleanPerformanceInput(
  raw: Partial<PerformanceDateInput>
): { ok: true; value: Required<PerformanceDateInput> } | { ok: false; error: string } {
  const date = (raw.performance_date || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(new Date(`${date}T12:00:00Z`).getTime())) {
    return { ok: false, error: 'Date de prestation invalide (format AAAA-MM-JJ)' };
  }
  let time = (raw.start_time || '').trim() || null;
  if (time) {
    const m = time.match(/^(\d{1,2})[:hH](\d{2})?(?::\d{2})?$/);
    if (!m || Number(m[1]) > 23 || Number(m[2] ?? 0) > 59) {
      return { ok: false, error: 'Heure invalide (format HH:MM)' };
    }
    time = `${m[1].padStart(2, '0')}:${m[2] ?? '00'}`;
  }
  const text = (v: string | null | undefined, max: number) => {
    const t = (v || '').trim();
    return t ? t.slice(0, max) : null;
  };
  return {
    ok: true,
    value: {
      performance_date: date,
      start_time: time,
      location: text(raw.location, 200),
      note: text(raw.note, 200),
    },
  };
}

/** "HH:MM:SS" -> "HH:MM" */
export function shortTime(time: string | null): string | null {
  return time ? time.slice(0, 5) : null;
}

const dayFormat = new Intl.DateTimeFormat('fr-FR', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});

/** "ven. 25 déc. 2026 · 20:30" (or "· journée") */
export function formatPerformanceDate(d: Pick<PerformanceDate, 'performance_date' | 'start_time'>): string {
  const day = dayFormat.format(new Date(`${d.performance_date}T12:00:00Z`));
  return `${day} · ${shortTime(d.start_time) ?? 'journée'}`;
}

/** Agenda event title */
export function performanceEventSummary(title: string, clientName?: string | null): string {
  return `Prestation · ${clientName ? `${clientName} — ` : ''}${title}`;
}

/** Sorts by day then time (whole-day dates first) */
export function sortPerformanceDates<T extends { performance_date: string; start_time?: string | null }>(list: T[]): T[] {
  return [...list].sort(
    (a, b) =>
      a.performance_date.localeCompare(b.performance_date) ||
      (a.start_time ?? '').localeCompare(b.start_time ?? '')
  );
}
