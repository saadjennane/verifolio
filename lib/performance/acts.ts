/**
 * Bibliothèque de numéros (performance_acts) et sets des dates de prestation
 * (performance_date_acts, migration 111).
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { cleanActInput, uniqueIds, type PerformanceAct, type PerformanceActInput } from './acts-format';

const ACT_COLUMNS = 'id, name, duration_min, note, archived_at';

/** Library entries still in use (archived ones are hidden) */
export async function listActs(supabase: SupabaseClient, userId: string): Promise<PerformanceAct[]> {
  const { data } = await supabase
    .from('performance_acts')
    .select(ACT_COLUMNS)
    .eq('user_id', userId)
    .is('archived_at', null)
    .order('name');
  return (data ?? []) as PerformanceAct[];
}

export async function createAct(
  supabase: SupabaseClient,
  userId: string,
  raw: Partial<PerformanceActInput>
): Promise<{ act: PerformanceAct } | { error: string }> {
  const input = cleanActInput(raw);
  if (!input.ok) return { error: input.error };
  const { data, error } = await supabase
    .from('performance_acts')
    .insert({ user_id: userId, ...input.value })
    .select(ACT_COLUMNS)
    .single();
  if (error || !data) return { error: 'Impossible d’enregistrer le numéro' };
  return { act: data as PerformanceAct };
}

export async function updateAct(
  supabase: SupabaseClient,
  userId: string,
  id: string,
  raw: Partial<PerformanceActInput>
): Promise<{ act: PerformanceAct } | { error: string }> {
  const input = cleanActInput(raw);
  if (!input.ok) return { error: input.error };
  const { data, error } = await supabase
    .from('performance_acts')
    .update(input.value)
    .eq('id', id)
    .eq('user_id', userId)
    .select(ACT_COLUMNS)
    .single();
  if (error || !data) return { error: 'Numéro introuvable' };
  return { act: data as PerformanceAct };
}

/**
 * Removes a library entry. If a set already uses it, it is archived instead,
 * so past sets keep it.
 */
export async function removeAct(
  supabase: SupabaseClient,
  userId: string,
  id: string
): Promise<{ archived: boolean } | { error: string }> {
  const { count } = await supabase
    .from('performance_date_acts')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId)
    .eq('act_id', id);
  if (count && count > 0) {
    const { error } = await supabase
      .from('performance_acts')
      .update({ archived_at: new Date().toISOString() })
      .eq('id', id)
      .eq('user_id', userId);
    return error ? { error: 'Numéro introuvable' } : { archived: true };
  }
  const { error } = await supabase.from('performance_acts').delete().eq('id', id).eq('user_id', userId);
  return error ? { error: 'Numéro introuvable' } : { archived: false };
}

/** Sets of several dates, keyed by date id, acts in order */
export async function listSets(
  supabase: SupabaseClient,
  userId: string,
  dateIds: string[]
): Promise<Record<string, PerformanceAct[]>> {
  const sets: Record<string, PerformanceAct[]> = {};
  if (dateIds.length === 0) return sets;
  const { data, error } = await supabase
    .from('performance_date_acts')
    .select(`performance_date_id, position, act:performance_acts(${ACT_COLUMNS})`)
    .eq('user_id', userId)
    .in('performance_date_id', dateIds)
    .order('position');
  if (error) return sets; // before migration 111: no sets
  for (const row of data ?? []) {
    const act = row.act as unknown as PerformanceAct | null;
    if (!act) continue;
    (sets[row.performance_date_id] ||= []).push(act);
  }
  return sets;
}

/** Replaces the set of a date with these library entries, in this order */
export async function saveSet(
  supabase: SupabaseClient,
  userId: string,
  dateId: string,
  rawIds: unknown
): Promise<{ acts: PerformanceAct[] } | { error: string }> {
  const ids = uniqueIds(rawIds);
  const { data: date } = await supabase
    .from('performance_dates')
    .select('id')
    .eq('id', dateId)
    .eq('user_id', userId)
    .maybeSingle();
  if (!date) return { error: 'Date introuvable' };

  if (ids.length > 0) {
    const { data: owned } = await supabase.from('performance_acts').select('id').eq('user_id', userId).in('id', ids);
    if ((owned ?? []).length !== ids.length) return { error: 'Numéro introuvable' };
  }

  const { error: delError } = await supabase
    .from('performance_date_acts')
    .delete()
    .eq('user_id', userId)
    .eq('performance_date_id', dateId);
  if (delError) return { error: 'Impossible d’enregistrer le set' };
  if (ids.length > 0) {
    const { error } = await supabase
      .from('performance_date_acts')
      .insert(ids.map((actId, position) => ({ user_id: userId, performance_date_id: dateId, act_id: actId, position })));
    if (error) return { error: 'Impossible d’enregistrer le set' };
  }
  const sets = await listSets(supabase, userId, [dateId]);
  return { acts: sets[dateId] ?? [] };
}

/**
 * A new date starts with the set of the latest other date of the same deal or
 * mission that has one. Silent: the date is saved even if this fails.
 */
export async function copyPreviousSet(
  supabase: SupabaseClient,
  userId: string,
  newDate: { id: string; deal_id: string | null; mission_id: string | null }
): Promise<void> {
  const filters = [
    newDate.deal_id ? `deal_id.eq.${newDate.deal_id}` : null,
    newDate.mission_id ? `mission_id.eq.${newDate.mission_id}` : null,
  ].filter(Boolean);
  if (filters.length === 0) return;
  const { data: others } = await supabase
    .from('performance_dates')
    .select('id')
    .eq('user_id', userId)
    .neq('id', newDate.id)
    .or(filters.join(','))
    .order('performance_date', { ascending: false })
    .order('created_at', { ascending: false });
  const ids = (others ?? []).map(d => d.id as string);
  if (ids.length === 0) return;
  const sets = await listSets(supabase, userId, ids);
  const source = ids.find(id => (sets[id]?.length ?? 0) > 0);
  if (!source) return;
  await saveSet(supabase, userId, newDate.id, sets[source].map(a => a.id));
}
