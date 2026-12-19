import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createEvent } from '@/lib/calendar/google-calendar';
import { CalendarNotConnectedError, getCalendarToken } from '@/lib/calendar/agenda';
import { enrichEvents, linkEvent } from '@/lib/calendar/calendar-links';
import type { CreateCalendarEventPayload } from '@/lib/calendar/types';
import { localDay } from '@/lib/calendar/agenda';
import { listPerformanceDatesInRange } from '@/lib/performance/dates';
import { DEFAULT_DURATION_MIN, performanceEventSummary, shortTime } from '@/lib/performance/format';

/**
 * Marks the Google events that are performance dates, and adds the dates that
 * are not (yet) in Google Agenda, so the agenda shows every performance day.
 */
async function withPerformanceDates<E extends { id: string }>(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
  events: E[],
  timeMin: string,
  timeMax: string | null
) {
  const from = localDay(new Date(timeMin));
  const to = localDay(new Date(timeMax ? new Date(timeMax).getTime() - 1 : new Date(timeMin).getTime() + 31 * 86400_000));
  const dates = await listPerformanceDatesInRange(supabase, userId, from, to);
  const byEvent = new Map(dates.filter((d) => d.google_event_id).map((d) => [d.google_event_id!, d]));
  const tag = (d: (typeof dates)[number]) => ({ id: d.id, deal_id: d.deal_id, mission_id: d.mission_id, title: d.title });

  const marked = events.map((e) => {
    const d = byEvent.get(e.id);
    return d ? { ...e, performance: tag(d) } : e;
  });
  const ids = new Set(events.map((e) => e.id));
  const missing = dates
    .filter((d) => !d.google_event_id || !ids.has(d.google_event_id))
    .map((d) => {
      const time = shortTime(d.start_time);
      const start = time ? `${d.performance_date}T${time}:00` : null;
      const end = start ? new Date(new Date(start).getTime() + DEFAULT_DURATION_MIN * 60_000) : null;
      return {
        id: `performance-${d.id}`,
        summary: performanceEventSummary(d.title, d.client_name),
        location: d.location ?? undefined,
        start: start ? { dateTime: start } : { date: d.performance_date },
        end: end ? { dateTime: `${end.toISOString().slice(0, 10)}T${end.toISOString().slice(11, 16)}:00` } : { date: d.performance_date },
        performance: tag(d),
      };
    });
  return [...marked, ...missing];
}

// GET /api/calendar/events - List calendar events
export async function GET(request: NextRequest) {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: 'Non autorisé' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const params = new URLSearchParams({
      timeMin: searchParams.get('timeMin') || new Date().toISOString(),
      maxResults: String(Math.min(parseInt(searchParams.get('maxResults') || '50', 10) || 50, 250)),
      singleEvents: 'true',
      orderBy: 'startTime',
    });
    const timeMax = searchParams.get('timeMax');
    if (timeMax) params.set('timeMax', timeMax);
    const calendarId = searchParams.get('calendarId') || 'primary';

    // One request: connection status + events (the view no longer asks for the status first)
    let token: string;
    try {
      token = await getCalendarToken(supabase, user.id);
    } catch (error) {
      if (error instanceof CalendarNotConnectedError) return NextResponse.json({ connected: false, events: [] });
      throw error;
    }

    const res = await fetch(
      `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events?${params}`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    if (!res.ok) {
      console.error('Failed to list events:', res.status, await res.text());
      return NextResponse.json(
        { error: 'Impossible de récupérer les événements. Vérifiez la connexion Google Agenda.' },
        { status: 400 }
      );
    }
    const result = (await res.json()) as { items?: import('@/lib/calendar/types').GoogleCalendarEvent[]; nextPageToken?: string };

    const enrichedEvents = await enrichEvents(result.items || [], { supabase, userId: user.id });
    const events = await withPerformanceDates(supabase, user.id, enrichedEvents, params.get('timeMin')!, timeMax);

    return NextResponse.json({
      connected: true,
      events,
      nextPageToken: result.nextPageToken,
    });
  } catch (error) {
    console.error('Error in GET /api/calendar/events:', error);
    return NextResponse.json(
      { error: 'Erreur serveur' },
      { status: 500 }
    );
  }
}

// POST /api/calendar/events - Create a new calendar event
export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: 'Non autorisé' }, { status: 401 });
    }

    const body: CreateCalendarEventPayload = await request.json();

    if (!body.summary || !body.start || !body.end) {
      return NextResponse.json(
        { error: 'Titre, date de début et date de fin requis' },
        { status: 400 }
      );
    }

    // Create event in Google Calendar
    const googleEvent = await createEvent({
      summary: body.summary,
      description: body.description,
      location: body.location,
      start: body.start,
      end: body.end,
      attendees: body.attendees,
    });

    if (!googleEvent) {
      return NextResponse.json(
        { error: 'Impossible de créer l\'événement dans Google Calendar' },
        { status: 400 }
      );
    }

    // Create link in Verifolio if any entity is linked
    const hasLinks = body.mission_id || body.deal_id || body.client_id || body.supplier_id || body.contact_id;

    if (hasLinks) {
      await linkEvent({
        google_event_id: googleEvent.id,
        google_calendar_id: 'primary',
        mission_id: body.mission_id,
        deal_id: body.deal_id,
        client_id: body.client_id,
        supplier_id: body.supplier_id,
        contact_id: body.contact_id,
      });
    }

    // Return enriched event
    const [enrichedEvent] = await enrichEvents([googleEvent]);

    return NextResponse.json({ event: enrichedEvent }, { status: 201 });
  } catch (error) {
    console.error('Error in POST /api/calendar/events:', error);
    return NextResponse.json(
      { error: 'Erreur serveur' },
      { status: 500 }
    );
  }
}
