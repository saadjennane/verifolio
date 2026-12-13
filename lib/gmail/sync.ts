import type Anthropic from '@anthropic-ai/sdk';
import type { SupabaseClient } from '@supabase/supabase-js';
import { getGoogleConnection, hasScope, GMAIL_READ_SCOPE } from '@/lib/google/oauth';
import {
  listMessageIds,
  listAddedSince,
  getMailboxHistoryId,
  getMessage,
  getMessageMetadata,
  parseGmailMessage,
  isInboxCandidate,
  type ParsedEmail,
} from '@/lib/gmail/inbox';
import { triageBatch, TRIAGE_BATCH_SIZE, type TriageItem } from '@/lib/gmail/triage';

/** Lazy syncs (opening the app) run at most this often; forced syncs always run */
export const SYNC_MIN_INTERVAL_MS = 10 * 60 * 1000;
/** Upper bound of messages examined per run (headers only) */
const MAX_IDS_PER_SYNC = 200;
const FETCH_CONCURRENCY = 5;
const INITIAL_QUERY = 'in:inbox -from:me -category:promotions -category:social -category:forums newer_than:7d';
const INITIAL_MAX = 50;

const OPEN_DEAL_STATUSES = ['new', 'draft', 'sent'];
const OPEN_MISSION_STATUSES = ['in_progress', 'delivered', 'to_invoice'];

export type SyncOutcome =
  | { status: 'not_connected' }
  | { status: 'skipped'; lastSyncedAt: string }
  | {
      status: 'synced';
      mode: 'history' | 'initial';
      /** New inbox e-mails stored */
      fetched: number;
      /** Of which, from known clients */
      fromClients: number;
      triaged: number;
      costUsd: number;
    }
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

export interface ProjectLink {
  deal_id: string | null;
  mission_id: string | null;
}

/**
 * Deal or mission of each e-mail from a known client:
 * 1. the thread already belongs to one (earlier e-mail, or a document sent from Verifolio);
 * 2. otherwise the client's only open mission and/or only open deal.
 */
export async function linkProjects(
  supabase: SupabaseClient,
  userId: string,
  emails: { gmailId: string; threadId: string; clientId: string }[]
): Promise<Map<string, ProjectLink>> {
  const result = new Map<string, ProjectLink>();
  if (emails.length === 0) return result;
  const threads = [...new Set(emails.map((e) => e.threadId))];

  const byThread = new Map<string, ProjectLink>();
  const { data: earlier } = await supabase
    .from('inbox_messages')
    .select('thread_id, deal_id, mission_id')
    .eq('user_id', userId)
    .in('thread_id', threads)
    .or('deal_id.not.is.null,mission_id.not.is.null');
  for (const r of (earlier ?? []) as { thread_id: string; deal_id: string | null; mission_id: string | null }[]) {
    if (!byThread.has(r.thread_id)) byThread.set(r.thread_id, { deal_id: r.deal_id, mission_id: r.mission_id });
  }

  const { data: sent } = await supabase
    .from('outbound_messages')
    .select('gmail_thread_id, entity_type, entity_id')
    .eq('user_id', userId)
    .in('gmail_thread_id', threads);
  for (const r of (sent ?? []) as { gmail_thread_id: string; entity_type: string; entity_id: string }[]) {
    if (byThread.has(r.gmail_thread_id)) continue;
    if (r.entity_type === 'deal') byThread.set(r.gmail_thread_id, { deal_id: r.entity_id, mission_id: null });
    if (r.entity_type === 'mission') byThread.set(r.gmail_thread_id, { deal_id: null, mission_id: r.entity_id });
  }

  const needClient = emails.filter((e) => !byThread.has(e.threadId));
  const byClient = new Map<string, ProjectLink>();
  if (needClient.length) {
    const wanted = [...new Set(needClient.map((e) => e.clientId))];
    const [{ data: deals }, { data: missions }] = await Promise.all([
      supabase
        .from('deals')
        .select('id, client_id')
        .eq('user_id', userId)
        .in('client_id', wanted)
        .in('status', OPEN_DEAL_STATUSES)
        .is('deleted_at', null),
      supabase
        .from('missions')
        .select('id, client_id')
        .eq('user_id', userId)
        .in('client_id', wanted)
        .in('status', OPEN_MISSION_STATUSES)
        .is('deleted_at', null),
    ]);
    const only = (rows: { id: string; client_id: string }[] | null, clientId: string) => {
      const matches = (rows ?? []).filter((r) => r.client_id === clientId);
      return matches.length === 1 ? matches[0].id : null;
    };
    for (const clientId of wanted) {
      byClient.set(clientId, { deal_id: only(deals, clientId), mission_id: only(missions, clientId) });
    }
  }

  for (const e of emails) {
    const link = byThread.get(e.threadId) ?? byClient.get(e.clientId);
    if (link && (link.deal_id || link.mission_id)) result.set(e.gmailId, link);
  }
  return result;
}

