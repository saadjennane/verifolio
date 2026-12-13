// Runs a SQL file against SUPABASE_DB_URL with psql (loads .env.local).
// Usage: node scripts/db/run-sql.mjs <file.sql> [--local-only]
//   --local-only : refuses unless SUPABASE_DB_URL points to localhost (demo data)
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';

function loadEnvFile(path) {
  if (!existsSync(path)) return;
  for (const line of readFileSync(path, 'utf8').split('\n')) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2];
  }
}
loadEnvFile('.env.local');

const file = process.argv[2];
const url = process.env.SUPABASE_DB_URL;
if (!file || !url) {
  console.error('Usage: node scripts/db/run-sql.mjs <file.sql> (SUPABASE_DB_URL must be set)');
  process.exit(1);
}
if (process.argv.includes('--local-only')) {
  const host = new URL(url).hostname;
  if (!['localhost', '127.0.0.1', '::1'].includes(host)) {
    console.error(`Refusé : ${file} est réservé à une base locale (hôte actuel : ${host}).`);
    process.exit(1);
  }
}
const psql = ['/opt/homebrew/opt/postgresql@17/bin/psql', 'psql'].find((p) => p === 'psql' || existsSync(p));
const res = spawnSync(psql, [url, '-q', '-v', 'ON_ERROR_STOP=1', '-f', file], { stdio: 'inherit' });
process.exit(res.status ?? 1);
