import { randomBytes } from 'crypto';

const GMAIL_API = 'https://gmail.googleapis.com/gmail/v1/users/me';

export interface MimeAttachment {
  filename: string;
  content: Buffer;
  contentType: string;
}

export interface MimeMessage {
  from: string;
  to: string[];
  cc?: string[];
  subject: string;
  html: string;
  replyTo?: string;
  attachments?: MimeAttachment[];
  /** Message-ID of the e-mail answered (threading) */
  inReplyTo?: string | null;
  references?: string | null;
}

/** RFC 2047 encoded word, only when the text is not plain ASCII */
export function encodeHeader(value: string): string {
  // eslint-disable-next-line no-control-regex
  if (/^[\x20-\x7e]*$/.test(value)) return value;
  return `=?UTF-8?B?${Buffer.from(value, 'utf8').toString('base64')}?=`;
}

/** "Display Name <addr>" with an encoded display name */
export function formatAddress(name: string | undefined, email: string): string {
  if (!name) return email;
  const safe = name.replace(/["\\\r\n]/g, '');
  return `${encodeHeader(`"${safe}"`)} <${email}>`;
}

function base64Lines(buf: Buffer): string {
  return buf.toString('base64').replace(/.{1,76}/g, '$&\r\n').trimEnd();
}

function cleanHeader(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').trim();
}

/** Builds an RFC 5322 message (HTML body, optional attachments). */
export function buildMimeMessage(msg: MimeMessage): string {
  const boundary = `vf_${randomBytes(12).toString('hex')}`;
  const headers = [
    `From: ${cleanHeader(msg.from)}`,
    `To: ${msg.to.map(cleanHeader).join(', ')}`,
    ...(msg.cc?.length ? [`Cc: ${msg.cc.map(cleanHeader).join(', ')}`] : []),
    ...(msg.replyTo ? [`Reply-To: ${cleanHeader(msg.replyTo)}`] : []),
    `Subject: ${encodeHeader(cleanHeader(msg.subject))}`,
    ...(msg.inReplyTo ? [`In-Reply-To: ${cleanHeader(msg.inReplyTo)}`] : []),
    ...(msg.inReplyTo || msg.references
      ? [`References: ${cleanHeader([msg.references, msg.inReplyTo].filter(Boolean).join(' '))}`]
      : []),
    'MIME-Version: 1.0',
  ];

  const htmlPart = [
    'Content-Type: text/html; charset="UTF-8"',
    'Content-Transfer-Encoding: base64',
    '',
    base64Lines(Buffer.from(msg.html, 'utf8')),
  ].join('\r\n');

  if (!msg.attachments?.length) {
    return [...headers, htmlPart].join('\r\n');
  }

  const parts = [htmlPart];
  for (const att of msg.attachments) {
    const name = encodeHeader(cleanHeader(att.filename).replace(/"/g, ''));
    parts.push(
      [
        `Content-Type: ${att.contentType}; name="${name}"`,
        `Content-Disposition: attachment; filename="${name}"`,
        'Content-Transfer-Encoding: base64',
        '',
        base64Lines(att.content),
      ].join('\r\n')
    );
  }

  return [
    ...headers,
    `Content-Type: multipart/mixed; boundary="${boundary}"`,
    '',
    ...parts.map((p) => `--${boundary}\r\n${p}`),
    `--${boundary}--`,
  ].join('\r\n');
}

/** Address of the connected Gmail account */
export async function getGmailAddress(accessToken: string): Promise<string | null> {
  const res = await fetch(`${GMAIL_API}/profile`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) return null;
  const json = (await res.json()) as { emailAddress?: string };
  return json.emailAddress ?? null;
}

export async function sendGmailMessage(
  accessToken: string,
  mime: string,
  threadId?: string
): Promise<{ success: boolean; messageId?: string; threadId?: string; error?: string }> {
  const res = await fetch(`${GMAIL_API}/messages/send`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      raw: Buffer.from(mime, 'utf8').toString('base64url'),
      ...(threadId ? { threadId } : {}),
    }),
  });
  if (!res.ok) {
    const text = await res.text();
    console.error('[Gmail] Send failed:', res.status, text);
    return { success: false, error: `Gmail a refusé l'envoi (${res.status})` };
  }
  const json = (await res.json()) as { id?: string; threadId?: string };
  return { success: true, messageId: json.id, threadId: json.threadId };
}
