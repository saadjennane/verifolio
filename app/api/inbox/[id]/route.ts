import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getUserId } from '@/lib/supabase/auth-helper';

/** PATCH /api/inbox/:id { status: 'handled' | 'ignored' | 'new' } */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const userId = await getUserId(supabase);
  if (!userId) return NextResponse.json({ error: 'Non authentifié' }, { status: 401 });

  const body = (await request.json().catch(() => null)) as { status?: string } | null;
  const status = body?.status;
  if (status !== 'handled' && status !== 'ignored' && status !== 'new') {
    return NextResponse.json({ error: 'Statut invalide' }, { status: 400 });
  }
  const { data, error } = await supabase
    .from('inbox_messages')
    .update({ status, handled_at: status === 'new' ? null : new Date().toISOString() })
    .eq('user_id', userId)
    .eq('id', id)
    .select('id')
    .maybeSingle();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!data) return NextResponse.json({ error: 'E-mail introuvable' }, { status: 404 });
  return NextResponse.json({ ok: true });
}
