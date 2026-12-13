import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { isCronAuthorized } from '@/lib/cron/auth';
import { syncInbox } from '@/lib/gmail/sync';
import { getAnthropicClient } from '@/lib/llm/claude/client';
import { hasScope, GMAIL_READ_SCOPE } from '@/lib/google/oauth';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

/**
 * GET /api/cron/gmail-sync
 * Scheduled Gmail fetch for every user who connected Gmail with the read scope.
 * Protected by `Authorization: Bearer <CRON_SECRET>` (sent automatically by
 * Vercel Cron, and by the local 30-minute trigger). Read-only: never sends.
 */
export async function GET(request: Request) {
  if (!isCronAuthorized(request)) {
    return NextResponse.json({ error: 'Non autorisé' }, { status: 401 });
  }

  let supabase;
  try {
    supabase = createAdminClient();
  } catch (error) {
    return NextResponse.json({ error: (error as Error).message }, { status: 500 });
  }

  const { data: tokens, error } = await supabase.from('google_calendar_tokens').select('user_id, scope');
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const anthropic = getAnthropicClient();
  const results: { user: string; status: string; fetched?: number; fromClients?: number; costUsd?: number; error?: string }[] = [];
  for (const t of (tokens ?? []).filter((t) => hasScope(t.scope, GMAIL_READ_SCOPE))) {
    const outcome = await syncInbox({ supabase, userId: t.user_id, anthropic, force: true });
    results.push({
      user: String(t.user_id).slice(0, 8),
      status: outcome.status,
      ...(outcome.status === 'synced'
        ? { fetched: outcome.fetched, fromClients: outcome.fromClients, costUsd: Number(outcome.costUsd.toFixed(4)) }
        : {}),
      ...(outcome.status === 'error' ? { error: outcome.error } : {}),
    });
  }
  console.log('[cron/gmail-sync]', JSON.stringify(results));
  return NextResponse.json({ ok: true, users: results.length, results });
}
