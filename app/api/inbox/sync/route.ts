import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getUserId } from '@/lib/supabase/auth-helper';
import { syncInbox } from '@/lib/gmail/sync';
import { getAnthropicClient } from '@/lib/llm/claude/client';

export const maxDuration = 120;

/** POST /api/inbox/sync : « Relever maintenant » (lecture seule, rien n'est envoyé) */
export async function POST() {
  const supabase = await createClient();
  const userId = await getUserId(supabase);
  if (!userId) return NextResponse.json({ error: 'Non authentifié' }, { status: 401 });

  const outcome = await syncInbox({ supabase, userId, anthropic: getAnthropicClient(), force: true });
  const status = outcome.status === 'error' ? 502 : 200;
  return NextResponse.json(outcome, { status });
}
