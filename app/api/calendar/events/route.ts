import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createEvent } from '@/lib/calendar/google-calendar';
import { CalendarNotConnectedError, getCalendarToken } from '@/lib/calendar/agenda';
import { enrichEvents, linkEvent } from '@/lib/calendar/calendar-links';
import type { CreateCalendarEventPayload } from '@/lib/calendar/types';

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

    return NextResponse.json({
      connected: true,
      events: enrichedEvents,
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
