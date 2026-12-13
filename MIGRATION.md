# Verifolio : configuration, mise en production et sauvegardes

Ce guide décrit comment faire tourner Verifolio en local et en production (Vercel + Supabase Pro),
comment activer la relève Gmail planifiée et comment sauvegarder ou restaurer les données.

Principe : **passer d'un environnement à l'autre ne demande de changer que des variables**, jamais
le code. Toutes les variables sont documentées dans [.env.example](.env.example).

---

## 1. État de la base

- Projet Supabase : `Verifolio` (Pro, eu-west-1, Postgres 17).
- Migrations dans `supabase/migrations/` :
  - `000_baseline.sql` : schéma de production figé ;
  - `001_reference_data.sql` : données de référence (badges, règles IA, modèles) ;
  - `101` à `106` : ajouts (agent, Gmail, sécurité du stockage, relève incrémentale).
- Les anciennes migrations (000 à 100) sont archivées dans `supabase/migrations_archive/` ; elles ne sont plus jouées.
- RLS actif sur toutes les tables, une politique « propriétaire » par table. Vérification : `npm run db:check`.
- Stockage :
  - `company-assets` : public (logos) ;
  - `verifolio-docs` et `documents` : privés.
  - Chaque fichier est rangé sous `<user_id>/…`, et seul son propriétaire peut le lire ou l'écrire.
  - Les fichiers privés sont servis par `/api/files/<bucket>/<chemin>`, qui renvoie un lien signé valable 60 s.

### Appliquer de nouvelles migrations

```bash
npm run db:push     # supabase db push --linked
npm run db:check    # contrôle RLS, politiques et buckets
```

> **Réseau.** Les connexions Postgres chiffrées (port 5432, TLS) sont bloquées sur certaines box
> internet. Si `db:push`, `db:check` ou `backup` échouent avec « connection reset », passez par le
> partage de connexion 4G ou un VPN.

---

## 2. Variables d'environnement

Local : `.env.local` (ignoré par Git). Production : Vercel → Project → Settings → Environment Variables.

| Variable | Local | Vercel | Rôle |
|---|---|---|---|
| `NEXT_PUBLIC_APP_URL` | `http://localhost:3000` | `https://verifolio.pro` | Liens et callback Google |
| `ALLOWED_EMAILS` | votre Gmail | votre Gmail | Seuls ces comptes peuvent se connecter |
| `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY` | ✓ | ✓ | Client Supabase |
| `SUPABASE_SERVICE_ROLE_KEY` | ✓ | ✓ | Relève planifiée, sauvegardes (serveur uniquement) |
| `SUPABASE_DB_URL` / `SUPABASE_DB_PASSWORD` | ✓ | ✗ | Scripts locaux (db:check, backup) |
| `ANTHROPIC_API_KEY` | ✓ | ✓ | Agent, tri et résumé des e-mails |
| `OPENAI_API_KEY` | ✓ | ✓ | OCR et quelques assistants (encore) |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | ✓ | ✓ | Gmail et Agenda |
| `CRON_SECRET` | ✓ | ✓ | Protège `/api/cron/gmail-sync` |
| `GMAIL_LOCAL_CRON` | `true` | ✗ | Relève toutes les 30 min pendant `npm run dev` |
| `BACKUP_DIR` | ✓ | ✗ | Dossier des sauvegardes (hors du dépôt) |

À **supprimer** de Vercel : `RESEND_API_KEY`, `EMAIL_FROM` (tout part désormais de Gmail).

Après toute modification de variables sur Vercel : **redéployer** (Deployments → ⋯ → Redeploy).

### Rotation des clés

Après l'incident du dépôt GitHub, renouvelez puis remplacez dans `.env.local` et dans Vercel :

- la clé Anthropic : console.anthropic.com → API Keys ;
- la clé OpenAI ;
- le secret du client Google OAuth : Google Cloud → Credentials → client → Reset secret ;
- les clés Supabase : Project Settings → API ;
- le mot de passe de la base : Database → Reset password, puis mettre à jour `SUPABASE_DB_URL` ;
- `CRON_SECRET` : `openssl rand -hex 32`.

---

## 3. Connexion avec Google

### Google Cloud Console

1. APIs & Services → Library : activer **Gmail API** et **Google Calendar API**.
2. OAuth consent screen :
   - type Externe ;
   - ajoutez votre adresse comme utilisateur test ;
   - publication : passez l'application **In production**. En mode « Testing », Google invalide les jetons au bout de 7 jours et la relève s'arrête. Une application non vérifiée reste utilisable par son propriétaire, après un écran d'avertissement.
3. Credentials → Create credentials → OAuth client ID → Web application :
   - Authorized redirect URIs :
     - `http://localhost:3000/api/calendar/auth/callback`
     - `https://verifolio.pro/api/calendar/auth/callback`
     - `https://<ref>.supabase.co/auth/v1/callback`
   - Copiez l'ID et le secret dans `GOOGLE_CLIENT_ID` et `GOOGLE_CLIENT_SECRET`.

### Supabase

1. Authentication → Providers → Google : activer, coller le même ID et le même secret.
2. Authentication → URL Configuration :
   - Site URL : `https://verifolio.pro` ;
   - Redirect URLs : `http://localhost:3000/auth/callback` et `https://verifolio.pro/auth/callback`.
3. Authentication → Sign In / Providers : désactivez les inscriptions publiques (« Allow new users to sign up ») après votre première connexion. `ALLOWED_EMAILS` bloque de toute façon les autres comptes.

### Dans l'application

Réglages → Intégrations → **Connecter Google**. Ce consentement unique couvre l'agenda, la lecture
de Gmail et l'envoi depuis votre adresse.

