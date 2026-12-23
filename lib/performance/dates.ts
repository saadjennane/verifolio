/**
 * Dates de prestation (table performance_dates) : lecture, écriture et
 * inscription dans Google Agenda. L'agenda est un bonus : si Google n'est pas
 * connecté ou refuse, la date est quand même enregistrée dans Verifolio.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  CalendarNotConnectedError,
  deleteCalendarEvent,
  formatEvent,
  getCalendarToken,
  listCalendarEvents,
  parseLocal,
  saveCalendarEvent,
} from '@/lib/calendar/agenda';
import {
  DEFAULT_DURATION_MIN,
  cleanPerformanceInput,
  formatPerformanceDate,
  performanceEventSummary,
  shortTime,
  sortPerformanceDates,
  type PerformanceDate,
  type PerformanceDateInput,
} from './format';
import { copyPreviousSet, listSets } from './acts';

const COLUMNS = 'id, deal_id, mission_id, performance_date, start_time, location, note, google_event_id';

export interface PerformanceDateWithContext extends PerformanceDate {
  title: string;
  client_name: string | null;
}

export interface SaveResult {
  date: PerformanceDate;
  /** true: in Google Agenda; false: not connected; string: Google error */
  calendar: true | false | string;
}

type Parent = { dealId: string | null; missionId: string | null; title: string; clientId: string | null; clientName: string | null };

/** Deal or mission a date belongs to (a mission born from a deal shares the deal's dates) */
async function resolveParent(
  supabase: SupabaseClient,
  userId: string,
  ref: { dealId?: string | null; missionId?: string | null }
): Promise<Parent | null> {
  if (ref.missionId) {
    const { data } = await supabase
      .from('missions')
      .select('id, deal_id, title, client_id, client:clients(nom)')
      .eq('user_id', userId)
      .eq('id', ref.missionId)
      .maybeSingle();
    if (!data) return null;
    const client = data.client as unknown as { nom: string } | null;
    return { dealId: data.deal_id, missionId: data.id, title: data.title, clientId: data.client_id, clientName: client?.nom ?? null };
  }
  if (ref.dealId) {
    const { data } = await supabase
      .from('deals')
      .select('id, title, client_id, client:clients(nom), mission:missions!missions_deal_id_fkey(id)')
      .eq('user_id', userId)
      .eq('id', ref.dealId)
      .maybeSingle();
    if (!data) return null;
    const client = data.client as unknown as { nom: string } | null;
    const mission = data.mission as unknown as { id: string } | { id: string }[] | null;
    const missionId = Array.isArray(mission) ? mission[0]?.id ?? null : mission?.id ?? null;
    return { dealId: data.id, missionId, title: data.title, clientId: data.client_id, clientName: client?.nom ?? null };
  }
  return null;
}

/** Dates of a deal or a mission (the mission also sees the dates entered on its deal) */
export async function listPerformanceDates(
  supabase: SupabaseClient,
  userId: string,
  ref: { dealId?: string | null; missionId?: string | null }
): Promise<PerformanceDate[]> {
  const parent = await resolveParent(supabase, userId, ref);
  if (!parent) return [];
  const filters = [
    parent.dealId ? `deal_id.eq.${parent.dealId}` : null,
    parent.missionId ? `mission_id.eq.${parent.missionId}` : null,
  ].filter(Boolean);
  const { data } = await supabase
    .from('performance_dates')
    .select(COLUMNS)
    .eq('user_id', userId)
    .or(filters.join(','));
  const dates = sortPerformanceDates((data ?? []) as PerformanceDate[]);
  const sets = await listSets(supabase, userId, dates.map(d => d.id));
  return dates.map(d => ({ ...d, acts: sets[d.id] ?? [] }));
}

