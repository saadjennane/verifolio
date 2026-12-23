import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getUserId } from '@/lib/supabase/auth-helper';
import { removeAct, updateAct } from '@/lib/performance/acts';

type Params = { params: Promise<{ id: string }> };

/** PATCH /api/performance-acts/:id { name, duration_min?, note? } */
export async function PATCH(request: Request, { params }: Params) {
  const { id } = await params;
  const supabase = await createClient();
  const userId = await getUserId(supabase);
  if (!userId) return NextResponse.json({ error: 'Non autorisé' }, { status: 401 });
  const body = await request.json().catch(() => ({}));
  const result = await updateAct(supabase, userId, id, body);
  if ('error' in result) return NextResponse.json({ error: result.error }, { status: 400 });
  return NextResponse.json({ data: result.act });
}

/** DELETE /api/performance-acts/:id (archived instead when a set uses it) */
export async function DELETE(_request: Request, { params }: Params) {
  const { id } = await params;
  const supabase = await createClient();
  const userId = await getUserId(supabase);
  if (!userId) return NextResponse.json({ error: 'Non autorisé' }, { status: 401 });
  const result = await removeAct(supabase, userId, id);
  if ('error' in result) return NextResponse.json({ error: result.error }, { status: 404 });
  return NextResponse.json({ ok: true, archived: result.archived });
}
