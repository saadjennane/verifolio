import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getUserId } from '@/lib/supabase/auth-helper';
import { createPerformanceDate, listPerformanceDates, listPerformanceDatesInRange } from '@/lib/performance/dates';

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** GET /api/performance-dates?deal_id= | ?mission_id= | ?from=YYYY-MM-DD&to=YYYY-MM-DD */
export async function GET(request: Request) {
  const supabase = await createClient();
  const userId = await getUserId(supabase);
  if (!userId) return NextResponse.json({ error: 'Non autorisé' }, { status: 401 });

  const { searchParams } = new URL(request.url);
  const dealId = searchParams.get('deal_id');
  const missionId = searchParams.get('mission_id');
  const from = searchParams.get('from');
  const to = searchParams.get('to');

  if (dealId || missionId) {
    return NextResponse.json({ data: await listPerformanceDates(supabase, userId, { dealId, missionId }) });
  }
  if (from && to && DAY.test(from) && DAY.test(to)) {
    return NextResponse.json({ data: await listPerformanceDatesInRange(supabase, userId, from, to) });
  }
  return NextResponse.json({ error: 'deal_id, mission_id ou from/to requis' }, { status: 400 });
}

/** POST /api/performance-dates { deal_id | mission_id, performance_date, start_time?, location?, note? } */
export async function POST(request: Request) {
  const supabase = await createClient();
  const userId = await getUserId(supabase);
  if (!userId) return NextResponse.json({ error: 'Non autorisé' }, { status: 401 });

  const body = await request.json().catch(() => ({}));
  const result = await createPerformanceDate(
    supabase,
    userId,
    { dealId: body.deal_id ?? null, missionId: body.mission_id ?? null },
    body
  );
  if ('error' in result) return NextResponse.json({ error: result.error }, { status: 400 });
  return NextResponse.json({ data: result.date, calendar: result.calendar }, { status: 201 });
}