/** Dates between two days (inclusive), with the deal or mission title and the client */
export async function listPerformanceDatesInRange(
  supabase: SupabaseClient,
  userId: string,
  fromDay: string,
  toDay: string
): Promise<PerformanceDateWithContext[]> {
  const { data } = await supabase
    .from('performance_dates')
    .select(`${COLUMNS}, deal:deals(title, deleted_at, client:clients(nom)), mission:missions(title, deleted_at, client:clients(nom))`)
    .eq('user_id', userId)
    .gte('performance_date', fromDay)
    .lte('performance_date', toDay);
  type Ctx = { title: string; deleted_at: string | null; client: { nom: string } | null } | null;
  const rows = (data ?? []).flatMap((row) => {
    const r = row as unknown as PerformanceDate & { deal: Ctx; mission: Ctx };
    const source = r.mission ?? r.deal;
    if (!source || source.deleted_at) return [];
    const { deal: _deal, mission: _mission, ...date } = r;
    void _deal;
    void _mission;
    return [{ ...date, title: source.title, client_name: source.client?.nom ?? null }];
  });
  return sortPerformanceDates(rows);
}

/** Writes the date in Google Agenda; returns the event id, null when not connected */
async function syncToCalendar(
  supabase: SupabaseClient,
  userId: string,
  date: PerformanceDate,
  parent: Parent
): Promise<{ eventId: string | null; calendar: true | false | string }> {
  let token: string;
  try {
    token = await getCalendarToken(supabase, userId);
  } catch (error) {
    if (error instanceof CalendarNotConnectedError) return { eventId: null, calendar: false };
    return { eventId: null, calendar: error instanceof Error ? error.message : 'Erreur Google Agenda' };
  }
  try {
    const time = shortTime(date.start_time);
    const start = time ? parseLocal(`${date.performance_date}T${time}`) : null;
    const event = await saveCalendarEvent(token, date.google_event_id, {
      summary: performanceEventSummary(parent.title, parent.clientName),
      when: start
        ? { start, end: new Date(start.getTime() + DEFAULT_DURATION_MIN * 60_000) }
        : { date: date.performance_date },
      location: date.location,
      description: [date.note, 'Date de prestation inscrite par Verifolio'].filter(Boolean).join('\n\n'),
    });
    await supabase.from('calendar_event_links').upsert(
      {
        user_id: userId,
        google_event_id: event.id,
        google_calendar_id: 'primary',
        event_title: event.summary ?? null,
        deal_id: parent.dealId,
        mission_id: parent.missionId,
        client_id: parent.clientId,
      },
      { onConflict: 'user_id,google_event_id' }
    );
    return { eventId: event.id, calendar: true };
  } catch (error) {
    console.error('[performance-dates] Google Agenda:', error);
    return { eventId: date.google_event_id, calendar: error instanceof Error ? error.message : 'Erreur Google Agenda' };
  }
}

export async function createPerformanceDate(
  supabase: SupabaseClient,
  userId: string,
  ref: { dealId?: string | null; missionId?: string | null },
  raw: Partial<PerformanceDateInput>
): Promise<SaveResult | { error: string }> {
  const input = cleanPerformanceInput(raw);
  if (!input.ok) return { error: input.error };
  const parent = await resolveParent(supabase, userId, ref);
  if (!parent) return { error: 'Deal ou mission introuvable' };

  const { data, error } = await supabase
    .from('performance_dates')
    .insert({ user_id: userId, deal_id: parent.dealId, mission_id: parent.missionId, ...input.value })
    .select(COLUMNS)
    .single();
  if (error || !data) return { error: 'Impossible d’enregistrer la date' };

  await copyPreviousSet(supabase, userId, data as PerformanceDate).catch(() => undefined);

  const sync = await syncToCalendar(supabase, userId, data as PerformanceDate, parent);
  let date = data as PerformanceDate;
  if (sync.eventId && sync.eventId !== date.google_event_id) {
    await supabase.from('performance_dates').update({ google_event_id: sync.eventId }).eq('id', date.id).eq('user_id', userId);
    date = { ...date, google_event_id: sync.eventId };
  }
  return { date, calendar: sync.calendar };
}

