import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fakeSupabase } from '../helpers/fakeSupabase';

const sendCustomEmailMock = vi.fn();
vi.mock('@/lib/email/agentEmail', async (orig) => ({
  ...(await orig<typeof import('@/lib/email/agentEmail')>()),
  sendCustomEmail: (...a: unknown[]) => sendCustomEmailMock(...a),
}));
vi.mock('@/lib/gmail/sync', () => ({ syncInbox: vi.fn().mockResolvedValue({ status: 'skipped' }) }));
vi.mock('@/lib/llm/claude/client', () => ({ getAnthropicClient: () => null }));

import { replyEmail, listInbox, markEmailHandled } from '@/lib/gmail/tools';

const emailRow = {
  id: 'e1',
  from_email: 'karim@um6p.ma',
  subject: 'Spectacle du 20 décembre',
  thread_id: 't-m1',
  rfc_message_id: '<m1@mail.gmail.com>',
  references_header: null,
  client_id: 'c1',
  client: { id: 'c1', nom: 'UM6P' },
};

describe('inbox tools', () => {
  beforeEach(() => sendCustomEmailMock.mockReset());

  it('replies in the same thread and marks the e-mail handled', async () => {
    sendCustomEmailMock.mockResolvedValueOnce({ success: true, message: 'Envoyé' });
    const { supabase, calls } = fakeSupabase((c) => (c.single ? { data: emailRow } : { data: [{ id: 'e1' }] }));
    const res = await replyEmail(supabase, 'u1', { email_id: 'e1', to: 'karim@um6p.ma', body: 'Bonjour Karim, oui.' });
    expect(res.success).toBe(true);
    expect(sendCustomEmailMock.mock.calls[0][0]).toMatchObject({
      to: ['karim@um6p.ma'],
      subject: 'Re: Spectacle du 20 décembre',
      thread: { threadId: 't-m1', inReplyTo: '<m1@mail.gmail.com>', references: null },
    });
    expect(calls.find((c) => c.op === 'update')?.values).toMatchObject({ status: 'handled' });
  });

  it('does not mark handled when sending fails, and rejects bad addresses', async () => {
    sendCustomEmailMock.mockResolvedValueOnce({ success: false, message: 'Échec' });
    const { supabase, calls } = fakeSupabase(() => ({ data: emailRow }));
    expect((await replyEmail(supabase, 'u1', { email_id: 'e1', body: 'x' })).success).toBe(false);
    expect(calls.some((c) => c.op === 'update')).toBe(false);
    expect((await replyEmail(supabase, 'u1', { email_id: 'e1', to: 'pas-une-adresse', body: 'x' })).message).toContain('Adresse invalide');
  });

  it('lists e-mails waiting for a reply with their ids and client', async () => {
    const { supabase, calls } = fakeSupabase(() => ({
      data: [{ ...emailRow, from_name: 'Karim', summary: 'Demande de devis', suggested_action: 'Préparer un devis', category: 'quote_request', priority: 'high', needs_reply: true, received_at: '2026-12-12T10:00:00Z', status: 'new' }],
    }));
    const res = await listInbox(supabase, 'u1', {});
    expect(res.message).toContain('[email_id: e1] [URGENT]');
    expect(res.message).toContain('client UM6P');
    expect(calls[0].filters).toContainEqual(['eq', 'needs_reply', true]);
  });

  it('marks several e-mails as ignored', async () => {
    const { supabase, calls } = fakeSupabase(() => ({ data: [{ id: 'a' }, { id: 'b' }] }));
    const res = await markEmailHandled(supabase, 'u1', { email_ids: ['a', 'b'], status: 'ignored' });
    expect(res.message).toBe('2 e-mail(s) marqué(s) comme ignoré(s).');
    expect(calls[0].values).toMatchObject({ status: 'ignored' });
  });
});
