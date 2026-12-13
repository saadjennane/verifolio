import { describe, it, expect, vi, beforeEach } from 'vitest';

const sendEmailMock = vi.fn();
vi.mock('@/lib/pdf/generator', () => ({ generatePDF: vi.fn().mockResolvedValue(Buffer.from('%PDF')) }));
vi.mock('@/lib/email/sender', async (orig) => ({
  ...(await orig<typeof import('@/lib/email/sender')>()),
  sendEmail: (...a: unknown[]) => sendEmailMock(...a),
}));

import { sendDocumentEmail, parseRecipients, invalidRecipients } from '@/lib/email/agentEmail';

/** Records every update per table */
function db(doc: Record<string, unknown> | null) {
  const updates: { table: string; values: Record<string, unknown> }[] = [];
  const chain = (table: string) => {
    const q: Record<string, unknown> = {};
    q.select = () => q;
    q.eq = () => q;
    q.insert = () => q;
    q.maybeSingle = async () => {
      if (table === 'companies') return { data: { display_name: 'AS Media Group' } };
      if (table === 'outbound_messages') return { data: { id: 'out-1' } };
      return { data: doc };
    };
    q.update = (values: Record<string, unknown>) => {
      updates.push({ table, values });
      return q;
    };
    return q;
  };
  return { supabase: { from: chain } as never, updates };
}

describe('agent e-mail', () => {
  beforeEach(() => sendEmailMock.mockReset());

  it('parses and validates recipients', () => {
    expect(parseRecipients('a@b.ma, c@d.ma;')).toEqual(['a@b.ma', 'c@d.ma']);
    expect(invalidRecipients(['a@b.ma', 'nope'])).toEqual(['nope']);
  });

  it('sends the invoice with its PDF and marks it envoyee', async () => {
    sendEmailMock.mockResolvedValueOnce({ success: true, via: 'gmail', from: 'me@gmail.com', messageId: 'm1' });
    const { supabase, updates } = db({ id: 'inv-1', numero: 'FA009/26', client_id: 'c1', status: 'brouillon' });
    const res = await sendDocumentEmail({
      supabase,
      userId: 'user-1',
      docType: 'invoice',
      documentId: 'inv-1',
      to: ['client@ex.ma'],
      subject: 'Facture FA009/26',
      body: 'Bonjour,\n\nCi-joint la facture.',
    });
    expect(res.success).toBe(true);
    expect(res.message).toContain('depuis me@gmail.com');
    const sent = sendEmailMock.mock.calls[0][0];
    expect(sent.account).toEqual({ supabase, userId: 'user-1' });
    expect(sent.attachments[0]).toMatchObject({ filename: 'FA009-26.pdf', contentType: 'application/pdf' });
    expect(updates).toContainEqual({ table: 'invoices', values: { status: 'envoyee' } });
  });

  it('does not change the status when sending fails', async () => {
    sendEmailMock.mockResolvedValueOnce({ success: false, via: 'gmail', error: 'Gmail a refusé' });
    const { supabase, updates } = db({ id: 'q-1', numero: 'DE016/26', client_id: 'c1', status: 'brouillon' });
    const res = await sendDocumentEmail({ supabase, userId: 'u', docType: 'quote', documentId: 'q-1', to: ['a@b.ma'] });
    expect(res.success).toBe(false);
    expect(updates.find((u) => u.table === 'quotes')).toBeUndefined();
  });
});
