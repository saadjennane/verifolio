/**
 * Google Calendar for a given user (agent tools, record sections).
 * Unlike lib/calendar/google-calendar.ts, nothing here depends on the request
 * cookies: the caller passes the Supabase client and the user id.
 * All local times are Moroccan time (Africa/Casablanca).
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { getGoogleConnection, hasScope } from '@/lib/google/oauth';
import type { GoogleCalendarEvent } from './types';

export const AGENDA_TZ = 'Africa/Casablanca';
const CALENDAR_API = 'https://www.googleapis.com/calendar/v3';
const CALENDAR_SCOPE = 'https://www.googleapis.com/auth/calendar';

export class CalendarNotConnectedError extends Error {
  constructor() {
    super('Google Agenda n’est pas connecté (Paramètres → Intégrations → Connecter Google).');
  }
}

/** Valid access token with the Calendar scope, or throws CalendarNotConnectedError */
export async function getCalendarToken(supabase: SupabaseClient, userId: string): Promise<string> {
  const connection = await getGoogleConnection(supabase, userId);
  if (!connection || !hasScope(connection.scope, CALENDAR_SCOPE)) throw new CalendarNotConnectedError();
  return connection.accessToken;
}

async function calendarFetch<T>(token: string, path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`${CALENDAR_API}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...(init.headers ?? {}) },
  });
  if (!res.ok) {
    throw new Error(`Google Agenda ${res.status} : ${(await res.text()).slice(0, 200)}`);
  }
  return res.json() as Promise<T>;
}

// ---------------------------------------------------------------------------
// Time helpers (Moroccan time)
// ---------------------------------------------------------------------------

/** UTC offset of Morocco at a given instant, e.g. "+01:00" */
export function tzOffset(at: Date): string {
  const name = new Intl.DateTimeFormat('en-US', { timeZone: AGENDA_TZ, timeZoneName: 'longOffset' })
    .formatToParts(at)
    .find((p) => p.type === 'timeZoneName')?.value;
  const m = name?.match(/GMT([+-]\d{2}):?(\d{2})?/);
  return m ? `${m[1]}:${m[2] ?? '00'}` : '+00:00';
}

/** "2026-12-18T10:30" or "2026-12-18" (Moroccan time) -> Date. Returns null when invalid. */
export function parseLocal(value: string): Date | null {
  const m = value.trim().match(/^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}):(\d{2}))?$/);
  if (!m) {
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  const time = m[2] ? `${m[2]}:${m[3]}` : '00:00';
  // First guess with noon offset of that day, then correct (DST-safe enough for Morocco)
  const guess = new Date(`${m[1]}T12:00:00Z`);
  const d = new Date(`${m[1]}T${time}:00${tzOffset(guess)}`);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Date -> "2026-12-18T10:30:00" in Moroccan time (for Google, with timeZone) */
export function toLocalDateTime(d: Date): string {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: AGENDA_TZ,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(d)
      .map((p) => [p.type, p.value])
  );
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}`;
}

/** "YYYY-MM-DD" of a Date in Moroccan time */
export function localDay(d: Date): string {
  return toLocalDateTime(d).slice(0, 10);
}

