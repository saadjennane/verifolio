import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getUserId } from '@/lib/supabase/auth-helper';
import { replyEmail } from '@/lib/gmail/tools';

/**
 * POST /api/inbox/:id/reply { body }
 * Sends the reply the user has just read, edited and validated, in the same
 * Gmail thread. The AI never calls this route.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const userId = await getUserId(supabase);
  if (!userId) return NextResponse.json({ error: 'Non authentifié' }, { status: 401 });

  const payload = (await request.json().catch(() => null)) as { body?: unknown } | null;
  const body = typeof payload?.body === 'string' ? payload.body : '';
  const result = await replyEmail(supabase, userId, { email_id: id, body });
  return NextResponse.json(result, { status: result.success ? 200 : 400 });
}
