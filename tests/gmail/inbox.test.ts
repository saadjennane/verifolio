import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { parseGmailMessage, stripQuotedReply, parseFromHeader, htmlToText } from '@/lib/gmail/inbox';
import { triageBatch } from '@/lib/gmail/triage';
import { syncInbox } from '@/lib/gmail/sync';
import { buildMimeMessage } from '@/lib/email/gmail';
import { GMAIL_READ_SCOPE } from '@/lib/google/oauth';
import { fakeSupabase } from '../helpers/fakeSupabase';

const b64 = (s: string) => Buffer.from(s).toString('base64url');

const gmailMessage = (id: string, from: string, text: string, extra: Record<string, unknown> = {}) => ({
  id,
  threadId: `t-${id}`,
  snippet: text.slice(0, 40),
  internalDate: String(Date.parse('2026-12-12T10:00:00Z')),
  payload: {
    mimeType: 'multipart/mixed',
    headers: [
      { name: 'From', value: from },
      { name: 'Subject', value: 'Spectacle du 20 décembre' },
      { name: 'Message-ID', value: `<${id}@mail.gmail.com>` },
    ],
    parts: [
      {
        mimeType: 'multipart/alternative',
        parts: [
          { mimeType: 'text/plain', body: { data: b64(text) } },
          { mimeType: 'text/html', body: { data: b64(`<p>${text}</p>`) } },
        ],
      },
      { mimeType: 'application/pdf', filename: 'brief.pdf', body: { size: 10 } },
    ],
    ...extra,
  },
});

describe('Gmail parsing', () => {
  it('parses sender, subject, plain body and attachments', () => {
    const p = parseGmailMessage(
      gmailMessage('m1', '"Karim B." <Karim@UM6P.ma>', 'Bonjour,\nÊtes-vous dispo ?\n\nLe 11 déc. 2026, AS a écrit :\n> ancien')
    );
    expect(p).toMatchObject({
      gmailId: 'm1',
      threadId: 't-m1',
      fromEmail: 'karim@um6p.ma',
      fromName: 'Karim B.',
      subject: 'Spectacle du 20 décembre',
      rfcMessageId: '<m1@mail.gmail.com>',
      body: 'Bonjour,\nÊtes-vous dispo ?',
      hasAttachments: true,
      receivedAt: '2026-12-12T10:00:00.000Z',
    });
  });

  it('falls back to HTML and keeps "De :" lines without an address', () => {
    expect(htmlToText('<p>Bonjour&nbsp;!</p><br>Merci')).toBe('Bonjour !\n\nMerci');
    expect(stripQuotedReply('Horaires\nDe : 10h à 12h\nMerci')).toBe('Horaires\nDe : 10h à 12h\nMerci');
    expect(stripQuotedReply('Ok\nDe : Karim <k@x.ma>\nEnvoyé : lundi')).toBe('Ok');
    expect(parseFromHeader('k@x.ma')).toEqual({ name: null, email: 'k@x.ma' });
  });

  it('adds threading headers to replies', () => {
    const mime = buildMimeMessage({
      from: 'me@gmail.com',
      to: ['k@x.ma'],
      subject: 'Re: Spectacle',
      html: 'x',
      inReplyTo: '<m1@mail.gmail.com>',
      references: '<m0@mail.gmail.com>',
    });
    expect(mime).toContain('In-Reply-To: <m1@mail.gmail.com>');
    expect(mime).toContain('References: <m0@mail.gmail.com> <m1@mail.gmail.com>');
  });
});

