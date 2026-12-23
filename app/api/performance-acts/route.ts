import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getUserId } from '@/lib/supabase/auth-helper';
import { createAct, listActs } from '@/lib/performance/acts';

/** GET /api/performance-acts : the act library */
export async function GET() {
  const supabase = await createClient();
  const userId = await getUserId(supabase);
  if (!userId) return NextResponse.json({ error: 'Non autorisé' }, { status: 401 });
  return NextResponse.json({ data: await listActs(supabase, userId) });
}

/** POST /api/performance-acts { name, duration_min?, note? } */
export async function POST(request: Request) {
  const supabase = await createClient();
  const userId = await getUserId(supabase);
  if (!userId) return NextResponse.json({ error: 'Non autorisé' }, { status: 401 });
  const body = await request.json().catch(() => ({}));
  const result = await createAct(supabase, userId, body);
  if ('error' in result) return NextResponse.json({ error: result.error }, { status: 400 });
  return NextResponse.json({ data: result.act }, { status: 201 });
}