---

## 4. Relève Gmail

Fonctionnement (lecture seule, rien n'est jamais envoyé automatiquement) :

1. La route `GET /api/cron/gmail-sync` exige l'en-tête `Authorization: Bearer <CRON_SECRET>`.
2. Pour chaque utilisateur ayant connecté Gmail, elle lit les nouveaux messages depuis le dernier `historyId` enregistré. Au premier passage, ou si cet historique a expiré, elle lit les 7 derniers jours.
3. Un e-mail d'un **client connu** (adresse du client ou d'un de ses contacts) est :
   - lu en entier ;
   - rattaché au client, puis à un deal ou une mission : d'abord par le fil (réponse à un e-mail ou à un document envoyé depuis Verifolio), sinon au seul deal ouvert ou à la seule mission ouverte du client ;
   - résumé par l'IA, qui propose une action et, si une réponse est attendue, un brouillon.
4. Un e-mail d'un expéditeur inconnu est enregistré sans corps et sans appel à l'IA : en-têtes et extrait Gmail seulement.
5. Les e-mails apparaissent dans la section **E-mails** des fiches client, deal et mission. Les boutons :
   - **Relever maintenant** lance une relève immédiate ;
   - **Brouillon** ouvre la réponse proposée, que vous pouvez modifier ;
   - **Envoyer depuis Gmail** envoie la réponse, après une confirmation explicite.

### En local

`GMAIL_LOCAL_CRON=true` dans `.env.local` : tant que `npm run dev` tourne, une relève a lieu une
minute après le démarrage, puis toutes les 30 minutes (voir `instrumentation.ts`).

Appel manuel :

```bash
curl -H "Authorization: Bearer $CRON_SECRET" http://localhost:3000/api/cron/gmail-sync
```

### Sur Vercel (préparé, non activé)

1. Vérifiez que `CRON_SECRET` et `SUPABASE_SERVICE_ROLE_KEY` sont définis dans Vercel.
2. Copiez la clé `crons` de [deploy/vercel.cron.json](deploy/vercel.cron.json) dans `vercel.json` :
   ```json
   "crons": [{ "path": "/api/cron/gmail-sync", "schedule": "*/30 * * * *" }]
   ```
3. Déployez. Vercel envoie lui-même l'en-tête `Authorization: Bearer <CRON_SECRET>`.

Points d'attention :

- Une fréquence de 30 minutes demande le **plan Vercel Pro**. En Hobby, les crons sont limités à un passage par jour.
- `vercel.json` fixe `maxDuration: 30` pour toutes les routes, alors que la route de relève déclare 300 s. Dans les logs Vercel, vérifiez que la relève n'est pas coupée à 30 s ; sinon retirez le bloc `functions` de `vercel.json`.
- Coût IA estimé : quelques centimes par jour (Haiku, uniquement pour les e-mails de clients).

---

## 5. Sauvegardes

```bash
npm run backup
```

La commande crée `BACKUP_DIR/AAAA-MM-JJ_HHMMZ/` (heure UTC), qui contient :

- `full.dump` : toute la base (schémas public, auth et storage), au format pg_dump custom ;
- `schema-public.sql` : schéma lisible ;
- `storage/<bucket>/…` : les fichiers. Ils exigent `SUPABASE_SERVICE_ROLE_KEY` ; sans elle, seule la base est sauvegardée ;
- `manifest.json` : le résumé de la sauvegarde.

Prérequis : client Postgres 17 (`brew install postgresql@17`). Le `pg_dump` 16 du système est refusé par le serveur.

Faites une sauvegarde **avant chaque migration** et avant tout import de données.

### Restaurer (destructif : remplace les données)

```bash
# Contrôler le contenu
pg_restore --list full.dump | less

# Restaurer uniquement le schéma public dans la base cible
pg_restore --clean --if-exists --no-owner --no-privileges -n public -d "$SUPABASE_DB_URL" full.dump
```

Ensuite :

- comptes : pour restaurer les comptes, ajoutez `-n auth`. Avec une base Supabase neuve, il est souvent plus simple de se reconnecter avec Google ;
- fichiers : renvoyez-les dans les mêmes buckets et aux mêmes chemins, depuis le dashboard ou avec `supabase storage cp`.

---

## 6. Base locale (optionnel)

Pour travailler sans toucher au cloud, il faut Docker et la CLI Supabase :

```bash
supabase start                 # Postgres, Auth et Storage locaux
supabase db reset              # applique toutes les migrations sur une base vide
```

Ensuite :

1. Dans `.env.local`, remplacez `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` et `SUPABASE_DB_URL` par les valeurs affichées par `supabase start`.
2. Connectez-vous une fois à l'application locale.
3. Lancez `npm run db:seed:demo` pour charger les données fictives. La commande refuse toute base qui n'est pas sur localhost.

Revenir au cloud = remettre les variables du cloud.

---

## 7. Ce qui reste à faire de votre côté

- [ ] Renseigner `ANTHROPIC_API_KEY`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `SUPABASE_SERVICE_ROLE_KEY` et `BACKUP_DIR` dans `.env.local`.
- [ ] Reporter les variables dans Vercel ; supprimer `RESEND_API_KEY` et `EMAIL_FROM` ; redéployer.
- [ ] Google Cloud : client OAuth, URI de redirection, publication « In production ».
- [ ] Supabase : activer le fournisseur Google et l'URL Configuration.
- [ ] Se connecter, puis Réglages → Intégrations → Connecter Google.
- [ ] Activer le cron Vercel (section 4) quand la relève locale vous convient.
- [ ] Planifier `npm run backup` régulièrement, par exemple chaque semaine.