describe('triage', () => {
  it('keeps only items for e-mails that were sent', async () => {
    const parse = vi.fn().mockResolvedValue({
      usage: { input_tokens: 900, output_tokens: 120 },
      parsed_output: {
        items: [
          { gmail_id: 'm1', category: 'quote_request', priority: 'high', needs_reply: true, summary: 's', suggested_action: 'Préparer un devis' },
          { gmail_id: 'invented', category: 'other', priority: 'low', needs_reply: false, summary: '', suggested_action: 'Aucune' },
        ],
      },
    });
    const res = await triageBatch({ messages: { parse } } as never, [
      { gmailId: 'm1', fromEmail: 'k@x.ma', fromName: null, subject: 's', body: 'b', receivedAt: 'now', clientName: 'UM6P', hasAttachments: false },
    ]);
    expect(res.items.map((i) => i.gmail_id)).toEqual(['m1']);
    const request = parse.mock.calls[0][0];
    expect(request.model).toBe('claude-haiku-5-5');
    expect(request.output_config.format).toBeDefined();
    expect(request.messages[0].content).toContain('client connu : UM6P');
  });
});

describe('syncInbox', () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  const tokenRow = {
    access_token: 'tok',
    refresh_token: 'r',
    expires_at: new Date(Date.now() + 3600_000).toISOString(),
    scope: `openid ${GMAIL_READ_SCOPE}`,
  };

  it('is skipped within 10 minutes of the last sync', async () => {
    const { supabase } = fakeSupabase((c) =>
      c.table === 'google_calendar_tokens'
        ? { data: tokenRow }
        : c.table === 'gmail_sync_state'
        ? { data: { last_synced_at: new Date(Date.now() - 60_000).toISOString() } }
        : { data: null }
    );
    const res = await syncInbox({ supabase, userId: 'u1', anthropic: null });
    expect(res.status).toBe('skipped');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('reports not_connected without the Gmail read scope', async () => {
    const { supabase } = fakeSupabase((c) =>
      c.table === 'google_calendar_tokens' ? { data: { ...tokenRow, scope: 'openid' } } : { data: null }
    );
    expect((await syncInbox({ supabase, userId: 'u1', anthropic: null })).status).toBe('not_connected');
  });

  it('fetches only new e-mails, matches clients case-insensitively and stores the triage', async () => {
    const { supabase, calls } = fakeSupabase((c) => {
      if (c.table === 'google_calendar_tokens') return { data: tokenRow };
      if (c.table === 'gmail_sync_state' && c.op === 'select') return { data: null };
      if (c.table === 'inbox_messages' && c.op === 'select') return { data: [{ gmail_id: 'old' }] };
      if (c.table === 'clients') return { data: [{ id: 'c-um6p', nom: 'UM6P', email: 'Karim@UM6P.ma' }] };
      if (c.table === 'contacts') return { data: [] };
      return { data: null };
    });
    fetchMock.mockImplementation(async (url: string) => {
      if (url.includes('/messages?')) {
        expect(decodeURIComponent(url)).toContain('newer_than:7d');
        return new Response(JSON.stringify({ messages: [{ id: 'old' }, { id: 'm1' }] }));
      }
      return new Response(JSON.stringify(gmailMessage('m1', 'Karim <karim@um6p.ma>', 'Pouvez-vous nous envoyer un devis ?')));
    });
    const parse = vi.fn().mockResolvedValue({
      usage: { input_tokens: 500, output_tokens: 80 },
      parsed_output: {
        items: [{ gmail_id: 'm1', category: 'quote_request', priority: 'high', needs_reply: true, summary: 'UM6P demande un devis', suggested_action: 'Préparer un devis' }],
      },
    });

    const res = await syncInbox({ supabase, userId: 'u1', anthropic: { messages: { parse } } as never });
    expect(res).toMatchObject({ status: 'synced', fetched: 1, triaged: 1 });
    expect(fetchMock).toHaveBeenCalledTimes(2); // list + one new message

    const upsert = calls.find((c) => c.table === 'inbox_messages' && c.op === 'upsert')!;
    expect(upsert.values[0]).toMatchObject({
      gmail_id: 'm1',
      client_id: 'c-um6p',
      category: 'quote_request',
      needs_reply: true,
      rfc_message_id: '<m1@mail.gmail.com>',
    });
    expect(calls.some((c) => c.table === 'gmail_sync_state' && c.op === 'upsert')).toBe(true);
  });
});
