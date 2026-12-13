const GMAIL_API = 'https://gmail.googleapis.com/gmail/v1/users/me';

export const BODY_EXCERPT_MAX = 3000;

interface GmailHeader {
  name: string;
  value: string;
}

interface GmailPart {
  mimeType?: string;
  filename?: string;
  headers?: GmailHeader[];
  body?: { data?: string; size?: number };
  parts?: GmailPart[];
}

export interface GmailApiMessage {
  id: string;
  threadId: string;
  snippet?: string;
  internalDate?: string;
  labelIds?: string[];
  payload?: GmailPart;
}

export interface ParsedEmail {
  gmailId: string;
  threadId: string;
  rfcMessageId: string | null;
  references: string | null;
  fromEmail: string;
  fromName: string | null;
  subject: string;
  snippet: string;
  body: string;
  receivedAt: string;
  hasAttachments: boolean;
}

export class GmailApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

async function gmailGet<T>(accessToken: string, path: string): Promise<T> {
  const res = await fetch(`${GMAIL_API}${path}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    throw new GmailApiError(res.status, `Gmail ${res.status}: ${(await res.text()).slice(0, 200)}`);
  }
  return res.json() as Promise<T>;
}

/** Inbox message ids matching a Gmail search query, newest first */
export async function listMessageIds(accessToken: string, query: string, max = 25): Promise<string[]> {
  const params = new URLSearchParams({ q: query, maxResults: String(max) });
  const json = await gmailGet<{ messages?: { id: string }[] }>(accessToken, `/messages?${params}`);
  return (json.messages ?? []).map((m) => m.id);
}

/** Current mailbox historyId: the starting point of the next incremental sync */
export async function getMailboxHistoryId(accessToken: string): Promise<string> {
  const json = await gmailGet<{ historyId: string }>(accessToken, '/profile');
  return json.historyId;
}

const MAX_HISTORY_PAGES = 10;

/**
 * Ids of messages added to the inbox since `startHistoryId`, oldest first.
 * Returns 'expired' when Gmail no longer keeps that history (404): the caller
 * then falls back to a dated search.
 */
export async function listAddedSince(
  accessToken: string,
  startHistoryId: string
): Promise<{ ids: string[]; historyId: string } | 'expired'> {
  const ids: string[] = [];
  const seen = new Set<string>();
  let pageToken: string | undefined;
  let historyId = startHistoryId;
  try {
    for (let page = 0; page < MAX_HISTORY_PAGES; page++) {
      const params = new URLSearchParams({
        startHistoryId,
        historyTypes: 'messageAdded',
        labelId: 'INBOX',
        maxResults: '100',
      });
      if (pageToken) params.set('pageToken', pageToken);
      const json = await gmailGet<{
        history?: { messagesAdded?: { message: { id: string; labelIds?: string[] } }[] }[];
        historyId?: string;
        nextPageToken?: string;
      }>(accessToken, `/history?${params}`);
      for (const h of json.history ?? []) {
        for (const added of h.messagesAdded ?? []) {
          const m = added.message;
          if (seen.has(m.id) || m.labelIds?.some((l) => l === 'SENT' || l === 'DRAFT')) continue;
          seen.add(m.id);
          ids.push(m.id);
        }
      }
      if (json.historyId) historyId = json.historyId;
      pageToken = json.nextPageToken;
      if (!pageToken) break;
    }
  } catch (error) {
    if (error instanceof GmailApiError && error.status === 404) return 'expired';
    throw error;
  }
  return { ids, historyId };
}

export async function getMessage(accessToken: string, id: string): Promise<GmailApiMessage> {
  return gmailGet<GmailApiMessage>(accessToken, `/messages/${id}?format=full`);
}

/** Headers, labels and snippet only: enough to identify the sender, no body */
export async function getMessageMetadata(accessToken: string, id: string): Promise<GmailApiMessage> {
  const params = new URLSearchParams({ format: 'metadata' });
  for (const h of ['From', 'Subject', 'Message-ID', 'References', 'Date']) params.append('metadataHeaders', h);
  return gmailGet<GmailApiMessage>(accessToken, `/messages/${id}?${params}`);
}

const SKIPPED_LABELS = ['SENT', 'DRAFT', 'SPAM', 'TRASH', 'CATEGORY_PROMOTIONS', 'CATEGORY_SOCIAL', 'CATEGORY_FORUMS'];

/** Received in the inbox, not promotional, not sent by the user */
export function isInboxCandidate(msg: GmailApiMessage): boolean {
  const labels = msg.labelIds ?? [];
  return labels.includes('INBOX') && !labels.some((l) => SKIPPED_LABELS.includes(l));
}

function decodeBase64Url(data: string): string {
  return Buffer.from(data, 'base64url').toString('utf8');
}

/** "Karim B. <k@x.ma>" -> { name, email } */
export function parseFromHeader(value: string): { name: string | null; email: string } {
  const match = value.match(/^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/);
  if (match) {
    return { name: match[1].trim() || null, email: match[2].trim().toLowerCase() };
  }
  return { name: null, email: value.trim().toLowerCase() };
}

export function htmlToText(html: string): string {
  return html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|tr|h\d)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Drops the quoted history of a reply ("Le ... a écrit :", "> ...", "On ... wrote:") */
export function stripQuotedReply(text: string): string {
  const lines = text.split(/\r?\n/);
  const out: string[] = [];
  for (const line of lines) {
    if (/^\s*(Le .+a écrit\s*:|On .+wrote:|-{2,}\s*(Message d'origine|Original Message)|De\s*:.*@.*|From:.*@.*)\s*$/i.test(line)) break;
    if (/^\s*>/.test(line)) continue;
    out.push(line);
  }
  return out.join('\n').trim();
}

function findPart(part: GmailPart | undefined, mime: string): GmailPart | null {
  if (!part) return null;
  if (part.mimeType === mime && part.body?.data && !part.filename) return part;
  for (const child of part.parts ?? []) {
    const found = findPart(child, mime);
    if (found) return found;
  }
  return null;
}

function hasAttachment(part: GmailPart | undefined): boolean {
  if (!part) return false;
  if (part.filename) return true;
  return (part.parts ?? []).some(hasAttachment);
}

export function parseGmailMessage(msg: GmailApiMessage): ParsedEmail {
  const headers = msg.payload?.headers ?? [];
  const header = (name: string) =>
    headers.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value ?? null;

  const plain = findPart(msg.payload, 'text/plain');
  const html = findPart(msg.payload, 'text/html');
  let body = '';
  if (plain?.body?.data) body = decodeBase64Url(plain.body.data);
  else if (html?.body?.data) body = htmlToText(decodeBase64Url(html.body.data));
  body = stripQuotedReply(body).slice(0, BODY_EXCERPT_MAX);

  const from = parseFromHeader(header('From') ?? '');
  const receivedAt = msg.internalDate
    ? new Date(Number(msg.internalDate)).toISOString()
    : new Date(header('Date') ?? Date.now()).toISOString();

  return {
    gmailId: msg.id,
    threadId: msg.threadId,
    rfcMessageId: header('Message-ID') ?? header('Message-Id'),
    references: header('References'),
    fromEmail: from.email,
    fromName: from.name,
    subject: header('Subject') ?? '(sans objet)',
    snippet: msg.snippet ?? '',
    body,
    receivedAt,
    hasAttachments: hasAttachment(msg.payload),
  };
}