export async function updatePerformanceDate(
  supabase: SupabaseClient,
  userId: string,
  id: string,
  raw: Partial<PerformanceDateInput>
): Promise<SaveResult | { error: string }> {
  const input = cleanPerformanceInput(raw);
  if (!input.ok) return { error: input.error };
  const { data, error } = await supabase
    .from('performance_dates')
    .update(input.value)
    .eq('id', id)
    .eq('user_id', userId)
    .select(COLUMNS)
    .single();
  if (error || !data) return { error: 'Date introuvable' };
  let date = data as PerformanceDate;
  const parent = await resolveParent(supabase, userId, { missionId: date.mission_id, dealId: date.deal_id });
  if (!parent) return { date, calendar: false };
  const sync = await syncToCalendar(supabase, userId, date, parent);
  if (sync.eventId && sync.eventId !== date.google_event_id) {
    await supabase.from('performance_dates').update({ google_event_id: sync.eventId }).eq('id', id).eq('user_id', userId);
    date = { ...date, google_event_id: sync.eventId };
  }
  return { date, calendar: sync.calendar };
}

export async function deletePerformanceDate(
  supabase: SupabaseClient,
  userId: string,
  id: string
): Promise<{ ok: true; calendar: true | false | string } | { error: string }> {
  const { data } = await supabase
    .from('performance_dates')
    .select('id, google_event_id')
    .eq('id', id)
    .eq('user_id', userId)
    .maybeSingle();
  if (!data) return { error: 'Date introuvable' };

  let calendar: true | false | string = false;
  if (data.google_event_id) {
    try {
      const token = await getCalendarToken(supabase, userId);
      await deleteCalendarEvent(token, data.google_event_id);
      await supabase.from('calendar_event_links').delete().eq('user_id', userId).eq('google_event_id', data.google_event_id);
      calendar = true;
    } catch (error) {
      calendar = error instanceof CalendarNotConnectedError ? false : error instanceof Error ? error.message : 'Erreur Google Agenda';
    }
  }
  const { error } = await supabase.from('performance_dates').delete().eq('id', id).eq('user_id', userId);
  if (error) return { error: 'Impossible de supprimer la date' };
  return { ok: true, calendar };
}

export interface DayAvailability {
  day: string;
  /** Other performance dates that day */
  performances: { id: string; label: string }[];
  /** Google Agenda events that day (other than performance dates) */
  events: string[];
  /** false when Google Agenda is not connected */
  calendarChecked: boolean;
}

/** What is already planned on a day, to answer "am I free?" */
export async function getDayAvailability(
  supabase: SupabaseClient,
  userId: string,
  day: string,
  excludeId?: string | null
): Promise<DayAvailability> {
  const dates = (await listPerformanceDatesInRange(supabase, userId, day, day)).filter((d) => d.id !== excludeId);
  const performances = dates.map((d) => ({
    id: d.id,
    label: `${formatPerformanceDate(d)} · ${d.client_name ? `${d.client_name} — ` : ''}${d.title}${d.location ? ` · ${d.location}` : ''}`,
  }));

  let events: string[] = [];
  let calendarChecked = false;
  try {
    const token = await getCalendarToken(supabase, userId);
    const start = parseLocal(day)!;
    const end = new Date(start.getTime() + 24 * 3600_000);
    const { data: own } = await supabase.from('performance_dates').select('google_event_id').eq('user_id', userId).eq('performance_date', day);
    const ownIds = new Set((own ?? []).map((r) => r.google_event_id).filter(Boolean));
    const items = await listCalendarEvents(token, { timeMin: start, timeMax: end, max: 50 });
    events = items.filter((e) => !ownIds.has(e.id)).map(formatEvent);
    calendarChecked = true;
  } catch {
    calendarChecked = false;
  }
  return { day, performances, events, calendarChecked };
}
