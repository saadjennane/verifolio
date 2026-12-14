import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getUserId } from '@/lib/supabase/auth-helper';
import { CalendarNotConnectedError, getEntityAppointments, type AppointmentEntity } from '@/lib/calendar/agenda';

const TYPES: AppointmentEntity[] = ['client', 'deal', 'mission'];

/** GET /api/calendar/appointments?entity_type=client|deal|mission&entity_id=… */
export async function GET(request: Request) {
  const supabase = await createClient();
  const userId = await getUserId(supabase);
  if (!userId) return NextResponse.json({ error: 'Non authentifié' }, { status: 401 });

  const url = new URL(request.url);
  const type = url.searchParams.get('entity_type') as AppointmentEntity | null;
  const id = url.searchParams.get('entity_id');
  if (!type || !TYPES.includes(type) || !id) {
    return NextResponse.json({ error: 'entity_type et entity_id requis' }, { status: 400 });
  }

  try {
    const appointments = await getEntityAppointments(supabase, userId, type, id);
    return NextResponse.json({ connected: true, appointments });
  } catch (error) {
    if (error instanceof CalendarNotConnectedError) {
      return NextResponse.json({ connected: false, appointments: [] });
    }
    console.error('[appointments]', error);
    return NextResponse.json({ error: (error as Error).message }, { status: 502 });
  }
}
