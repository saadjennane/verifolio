import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getUserId } from '@/lib/supabase/auth-helper';
import { deletePerformanceDate, updatePerformanceDate } from '@/lib/performance/dates';

type Params = { params: Promise<{ id: string }> };

/** PATCH /api/performance-dates/:id { performance_date, start_time?, location?, note? } */
export async function PATCH(request: Request, { params }: Params) {
  const { id } = await params;
  const supabase = await createClient();
  const userId = await getUserId(supabase);
  if (!userId) return NextResponse.json({ error: 'Non autorisé' }, { status: 401 });

  const body = await request.json().catch(() => ({}));
  const result = await updatePerformanceDate(supabase, userId, id, body);
  if ('error' in result) return NextResponse.json({ error: result.error }, { status: 400 });
  return NextResponse.json({ data: result.date, calendar: result.calendar });
}

/** DELETE /api/performance-dates/:id (also removes the Google Agenda event) */
export async function DELETE(_request: Request, { params }: Params) {
  const { id } = await params;
  const supabase = await createClient();
  const userId = await getUserId(supabase);
  if (!userId) return NextResponse.json({ error: 'Non autorisé' }, { status: 401 });

  const result = await deletePerformanceDate(supabase, userId, id);
  if ('error' in result) return NextResponse.json({ error: result.error }, { status: 404 });
  return NextResponse.json({ ok: true, calendar: result.calendar });
}
