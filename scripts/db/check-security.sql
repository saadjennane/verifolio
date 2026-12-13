-- Security check: fails (exit code 3 with psql ON_ERROR_STOP) when a public
-- table has RLS disabled or no policy, or when a private bucket is public.
-- Usage: npm run db:check   (needs SUPABASE_DB_URL)
\set ON_ERROR_STOP on
DO $$
DECLARE
  bad TEXT;
BEGIN
  SELECT string_agg(tablename, ', ') INTO bad
    FROM pg_tables WHERE schemaname = 'public' AND NOT rowsecurity;
  IF bad IS NOT NULL THEN RAISE EXCEPTION 'RLS disabled on: %', bad; END IF;

  SELECT string_agg(t.tablename, ', ') INTO bad
    FROM pg_tables t
   WHERE t.schemaname = 'public'
     AND NOT EXISTS (SELECT 1 FROM pg_policies p WHERE p.schemaname = 'public' AND p.tablename = t.tablename);
  IF bad IS NOT NULL THEN RAISE EXCEPTION 'RLS without any policy on: %', bad; END IF;

  SELECT string_agg(id, ', ') INTO bad
    FROM storage.buckets WHERE id IN ('documents', 'verifolio-docs') AND public;
  IF bad IS NOT NULL THEN RAISE EXCEPTION 'Private bucket exposed publicly: %', bad; END IF;

  IF (SELECT count(*) FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname LIKE 'app_objects_owner_%') < 4 THEN
    RAISE EXCEPTION 'Storage owner policies missing';
  END IF;

  RAISE NOTICE 'Security check OK: % public tables with RLS and policies', (SELECT count(*) FROM pg_tables WHERE schemaname = 'public');
END $$;
