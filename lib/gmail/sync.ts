import type Anthropic from '@anthropic-ai/sdk';
import type { SupabaseClient } from '@supabase/supabase-js';
import { getGoogleConnection, hasScope, GMAIL_READ_SCOPE } from '@/lib/google/oauth';
import { listMessageIds, getMessage, parseGmailMessage, type ParsedEmail } from '@/lib/gmail/inbox';
import { triageBatch, TRIAGE_BATCH_SIZE, type TriageItem } from '@/lib/gmail/triage';

export const SYNC_MIN_INTERVAL_MS = 10 * 60 * 1000;
const MAX_NEW_PER_SYNC = 20;
const FETCH_CONCURRENCY = 5;
const BASE_QUERY = 'in:inbox -from:me -category:promotions -category:social -category:forums';

export type SyncOutcome =
  | { status: 'not_connected' }
  | { status: 'skipped'; lastSyncedAt: string }
  | { status: 'synced'; fetched: number; triaged: number; costUsd: number }
  | { status: 'error'; error: string };

async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]);
    }
  });
  await Promise.all(workers);
  return out;
}

/** Map sender addresses to client ids (client e-mail or one of its contacts) */
export async function matchClients(
  supabase: SupabaseClient,
  userId: string,
  emails: string[]
): Promise<Map<string, { id: string; nom: string }>> {
  const result = new Map<string, { id: string; nom: string }>();
  const wanted = [...new Set(emails.map((e) => e.toLowerCase()))];
  if (wanted.length === 0) return result;

  const { data: clients } = await supabase
    .from('clients')
    .select('id, nom, email')
    .eq('user_id', userId)
    .not('email', 'is', null);
  const wantedSet = new Set(wanted);
  for (const c of clients ?? []) {
    const email = String(c.email ?? '').trim().toLowerCase();
    if (wantedSet.has(email)) result.set(email, { id: c.id, nom: c.nom });
  }

  const { data: contacts } = await supabase
    .from('contacts')
    .select('email, client_contacts(client:clients(id, nom))')
    .eq('user_id', userId)
    .not('email', 'is', null);
  for (const contact of (contacts ?? []) as unknown as {
    email: string | null;
    client_contacts: { client: { id: string; nom: string } | null }[] | null;
  }[]) {
    const email = contact.email?.trim().toLowerCase();
    const client = contact.client_contacts?.find((cc) => cc.client)?.client;
    if (email && wantedSet.has(email) && client && !result.has(email)) result.set(email, client);
  }
  return result;
}

/**
 * Reads new inbox e-mails, triages them and stores them in inbox_messages.
 * Runs at most every 10 minutes unless forced.
 */
export async function syncInbox(params: {
  supabase: SupabaseClient;
  userId: string;
  anthropic: Anthropic | null;
  force?: boolean;
  now?: number;
}): Promise<SyncOutcome> {
  const { supabase, userId, anthropic } = params;
  const now = params.now ?? Date.now();

  const connection = await getGoogleConnection(supabase, userId);
  if (!connection || !hasScope(connection.scope, GMAIL_READ_SCOPE)) {
    return { status: 'not_connected' };
  }

  const { data: state } = await supabase
    .from('gmail_sync_state')
    .select('last_synced_at')
    .eq('user_id', userId)
    .maybeSingle();
  const last = state?.last_synced_at ? new Date(state.last_synced_at).getTime() : null;
  if (!params.force && last && now - last < SYNC_MIN_INTERVAL_MS) {
    return { status: 'skipped', lastSyncedAt: state!.last_synced_at };
  }

  try {
    const query = `${BASE_QUERY} newer_than:${last ? '2d' : '7d'}`;
    const ids = await listMessageIds(connection.accessToken, query, 50);

    const { data: existing } = ids.length
      ? await supabase.from('inbox_messages').select('gmail_id').eq('user_id', userId).in('gmail_id', ids)
      : { data: [] as { gmail_id: string }[] };
    const known = new Set((existing ?? []).map((r) => r.gmail_id));
    const newIds = ids.filter((id) => !known.has(id)).slice(0, MAX_NEW_PER_SYNC);

    const parsed: ParsedEmail[] = await mapLimit(newIds, FETCH_CONCURRENCY, async (id) =>
      parseGmailMessage(await getMessage(connection.accessToken, id))
    );

    const clients = await matchClients(supabase, userId, parsed.map((p) => p.fromEmail));

    const triage = new Map<string, TriageItem>();
    let costUsd = 0;
    if (anthropic) {
      for (let i = 0; i < parsed.length; i += TRIAGE_BATCH_SIZE) {
        const batch = parsed.slice(i, i + TRIAGE_BATCH_SIZE);
        try {
          const res = await triageBatch(
            anthropic,
            batch.map((p) => ({ ...p, clientName: clients.get(p.fromEmail)?.nom ?? null }))
          );
          costUsd += res.costUsd;
          for (const item of res.items) triage.set(item.gmail_id, item);
        } catch (error) {
          // Keep the e-mails untriaged; the next sync does not retry them
          console.error('[Gmail sync] Triage failed:', error);
        }
      }
    }

    if (parsed.length) {
      const rows = parsed.map((p) => {
        const t = triage.get(p.gmailId);
        return {
          user_id: userId,
          gmail_id: p.gmailId,
          thread_id: p.threadId,
          rfc_message_id: p.rfcMessageId,
          references_header: p.references,
          from_email: p.fromEmail,
          from_name: p.fromName,
          subject: p.subject,
          snippet: p.snippet,
          body_excerpt: p.body,
          received_at: p.receivedAt,
          client_id: clients.get(p.fromEmail)?.id ?? null,
          ...(t
            ? {
                category: t.category,
                priority: t.priority,
                needs_reply: t.needs_reply,
                summary: t.summary,
                suggested_action: t.suggested_action,
                triaged_at: new Date(now).toISOString(),
              }
            : {}),
        };
      });
      const { error } = await supabase
        .from('inbox_messages')
        .upsert(rows, { onConflict: 'user_id,gmail_id', ignoreDuplicates: true });
      if (error) throw new Error(error.message);
    }

    await supabase
      .from('gmail_sync_state')
      .upsert({ user_id: userId, last_synced_at: new Date(now).toISOString(), last_error: null });

    return { status: 'synced', fetched: parsed.length, triaged: triage.size, costUsd };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error('[Gmail sync] Failed:', message);
    await supabase
      .from('gmail_sync_state')
      .upsert({ user_id: userId, last_synced_at: state?.last_synced_at ?? null, last_error: message });
    return { status: 'error', error: message };
  }
}
