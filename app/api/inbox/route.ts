import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getUserId } from '@/lib/supabase/auth-helper';

const ENTITY_COLUMN = { client: 'client_id', deal: 'deal_id', mission: 'mission_id' } as const;

/** GET /api/inbox?entity_type=client|deal|mission&entity_id=… : e-mails linked to a record */
export async function GET(request: Request) {
  const supabase = await createClient();
  const userId = await getUserId(supabase);
  if (!userId) return NextResponse.json({ error: 'Non authentifié' }, { status: 401 });

  const url = new URL(request.url);
  const type = url.searchParams.get('entity_type') as keyof typeof ENTITY_COLUMN | null;
  const id = url.searchParams.get('entity_id');
  if (!type || !(type in ENTITY_COLUMN) || !id) {
    return NextResponse.json({ error: 'entity_type et entity_id requis' }, { status: 400 });
  }

  const [{ data, error }, { data: state }] = await Promise.all([
    supabase
      .from('inbox_messages')
      .select('id, from_email, from_name, subject, snippet, summary, suggested_action, draft_reply, category, priority, needs_reply, received_at, status')
      .eq('user_id', userId)
      .eq(ENTITY_COLUMN[type], id)
      .order('received_at', { ascending: false })
      .limit(30),
    supabase.from('gmail_sync_state').select('last_synced_at, last_error').eq('user_id', userId).maybeSingle(),
  ]);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ messages: data ?? [], sync: state ?? null });
}
