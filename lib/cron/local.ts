import { appUrl } from '@/lib/config/appUrl';

const INTERVAL_MS = 30 * 60 * 1000;
const FIRST_RUN_DELAY_MS = 60 * 1000;

declare global {
  // eslint-disable-next-line no-var
  var __gmailLocalCron: NodeJS.Timeout | undefined;
}

async function trigger() {
  try {
    const res = await fetch(`${appUrl()}/api/cron/gmail-sync`, {
      headers: { Authorization: `Bearer ${process.env.CRON_SECRET}` },
    });
    const json = await res.json().catch(() => ({}));
    console.log(`[local cron] Relève Gmail : ${res.status}`, JSON.stringify(json.results ?? json));
  } catch (error) {
    console.error('[local cron] Relève Gmail impossible :', (error as Error).message);
  }
}

/**
 * Local equivalent of the Vercel cron: calls /api/cron/gmail-sync every
 * 30 minutes while the Node server runs. Enabled by GMAIL_LOCAL_CRON=true.
 */
export function startLocalGmailCron() {
  if (globalThis.__gmailLocalCron) return; // hot reload: one timer only
  if (!process.env.CRON_SECRET) {
    console.warn('[local cron] CRON_SECRET absent : relève planifiée désactivée');
    return;
  }
  console.log('[local cron] Relève Gmail toutes les 30 min (première dans 1 min)');
  setTimeout(trigger, FIRST_RUN_DELAY_MS);
  globalThis.__gmailLocalCron = setInterval(trigger, INTERVAL_MS);
}
