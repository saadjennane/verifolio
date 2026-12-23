/**
 * Numéros (mentalisme) : règles pures. Un numéro vient de la bibliothèque ;
 * le set d'une date est une liste ordonnée de numéros.
 */

export interface PerformanceAct {
  id: string;
  name: string;
  duration_min: number | null;
  note: string | null;
  archived_at?: string | null;
}

export interface PerformanceActInput {
  name: string;
  duration_min?: number | string | null;
  note?: string | null;
}

/** Normalises a library entry; returns an error message when invalid */
export function cleanActInput(
  raw: Partial<PerformanceActInput>
): { ok: true; value: { name: string; duration_min: number | null; note: string | null } } | { ok: false; error: string } {
  const name = String(raw.name ?? '').trim();
  if (!name) return { ok: false, error: 'Le nom du numéro est obligatoire' };
  let duration: number | null = null;
  const d = raw.duration_min;
  if (d !== undefined && d !== null && String(d).trim() !== '') {
    const n = Number(String(d).replace(',', '.').replace(/\s*min$/i, ''));
    if (!Number.isFinite(n) || n <= 0) return { ok: false, error: 'Durée invalide (en minutes)' };
    duration = Math.round(n);
  }
  const note = String(raw.note ?? '').trim() || null;
  return { ok: true, value: { name: name.slice(0, 200), duration_min: duration, note } };
}

/** Total duration of a set in minutes (acts without a duration count for 0) */
export function setDuration(acts: Pick<PerformanceAct, 'duration_min'>[]): number {
  return acts.reduce((sum, a) => sum + (a.duration_min || 0), 0);
}

/** 45 → "45 min", 90 → "1 h 30", 120 → "2 h" */
export function formatDuration(min: number): string {
  if (!min || min <= 0) return '';
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (!h) return `${m} min`;
  return m ? `${h} h ${String(m).padStart(2, '0')}` : `${h} h`;
}

/** Keeps the first occurrence of each id, in order */
export function uniqueIds(ids: unknown): string[] {
  if (!Array.isArray(ids)) return [];
  const seen = new Set<string>();
  return ids.filter((id): id is string => typeof id === 'string' && !!id && !seen.has(id) && !!seen.add(id));
}
