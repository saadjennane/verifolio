import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getUserId } from '@/lib/supabase/auth-helper';
import { saveSet } from '@/lib/performance/acts';

type Params = { params: Promise<{ id: string }> };

/** PUT /api/performance-dates/:id/acts { act_ids: string[] } : replaces the set, in this order */
export async function PUT(request: Request, { params }: Params) {
  const { id } = await params;
  const supabase = await createClient();
  const userId = await getUserId(supabase);
  if (!userId) return NextResponse.json({ error: 'Non autorisé' }, { status: 401 });
  const body = await request.json().catch(() => ({}));
  const result = await saveSet(supabase, userId, id, body.act_ids);
  if ('error' in result) return NextResponse.json({ error: result.error }, { status: 400 });
  return NextResponse.json({ data: result.acts });
}