/**
 * Reads new inbox e-mails (read-only) and stores them in inbox_messages.
 *
 * - Incremental: resumes from the stored Gmail historyId; the first run, or a
 *   run after the history expired, reads the last 7 days instead.
 * - Only e-mails from known clients (client or contact address) are read in
 *   full, linked to a deal or mission, summarised by the AI, and given a
 *   suggested action and a draft reply. Others are stored with their headers
 *   and Gmail snippet only, without any AI call.
 * - Nothing is ever sent from here.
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
  const token = connection.accessToken;

  const { data: state } = await supabase
    .from('gmail_sync_state')
    .select('last_synced_at, history_id')
    .eq('user_id', userId)
    .maybeSingle();
  const last = state?.last_synced_at ? new Date(state.last_synced_at).getTime() : null;
  if (!params.force && last && now - last < SYNC_MIN_INTERVAL_MS) {
    return { status: 'skipped', lastSyncedAt: state!.last_synced_at };
  }

  try {
    // 1. Which messages are new
    let mode: 'history' | 'initial' = 'initial';
    let ids: string[] = [];
    let nextHistoryId: string;
    const history = state?.history_id ? await listAddedSince(token, state.history_id) : 'expired';
    if (history !== 'expired') {
      mode = 'history';
      ids = history.ids.slice(-MAX_IDS_PER_SYNC);
      nextHistoryId = history.historyId;
    } else {
      // Read the mailbox position first so nothing arriving meanwhile is missed
      nextHistoryId = await getMailboxHistoryId(token);
      ids = await listMessageIds(token, INITIAL_QUERY, INITIAL_MAX);
    }

    const { data: existing } = ids.length
      ? await supabase.from('inbox_messages').select('gmail_id').eq('user_id', userId).in('gmail_id', ids)
      : { data: [] as { gmail_id: string }[] };
    const known = new Set((existing ?? []).map((r) => r.gmail_id));
    const newIds = ids.filter((id) => !known.has(id));

    // 2. Headers only, to identify the sender
    const metas = await mapLimit(newIds, FETCH_CONCURRENCY, (id) => getMessageMetadata(token, id));
    const candidates = metas.filter(isInboxCandidate).map(parseGmailMessage);
    const clients = await matchClients(supabase, userId, candidates.map((p) => p.fromEmail));

    // 3. Full body only for known clients
    const fromClients = candidates.filter((p) => clients.has(p.fromEmail));
    const full = new Map<string, ParsedEmail>();
    await mapLimit(fromClients, FETCH_CONCURRENCY, async (p) => {
      full.set(p.gmailId, parseGmailMessage(await getMessage(token, p.gmailId)));
    });

    const links = await linkProjects(
      supabase,
      userId,
      fromClients.map((p) => ({ gmailId: p.gmailId, threadId: p.threadId, clientId: clients.get(p.fromEmail)!.id }))
    );

    // 4. AI only for new e-mails from known clients
    const triage = new Map<string, TriageItem>();
    let costUsd = 0;
    if (anthropic) {
      const toTriage = fromClients.map((p) => full.get(p.gmailId) ?? p);
      for (let i = 0; i < toTriage.length; i += TRIAGE_BATCH_SIZE) {
        const batch = toTriage.slice(i, i + TRIAGE_BATCH_SIZE);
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

    // 5. Store
    if (candidates.length) {
      const rows = candidates.map((meta) => {
        const client = clients.get(meta.fromEmail);
        const p = full.get(meta.gmailId) ?? meta;
        const t = triage.get(p.gmailId);
        const link = links.get(p.gmailId);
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
          body_excerpt: client ? p.body : null,
          received_at: p.receivedAt,
          client_id: client?.id ?? null,
          deal_id: link?.deal_id ?? null,
          mission_id: link?.mission_id ?? null,
          ...(t
            ? {
                category: t.category,
                priority: t.priority,
                needs_reply: t.needs_reply,
                summary: t.summary,
                suggested_action: t.suggested_action,
                draft_reply: t.needs_reply && t.draft_reply.trim() ? t.draft_reply.trim() : null,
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

    await supabase.from('gmail_sync_state').upsert({
      user_id: userId,
      history_id: nextHistoryId,
      last_synced_at: new Date(now).toISOString(),
      last_error: null,
    });

    return {
      status: 'synced',
      mode,
      fetched: candidates.length,
      fromClients: fromClients.length,
      triaged: triage.size,
      costUsd,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error('[Gmail sync] Failed:', message);
    await supabase.from('gmail_sync_state').upsert({
      user_id: userId,
      last_synced_at: state?.last_synced_at ?? null,
      history_id: state?.history_id ?? null,
      last_error: message,
    });
    return { status: 'error', error: message };
  }
}
