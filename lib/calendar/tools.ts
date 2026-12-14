import type { SupabaseClient } from '@supabase/supabase-js';
import {
  CalendarNotConnectedError,
  computeFreeSlots,
  formatEvent,
  formatSlot,
  getCalendarToken,
  insertCalendarEvent,
  listCalendarEvents,
  localDay,
  parseLocal,
} from './agenda';
import { invalidRecipients, parseRecipients } from '@/lib/email/agentEmail';

interface ToolResult {
  success: boolean;
  message: string;
  data?: unknown;
}

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

function fail(error: unknown): ToolResult {
  if (error instanceof CalendarNotConnectedError) return { success: false, message: error.message };
  return { success: false, message: `Erreur Google Agenda : ${error instanceof Error ? error.message : String(error)}` };
}

/** Range from args (Moroccan dates), default: today -> today + days */
function range(args: Record<string, unknown>, defaultDays: number, now: Date) {
  const fromDay = str(args.from) ? str(args.from).slice(0, 10) : localDay(now);
  const toDay = str(args.to) ? str(args.to).slice(0, 10) : localDay(new Date(now.getTime() + defaultDays * 86_400_000));
  const from = parseLocal(fromDay);
  const to = parseLocal(toDay);
  if (!from || !to || toDay < fromDay) return null;
  return { fromDay, toDay, timeMin: from, timeMax: new Date(to.getTime() + 86_400_000) };
}

/** list_calendar_events: what is planned between two dates */
export async function listCalendarEventsTool(
  supabase: SupabaseClient,
  userId: string,
  args: Record<string, unknown>,
  now = new Date()
): Promise<ToolResult> {
  const r = range(args, 7, now);
  if (!r) return { success: false, message: 'Dates invalides (format AAAA-MM-JJ)' };
  try {
    const token = await getCalendarToken(supabase, userId);
    const events = await listCalendarEvents(token, { timeMin: r.timeMin, timeMax: r.timeMax, q: str(args.query) || undefined, max: 50 });
    const period = r.fromDay === r.toDay ? `le ${r.fromDay}` : `du ${r.fromDay} au ${r.toDay}`;
    if (events.length === 0) return { success: true, message: `Aucun événement ${period}.`, data: [] };
    return {
      success: true,
      message: `${events.length} événement(s) ${period} (heure du Maroc) :\n${events.map((e) => `- ${formatEvent(e)}`).join('\n')}`,
      data: events.map((e) => ({ id: e.id, title: e.summary, start: e.start, end: e.end })),
    };
  } catch (error) {
    return fail(error);
  }
}

/** find_free_slots: free time of a given length */
export async function findFreeSlotsTool(
  supabase: SupabaseClient,
  userId: string,
  args: Record<string, unknown>,
  now = new Date()
): Promise<ToolResult> {
  const r = range(args, 7, now);
  if (!r) return { success: false, message: 'Dates invalides (format AAAA-MM-JJ)' };
  const durationMin = Math.min(Math.max(Number(args.duration_minutes) || 60, 15), 600);
  const dayStart = /^\d{2}:\d{2}$/.test(str(args.day_start)) ? str(args.day_start) : '09:00';
  const dayEnd = /^\d{2}:\d{2}$/.test(str(args.day_end)) ? str(args.day_end) : '19:00';
  try {
    const token = await getCalendarToken(supabase, userId);
    const events = await listCalendarEvents(token, { timeMin: r.timeMin, timeMax: r.timeMax, max: 250 });
    const slots = computeFreeSlots(events, {
      fromDay: r.fromDay,
      toDay: r.toDay,
      durationMin,
      dayStart,
      dayEnd,
      includeWeekends: args.include_weekends === true,
      now,
    });
    if (slots.length === 0) {
      return { success: true, message: `Aucun créneau libre de ${durationMin} min entre le ${r.fromDay} et le ${r.toDay} (${dayStart}–${dayEnd}).` };
    }
    return {
      success: true,
      message: `Créneaux libres d'au moins ${durationMin} min (heure du Maroc, ${dayStart}–${dayEnd}) :\n${slots.map((s) => `- ${formatSlot(s)}`).join('\n')}`,
      data: slots.map((s) => ({ start: s.start.toISOString(), end: s.end.toISOString() })),
    };
  } catch (error) {
    return fail(error);
  }
}

/** create_calendar_event: creates the appointment (runs only after the user's validation) */
export async function createCalendarEventTool(
  supabase: SupabaseClient,
  userId: string,
  args: Record<string, unknown>
): Promise<ToolResult> {
  const title = str(args.title);
  const start = parseLocal(str(args.start));
  if (!title) return { success: false, message: 'Titre manquant' };
  if (!start) return { success: false, message: 'Début invalide (format AAAA-MM-JJTHH:MM, heure du Maroc)' };
  const end = str(args.end)
    ? parseLocal(str(args.end))
    : new Date(start.getTime() + Math.min(Math.max(Number(args.duration_minutes) || 60, 5), 1440) * 60_000);
  if (!end || end <= start) return { success: false, message: 'La fin doit être après le début' };

  const attendees = args.attendees ? parseRecipients(args.attendees) : [];
  const invalid = invalidRecipients(attendees);
  if (invalid.length) return { success: false, message: `Adresse invalide : ${invalid.join(', ')}` };
  const sendInvitations = attendees.length > 0 && args.send_invitations !== false;

  try {
    const token = await getCalendarToken(supabase, userId);
    const event = await insertCalendarEvent(token, {
      summary: title,
      start,
      end,
      location: str(args.location),
      description: str(args.description),
      attendees,
      sendInvitations,
    });

    const links = {
      client_id: str(args.client_id) || null,
      deal_id: str(args.deal_id) || null,
      mission_id: str(args.mission_id) || null,
    };
    if (links.client_id || links.deal_id || links.mission_id) {
      const { error } = await supabase.from('calendar_event_links').upsert(
        {
          user_id: userId,
          google_event_id: event.id,
          google_calendar_id: 'primary',
          event_title: title,
          event_start: start.toISOString(),
          event_end: end.toISOString(),
          ...links,
        },
        { onConflict: 'user_id,google_event_id' }
      );
      if (error) console.error('[calendar] link failed:', error.message);
    }

    const invited = attendees.length
      ? sendInvitations
        ? ` Invitation envoyée à ${attendees.join(', ')}.`
        : ` Invités ajoutés sans notification : ${attendees.join(', ')}.`
      : '';
    return {
      success: true,
      message: `Rendez-vous créé dans Google Agenda : ${formatEvent(event)}.${invited}`,
      data: { id: event.id, htmlLink: event.htmlLink },
    };
  } catch (error) {
    return fail(error);
  }
}
