import type { SupabaseClient } from '@supabase/supabase-js';
import { getGoogleConnection, hasScope, GMAIL_SEND_SCOPE } from '@/lib/google/oauth';
import { buildMimeMessage, formatAddress, getGmailAddress, sendGmailMessage } from '@/lib/email/gmail';

interface SendEmailOptions {
  to: string;
  subject: string;
  html: string;
  /** Freelancer name for the "from" display name */
  fromName?: string;
  /** Freelancer email for reply-to */
  replyTo?: string;
  attachments?: {
    filename: string;
    content: Buffer;
    contentType: string;
  }[];
  /**
   * Sending account: the e-mail leaves from the user's own Gmail address.
   * Without it (or without a Gmail connection) nothing is sent in production.
   */
  account?: { supabase: SupabaseClient; userId: string };
  /** Reply in an existing Gmail conversation */
  thread?: { threadId: string; inReplyTo?: string | null; references?: string | null };
}

interface SendEmailResult {
  success: boolean;
  messageId?: string;
  /** Gmail thread of the sent message */
  threadId?: string;
  error?: string;
  /** Which channel sent the e-mail */
  via?: 'gmail' | 'mock';
  /** Sender address when sent from Gmail */
  from?: string;
}

/**
 * Sends an e-mail from the user's Gmail account (display name = fromName).
 * In development, without Gmail, the e-mail is only logged (mock).
 */
export async function sendEmail(options: SendEmailOptions): Promise<SendEmailResult> {
  if (options.account) {
    const connection = await getGoogleConnection(options.account.supabase, options.account.userId);
    if (connection && hasScope(connection.scope, GMAIL_SEND_SCOPE)) {
      return sendWithGmail(connection.accessToken, options);
    }
  }
  return sendWithoutGmail(options);
}

async function sendWithGmail(accessToken: string, options: SendEmailOptions): Promise<SendEmailResult> {
  const address = await getGmailAddress(accessToken);
  if (!address) {
    return { success: false, via: 'gmail', error: 'Compte Gmail inaccessible : reconnectez Google dans Réglages > Intégrations.' };
  }
  const split = (v: string) => v.split(',').map((e) => e.trim()).filter(Boolean);
  const mime = buildMimeMessage({
    from: formatAddress(options.fromName, address),
    to: split(options.to),
    subject: options.subject,
    html: options.html,
    attachments: options.attachments,
    inReplyTo: options.thread?.inReplyTo,
    references: options.thread?.references,
  });
  const result = await sendGmailMessage(accessToken, mime, options.thread?.threadId);
  return { ...result, via: 'gmail', from: address };
}

/**
 * No Gmail connection: nothing is sent. In development and tests the e-mail
 * is logged instead (mock), so flows can be exercised without Google.
 */
function sendWithoutGmail(options: SendEmailOptions): SendEmailResult {
  if (process.env.NODE_ENV === 'production' && process.env.EMAIL_MOCK !== 'true') {
    return {
      success: false,
      error: 'Gmail n’est pas connecté : rien n’a été envoyé. Connectez Google dans Réglages > Intégrations.',
    };
  }
  console.log('=== EMAIL MOCK (Gmail non connecté) ===');
  console.log('To:', options.to, '| Subject:', options.subject, '| HTML length:', options.html.length);
  if (options.attachments?.length) {
    console.log('Attachments:', options.attachments.map((a) => a.filename).join(', '));
  }
  return { success: true, messageId: `mock-${Date.now()}`, via: 'mock' };
}

export function generateEmailHTML(type: 'quote' | 'invoice', numero: string, companyName: string): string {
  const isInvoice = type === 'invoice';

  return `
<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
</head>
<body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; line-height: 1.6; color: #1f2937; background-color: #f3f4f6; margin: 0; padding: 0;">
  <div style="max-width: 600px; margin: 0 auto; padding: 40px 20px;">
    <div style="background: #ffffff; border-radius: 12px; padding: 32px; box-shadow: 0 1px 3px rgba(0,0,0,0.1);">

      <p style="margin: 0 0 20px 0; font-size: 16px;">
        Bonjour,
      </p>

      <p style="margin: 0 0 20px 0; font-size: 15px; color: #4b5563;">
        Veuillez trouver ci-joint ${isInvoice ? 'votre facture' : 'notre devis'} <strong>${numero}</strong>.
      </p>

      <p style="margin: 0 0 20px 0; font-size: 15px; color: #4b5563;">
        ${isInvoice
          ? 'Merci de procéder au règlement dans les délais indiqués sur la facture.'
          : 'N\'hésitez pas à nous contacter pour toute question concernant ce devis.'
        }
      </p>

      <p style="margin: 32px 0 0 0; font-size: 13px; color: #6b7280; font-style: italic;">
        Vous pouvez répondre directement à cet email.
      </p>

      <!-- Signature -->
      <div style="margin-top: 32px; padding-top: 24px; border-top: 1px solid #e5e7eb;">
        <p style="margin: 0; font-size: 15px; color: #374151;">
          ${companyName}
        </p>
      </div>
    </div>
  </div>
</body>
</html>
  `.trim();
}


function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Plain e-mail body (as written by the user or the agent) to simple HTML:
 * paragraphs and line breaks only, like a message typed in Gmail.
 */
export function textToEmailHtml(body: string): string {
  const paragraphs = body
    .trim()
    .split(/\n{2,}/)
    .map((p) => `<p style="margin:0 0 14px 0">${escapeHtml(p).replace(/\n/g, '<br>')}</p>`)
    .join('\n');
  return `<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8"></head><body style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.5;color:#222">${paragraphs}</body></html>`;
}
