// Sauvegarde complète : base Postgres (pg_dump) + fichiers du Storage.
// Usage : npm run backup
// Variables (.env.local) : BACKUP_DIR, SUPABASE_DB_URL, NEXT_PUBLIC_SUPABASE_URL,
// SUPABASE_SERVICE_ROLE_KEY (fichiers du Storage ; sans elle, base seule).
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync, statSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { createClient } from '@supabase/supabase-js';

function loadEnvFile(path) {
  if (!existsSync(path)) return;
  for (const line of readFileSync(path, 'utf8').split('\n')) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2];
  }
}
loadEnvFile('.env.local');

function fail(message) {
  console.error(`✗ ${message}`);
  process.exit(1);
}

const { BACKUP_DIR, SUPABASE_DB_URL, NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = process.env;
if (!BACKUP_DIR) fail('BACKUP_DIR manquant dans .env.local (dossier de destination, chemin absolu).');
if (!SUPABASE_DB_URL) fail('SUPABASE_DB_URL manquant dans .env.local.');
const root = isAbsolute(BACKUP_DIR) ? BACKUP_DIR : resolve(BACKUP_DIR);
const rel = relative(process.cwd(), root);
if (!rel || (!rel.startsWith('..') && !isAbsolute(rel))) fail('BACKUP_DIR doit être hors du dépôt Git.');

// pg_dump doit être de la même version majeure que le serveur (Postgres 17)
const PG_BIN = ['/opt/homebrew/opt/postgresql@17/bin', '/usr/local/opt/postgresql@17/bin', '/usr/lib/postgresql/17/bin'].find(
  (d) => existsSync(join(d, 'pg_dump'))
);
const pgDump = PG_BIN ? join(PG_BIN, 'pg_dump') : 'pg_dump';
const psql = PG_BIN ? join(PG_BIN, 'psql') : 'psql';

const stamp = new Date().toISOString().slice(0, 16).replace('T', '_').replace(':', '') + 'Z';
const dir = join(root, stamp);
mkdirSync(dir, { recursive: true });
console.log(`→ Sauvegarde dans ${dir}`);

function run(cmd, args, label) {
  const res = spawnSync(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8', maxBuffer: 1 << 30 });
  if (res.status !== 0) {
    rmSync(dir, { recursive: true, force: true }); // pas de sauvegarde incomplète
    fail(`${label} a échoué : ${(res.stderr || res.error?.message || '').trim().split('\n').slice(-3).join(' ')}
  (réseau : le port 5432 en TLS est bloqué sur certaines box ; essayez le partage 4G ou un VPN)`);
  }
  return res.stdout;
}

// 1. Base complète (format custom, restaurable avec pg_restore) + schéma public lisible
run(pgDump, [SUPABASE_DB_URL, '-Fc', '--no-owner', '--no-privileges', '-f', join(dir, 'full.dump')], 'pg_dump (base)');
console.log(`✓ full.dump (${(statSync(join(dir, 'full.dump')).size / 1024 / 1024).toFixed(1)} Mo)`);
run(pgDump, [SUPABASE_DB_URL, '--schema-only', '-n', 'public', '--no-owner', '-f', join(dir, 'schema-public.sql')], 'pg_dump (schéma)');
console.log('✓ schema-public.sql');

// 2. Fichiers du Storage
const manifest = { created_at: new Date().toISOString(), database: 'full.dump', storage: {} };
if (!SUPABASE_SERVICE_ROLE_KEY || !NEXT_PUBLIC_SUPABASE_URL) {
  console.warn('! SUPABASE_SERVICE_ROLE_KEY absente : fichiers du Storage non sauvegardés (base seule).');
  manifest.storage = 'skipped';
} else {
  const listing = run(psql, [SUPABASE_DB_URL, '-At', '-F', '\t', '-c', 'select bucket_id, name from storage.objects order by 1, 2'], 'liste du Storage');
  const objects = listing.split('\n').filter(Boolean).map((l) => l.split('\t'));
  const supabase = createClient(NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  let ok = 0;
  const failed = [];
  for (const [bucket, name] of objects) {
    if (name.split('/').includes('..')) continue;
    const { data, error } = await supabase.storage.from(bucket).download(name);
    if (error || !data) {
      failed.push(`${bucket}/${name}`);
      continue;
    }
    const target = join(dir, 'storage', bucket, name);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, Buffer.from(await data.arrayBuffer()));
    manifest.storage[bucket] = (manifest.storage[bucket] ?? 0) + 1;
    ok++;
  }
  console.log(`✓ Storage : ${ok}/${objects.length} fichier(s)`);
  if (failed.length) {
    manifest.storage_failed = failed;
    console.warn(`! ${failed.length} fichier(s) non téléchargé(s), listés dans manifest.json`);
  }
}

writeFileSync(join(dir, 'manifest.json'), JSON.stringify(manifest, null, 2));
console.log('✓ manifest.json');
console.log('Restauration : voir MIGRATION.md, section « Sauvegardes ».');
