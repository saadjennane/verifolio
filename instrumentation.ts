export async function register() {
  // Local only: on Vercel the schedule comes from Vercel Cron (see MIGRATION.md)
  if (process.env.NEXT_RUNTIME !== 'nodejs' || process.env.VERCEL) return;
  if (process.env.GMAIL_LOCAL_CRON !== 'true') return;
  const { startLocalGmailCron } = await import('./lib/cron/local');
  startLocalGmailCron();
}
