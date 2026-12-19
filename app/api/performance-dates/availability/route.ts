import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getUserId } from '@/lib/supabase/auth-helper';
import { getDayAvailability } from '@/lib/performance/dates';

/** GET /api/performance-dates/availability?date=YYYY-MM-DD&exclude=<id> : what is already planned that day */
export async function GET(request: Request) {
  const supabase = await createClient();
  const userId = await getUserId(supabase);
  if (!userId) return NextResponse.json({ error: 'Non autorisé' }, { status: 401 });

  const { searchParams } = new URL(request.url);
  const day = searchParams.get('date') || '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return NextResponse.json({ error: 'date requise (AAAA-MM-JJ)' }, { status: 400 });
  return NextResponse.json({ data: await getDayAvailability(supabase, userId, day, searchParams.get('exclude')) });
}