function addDays(day: string, n: number): string {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

const dayFmt = new Intl.DateTimeFormat('fr-FR', { timeZone: AGENDA_TZ, weekday: 'short', day: 'numeric', month: 'short' });
const timeFmt = new Intl.DateTimeFormat('fr-FR', { timeZone: AGENDA_TZ, hour: '2-digit', minute: '2-digit' });

export function eventStart(e: GoogleCalendarEvent): Date | null {
  if (e.start?.dateTime) return new Date(e.start.dateTime);
  if (e.start?.date) return parseLocal(e.start.date);
  return null;
}

export function eventEnd(e: GoogleCalendarEvent): Date | null {
  if (e.end?.dateTime) return new Date(e.end.dateTime);
  if (e.end?.date) return parseLocal(e.end.date);
  return null;
}

/** One line: "jeu. 18 déc. 10:00–11:00 · Titre · Lieu · avec a@b.ma" */
export function formatEvent(e: GoogleCalendarEvent): string {
  const start = eventStart(e);
  const end = eventEnd(e);
  const allDay = !e.start?.dateTime;
  const when = start
    ? allDay
      ? `${dayFmt.format(start)} (journée)`
      : `${dayFmt.format(start)} ${timeFmt.format(start)}${end ? `–${timeFmt.format(end)}` : ''}`
    : '?';
  const guests = (e.attendees ?? []).filter((a) => !a.self).map((a) => a.displayName || a.email);
  return [when, e.summary || '(sans titre)', e.location, guests.length ? `avec ${guests.join(', ')}` : null]
    .filter(Boolean)
    .join(' · ');
}

// ---------------------------------------------------------------------------
// Google API
// ---------------------------------------------------------------------------

export async function listCalendarEvents(
  token: string,
  opts: { timeMin: Date; timeMax: Date; q?: string; max?: number }
): Promise<GoogleCalendarEvent[]> {
  const params = new URLSearchParams({
    timeMin: opts.timeMin.toISOString(),
    timeMax: opts.timeMax.toISOString(),
    singleEvents: 'true',
    orderBy: 'startTime',
    maxResults: String(opts.max ?? 100),
    timeZone: AGENDA_TZ,
  });
  if (opts.q) params.set('q', opts.q);
  const json = await calendarFetch<{ items?: GoogleCalendarEvent[] }>(token, `/calendars/primary/events?${params}`);
  return (json.items ?? []).filter((e) => e.status !== 'cancelled');
}

export async function getCalendarEvent(token: string, id: string): Promise<GoogleCalendarEvent | null> {
  try {
    const e = await calendarFetch<GoogleCalendarEvent>(token, `/calendars/primary/events/${encodeURIComponent(id)}`);
    return e.status === 'cancelled' ? null : e;
  } catch {
    return null;
  }
}

export async function insertCalendarEvent(
  token: string,
  event: {
    summary: string;
    start: Date;
    end: Date;
    location?: string;
    description?: string;
    attendees?: string[];
    sendInvitations: boolean;
  }
): Promise<GoogleCalendarEvent> {
  const params = new URLSearchParams({ sendUpdates: event.sendInvitations ? 'all' : 'none' });
  return calendarFetch<GoogleCalendarEvent>(token, `/calendars/primary/events?${params}`, {
    method: 'POST',
    body: JSON.stringify({
      summary: event.summary,
      location: event.location || undefined,
      description: event.description || undefined,
      start: { dateTime: toLocalDateTime(event.start), timeZone: AGENDA_TZ },
      end: { dateTime: toLocalDateTime(event.end), timeZone: AGENDA_TZ },
      attendees: event.attendees?.length ? event.attendees.map((email) => ({ email })) : undefined,
    }),
  });
}

// ---------------------------------------------------------------------------
// Free slots
// ---------------------------------------------------------------------------

/**
 * Creates (id null) or replaces an event. `when` is either a whole day
 * ({ date: "YYYY-MM-DD" }) or a timed slot (Moroccan time).
 */
export async function saveCalendarEvent(
  token: string,
  id: string | null,
  event: {
    summary: string;
    when: { date: string } | { start: Date; end: Date };
    location?: string | null;
    description?: string | null;
  }
): Promise<GoogleCalendarEvent> {
  const nextDay = (day: string) => {
    const d = new Date(`${day}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() + 1);
    return d.toISOString().slice(0, 10);
  };
  const timing =
    'date' in event.when
      ? { start: { date: event.when.date }, end: { date: nextDay(event.when.date) } }
      : {
          start: { dateTime: toLocalDateTime(event.when.start), timeZone: AGENDA_TZ },
          end: { dateTime: toLocalDateTime(event.when.end), timeZone: AGENDA_TZ },
        };
  const body = JSON.stringify({
    summary: event.summary,
    location: event.location || undefined,
    description: event.description || undefined,
    ...timing,
  });
  const params = new URLSearchParams({ sendUpdates: 'none' });
  if (id) {
    return calendarFetch<GoogleCalendarEvent>(token, `/calendars/primary/events/${encodeURIComponent(id)}?${params}`, {
      method: 'PUT',
      body,
    });
  }
  return calendarFetch<GoogleCalendarEvent>(token, `/calendars/primary/events?${params}`, { method: 'POST', body });
}

/** Deletes an event; an event already gone counts as deleted */
export async function deleteCalendarEvent(token: string, id: string): Promise<void> {
  const res = await fetch(`${CALENDAR_API}/calendars/primary/events/${encodeURIComponent(id)}?sendUpdates=none`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok && res.status !== 404 && res.status !== 410) {
    throw new Error(`Google Agenda ${res.status} : ${(await res.text()).slice(0, 200)}`);
  }
}

/** An event that really takes time: timed, not "available", not declined by the user */
function isBusy(e: GoogleCalendarEvent & { transparency?: string }): boolean {
  if (!e.start?.dateTime || e.transparency === 'transparent') return false;
  const me = e.attendees?.find((a) => a.self);
  return me?.responseStatus !== 'declined';
}

export interface FreeSlot {
  start: Date;
  end: Date;
}

/**
 * Free slots of at least `durationMin` between `fromDay` and `toDay` (inclusive,
 * "YYYY-MM-DD", Moroccan time), inside working hours. Weekends are skipped
 * unless asked. All-day events (reminders, holidays) do not block.
 */
export function computeFreeSlots(
  events: GoogleCalendarEvent[],
  opts: {
    fromDay: string;
    toDay: string;
    durationMin: number;
    dayStart?: string;
    dayEnd?: string;
    includeWeekends?: boolean;
    now?: Date;
    maxPerDay?: number;
    maxTotal?: number;
  }
): FreeSlot[] {
  const durationMs = opts.durationMin * 60_000;
  const now = opts.now ?? new Date();
  const busy = events
    .filter(isBusy)
    .map((e) => ({ start: eventStart(e)!.getTime(), end: eventEnd(e)!.getTime() }))
    .sort((a, b) => a.start - b.start);

  const slots: FreeSlot[] = [];
  for (let day = opts.fromDay; day <= opts.toDay; day = addDays(day, 1)) {
    const weekday = new Date(`${day}T12:00:00Z`).getUTCDay();
    if (!opts.includeWeekends && (weekday === 0 || weekday === 6)) continue;
    let cursor = Math.max(parseLocal(`${day}T${opts.dayStart ?? '09:00'}`)!.getTime(), now.getTime());
    const close = parseLocal(`${day}T${opts.dayEnd ?? '19:00'}`)!.getTime();
    // Round up to the next quarter hour
    cursor = Math.ceil(cursor / 900_000) * 900_000;
    let perDay = 0;
    for (const b of busy) {
      if (b.end <= cursor || b.start >= close) continue;
      if (b.start - cursor >= durationMs && perDay < (opts.maxPerDay ?? 3)) {
        slots.push({ start: new Date(cursor), end: new Date(b.start) });
        perDay++;
      }
      cursor = Math.max(cursor, b.end);
    }
    if (close - cursor >= durationMs && perDay < (opts.maxPerDay ?? 3)) {
      slots.push({ start: new Date(cursor), end: new Date(close) });
    }
    if (slots.length >= (opts.maxTotal ?? 12)) break;
  }
  return slots.slice(0, opts.maxTotal ?? 12);
}

export function formatSlot(s: FreeSlot): string {
  return `${dayFmt.format(s.start)} de ${timeFmt.format(s.start)} à ${timeFmt.format(s.end)}`;
}

// ---------------------------------------------------------------------------
// Appointments of a record
// ---------------------------------------------------------------------------

export type AppointmentEntity = 'client' | 'deal' | 'mission';

export interface Appointment {
  id: string;
  title: string;
  start: string | null;
  end: string | null;
  allDay: boolean;
  location: string | null;
  attendees: string[];
  htmlLink: string | null;
  /** Linked to this record in Verifolio (vs. found through the client's addresses) */
  linked: boolean;
}

function toAppointment(e: GoogleCalendarEvent, linked: boolean): Appointment {
  return {
    id: e.id,
    title: e.summary || '(sans titre)',
    start: eventStart(e)?.toISOString() ?? null,
    end: eventEnd(e)?.toISOString() ?? null,
    allDay: !e.start?.dateTime,
    location: e.location ?? null,
    attendees: (e.attendees ?? []).filter((a) => !a.self).map((a) => a.displayName || a.email),
    htmlLink: e.htmlLink ?? null,
    linked,
  };
}

/** E-mail addresses of a client and its contacts (lower case) */
async function clientEmails(supabase: SupabaseClient, userId: string, clientId: string): Promise<string[]> {
  const [{ data: client }, { data: links }] = await Promise.all([
    supabase.from('clients').select('email').eq('user_id', userId).eq('id', clientId).maybeSingle(),
    supabase.from('client_contacts').select('contact:contacts(email)').eq('client_id', clientId),
  ]);
  const emails = [
    client?.email,
    ...((links ?? []) as unknown as { contact: { email: string | null } | null }[]).map((l) => l.contact?.email),
  ];
  return [...new Set(emails.filter((e): e is string => !!e).map((e) => e.trim().toLowerCase()))];
}

/**
 * Appointments of a client, deal or mission:
 * - events linked to the record in Verifolio (created from the record or by the agent);
 * - events in the window [-90 days, +180 days] where the client or one of its
 *   contacts is invited.
 */
export async function getEntityAppointments(
  supabase: SupabaseClient,
  userId: string,
  entityType: AppointmentEntity,
  entityId: string,
  now = new Date()
): Promise<Appointment[]> {
  const token = await getCalendarToken(supabase, userId);
  const column = `${entityType}_id`;

  const { data: links } = await supabase
    .from('calendar_event_links')
    .select('google_event_id')
    .eq('user_id', userId)
    .eq(column, entityId)
    .limit(30);
  const linkedIds = new Set((links ?? []).map((l) => l.google_event_id as string));

  let clientId: string | null = entityType === 'client' ? entityId : null;
  if (!clientId) {
    const { data } = await supabase
      .from(entityType === 'deal' ? 'deals' : 'missions')
      .select('client_id')
      .eq('user_id', userId)
      .eq('id', entityId)
      .maybeSingle();
    clientId = (data?.client_id as string | undefined) ?? null;
  }

  const byId = new Map<string, Appointment>();
  const linkedEvents = await Promise.all([...linkedIds].map((id) => getCalendarEvent(token, id)));
  for (const e of linkedEvents) if (e) byId.set(e.id, toAppointment(e, true));

  if (clientId) {
    const emails = (await clientEmails(supabase, userId, clientId)).slice(0, 5);
    const timeMin = new Date(now.getTime() - 90 * 86_400_000);
    const timeMax = new Date(now.getTime() + 180 * 86_400_000);
    const found = await Promise.all(emails.map((q) => listCalendarEvents(token, { timeMin, timeMax, q, max: 50 })));
    found.flat().forEach((e) => {
      const invited = (e.attendees ?? []).some((a) => emails.includes(a.email.toLowerCase()));
      if (invited && !byId.has(e.id)) byId.set(e.id, toAppointment(e, linkedIds.has(e.id)));
    });
  }

  return [...byId.values()].sort((a, b) => (a.start ?? '').localeCompare(b.start ?? ''));
}
