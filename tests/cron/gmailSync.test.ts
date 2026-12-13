import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { isCronAuthorized } from '@/lib/cron/auth';
import { GMAIL_READ_SCOPE } from '@/lib/google/oauth';
import { fakeSupabase } from '../helpers/fakeSupabase';

const syncInbox = vi.fn();
vi.mock('@/lib/gmail/sync', () => ({ syncInbox: (...a: unknown[]) => syncInbox(...a) }));
vi.mock('@/lib/llm/claude/client', () => ({ getAnthropicClient: () => null }));
const admin = fakeSupabase((c) =>
  c.table === 'google_calendar_tokens'
    ? { data: [{ user_id: 'user-aaaa-1', scope: `openid ${GMAIL_READ_SCOPE}` }, { user_id: 'user-bbbb-2', scope: 'openid' }] }
    : { data: null }
);
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => admin.supabase }));

import { GET } from '@/app/api/cron/gmail-sync/route';

const SECRET = 'a'.repeat(64);
const req = (auth?: string) =>
  new Request('http://localhost/api/cron/gmail-sync', auth ? { headers: { authorization: auth } } : {});

describe('cron secret', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('accepts only the exact bearer secret', () => {
    vi.stubEnv('CRON_SECRET', SECRET);
    expect(isCronAuthorized(req(`Bearer ${SECRET}`))).toBe(true);
    expect(isCronAuthorized(req(`Bearer ${SECRET}x`))).toBe(false);
    expect(isCronAuthorized(req('Bearer nope'))).toBe(false);
    expect(isCronAuthorized(req())).toBe(false);
  });

  it('refuses everything when CRON_SECRET is missing or too short', () => {
    vi.stubEnv('CRON_SECRET', '');
    expect(isCronAuthorized(req('Bearer '))).toBe(false);
    vi.stubEnv('CRON_SECRET', 'short');
    expect(isCronAuthorized(req('Bearer short'))).toBe(false);
  });
});

describe('GET /api/cron/gmail-sync', () => {
  beforeEach(() => {
    vi.stubEnv('CRON_SECRET', SECRET);
    syncInbox.mockReset();
  });
  afterEach(() => vi.unstubAllEnvs());

  it('returns 401 without the secret and syncs nothing', async () => {
    const res = await GET(req());
    expect(res.status).toBe(401);
    expect(syncInbox).not.toHaveBeenCalled();
  });

  it('syncs every user who granted the Gmail read scope, forced', async () => {
    syncInbox.mockResolvedValue({ status: 'synced', mode: 'history', fetched: 2, fromClients: 1, triaged: 1, costUsd: 0.0012 });
    const res = await GET(req(`Bearer ${SECRET}`));
    const json = await res.json();
    expect(res.status).toBe(200);
    expect(syncInbox).toHaveBeenCalledTimes(1);
    expect(syncInbox.mock.calls[0][0]).toMatchObject({ userId: 'user-aaaa-1', force: true });
    expect(json.results[0]).toMatchObject({ user: 'user-aaa', status: 'synced', fetched: 2 });
  });
});
