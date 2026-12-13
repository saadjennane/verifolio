import type { SupabaseClient } from '@supabase/supabase-js';
import { generatePDF } from '@/lib/pdf/generator';
import { sendEmail, generateEmailHTML, textToEmailHtml } from '@/lib/email/sender';
import { archivePdf } from '@/lib/storage/files';

const EMAIL_RE = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/;

/** Attachment name from a document number: "FA009/26" -> "FA009-26.pdf" */
export function pdfFilename(numero: string | null | undefined): string {
  const base = (numero || 'document').replace(/[\\/:*?"<>|]+/g, '-').trim();
  return `${base || 'document'}.pdf`;
}

export function parseRecipients(value: unknown): string[] {
  const list = Array.isArray(value) ? value : String(value ?? '').split(/[,;]/);
  return list.map((v) => String(v).trim()).filter(Boolean);
}

export function invalidRecipients(list: string[]): string[] {
  return list.filter((e) => !EMAIL_RE.test(e));
}

async function senderName(supabase: SupabaseClient, userId: string): Promise<string | undefined> {
  const { data } = await supabase
    .from('companies')
    .select('email_sender_name, display_name')
    .eq('user_id', userId)
    .maybeSingle();
  return data?.email_sender_name || data?.display_name || undefined;
}

function channelLabel(via: string | undefined, from: string | undefined): string {
  if (via === 'gmail') return ` depuis ${from}`;
  if (via === 'mock') return ' (simulation : Gmail non connecté, rien n’a été envoyé)';
  return '';
}

export interface SendResult {
  success: boolean;
  message: string;
  data?: Record<string, unknown>;
}

/** Sends a quote or invoice with its PDF, then marks it as sent. */
export async function sendDocumentEmail(params: {
  supabase: SupabaseClient;
  userId: string;
  docType: 'quote' | 'invoice';
  documentId: string;
  to: string[];
  subject?: string;
  body?: string;
}): Promise<SendResult> {
  const { supabase, userId, docType, documentId, to } = params;
  const table = docType === 'invoice' ? 'invoices' : 'quotes';

  const { data: doc } = await supabase
    .from(table)
    .select('id, numero, client_id, status')
    .eq('id', documentId)
    .eq('user_id', userId)
    .maybeSingle();
  if (!doc) return { success: false, message: 'Document non trouvé' };

  const name = await senderName(supabase, userId);
  const label = docType === 'invoice' ? 'Facture' : 'Devis';
  const subject = params.subject?.trim() || `${label} ${doc.numero}${name ? ` - ${name}` : ''}`;
  const html = params.body?.trim()
    ? textToEmailHtml(params.body)
    : generateEmailHTML(docType, doc.numero, name || '');

  const pdf = await generatePDF({ supabase, userId, type: docType, documentId });

  const { data: outbound } = await supabase
    .from('outbound_messages')
    .insert({
      user_id: userId,
      entity_type: 'client',
      entity_id: doc.client_id,
      doc_type: docType,
      document_id: documentId,
      recipient_emails: to,
      status: 'pending',
      subject,
      message: params.body || null,
    })
    .select('id')
    .maybeSingle();

  const result = await sendEmail({
    account: { supabase, userId },
    to: to.join(', '),
    subject,
    html,
    fromName: name,
    attachments: [{ filename: pdfFilename(doc.numero), content: pdf, contentType: 'application/pdf' }],
  });

  if (outbound) {
    await supabase
      .from('outbound_messages')
      .update({
        status: result.success ? 'sent' : 'failed',
        sent_at: result.success ? new Date().toISOString() : null,
        gmail_thread_id: result.threadId ?? null,
        error_message: result.success ? null : result.error || 'Erreur inconnue',
      })
      .eq('id', outbound.id);
  }

  if (!result.success) {
    return { success: false, message: `Échec de l’envoi : ${result.error || 'erreur inconnue'}` };
  }

  // Keep the exact PDF that was sent (private bucket "documents")
  await archivePdf(supabase, {
    userId,
    kind: docType === 'invoice' ? 'invoices' : 'quotes',
    documentId,
    filename: pdfFilename(doc.numero),
    pdf,
  });

  if (doc.status === 'brouillon') {
    await supabase
      .from(table)
      .update({ status: docType === 'invoice' ? 'envoyee' : 'envoye' })
      .eq('id', documentId)
      .eq('user_id', userId);
  }

  return {
    success: true,
    message: `${label} ${doc.numero} envoyé${docType === 'invoice' ? 'e' : ''} à ${to.join(', ')}${channelLabel(result.via, result.from)}.`,
    data: { numero: doc.numero, to, via: result.via, messageId: result.messageId },
  };
}

/** Free e-mail written by the agent (follow-up, reply, proposal...). */
export async function sendCustomEmail(params: {
  supabase: SupabaseClient;
  userId: string;
  to: string[];
  subject: string;
  body: string;
  attach?: { docType: 'quote' | 'invoice'; documentId: string };
  thread?: { threadId: string; inReplyTo?: string | null; references?: string | null };
}): Promise<SendResult> {
  const { supabase, userId, to, subject, body } = params;
  const name = await senderName(supabase, userId);

  const attachments = [];
  if (params.attach) {
    const table = params.attach.docType === 'invoice' ? 'invoices' : 'quotes';
    const { data: doc } = await supabase
      .from(table)
      .select('numero')
      .eq('id', params.attach.documentId)
      .eq('user_id', userId)
      .maybeSingle();
    if (!doc) return { success: false, message: 'Document à joindre non trouvé' };
    const pdf = await generatePDF({
      supabase,
      userId,
      type: params.attach.docType,
      documentId: params.attach.documentId,
    });
    attachments.push({ filename: pdfFilename(doc.numero), content: pdf, contentType: 'application/pdf' });
  }

  const result = await sendEmail({
    account: { supabase, userId },
    to: to.join(', '),
    subject,
    html: textToEmailHtml(body),
    fromName: name,
    attachments,
    thread: params.thread,
  });

  if (!result.success) {
    return { success: false, message: `Échec de l’envoi : ${result.error || 'erreur inconnue'}` };
  }
  return {
    success: true,
    message: `E-mail « ${subject} » envoyé à ${to.join(', ')}${channelLabel(result.via, result.from)}.`,
    data: { to, via: result.via, messageId: result.messageId },
  };
}
