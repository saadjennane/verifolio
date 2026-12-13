-- Migration: 099_fix_function_search_paths.sql
-- Fix function_search_path_mutable warnings by pinning search_path = public
-- on all public schema functions that don't already have it configured.
--
-- Without a fixed search_path, a malicious user could create objects in a
-- schema that appears earlier in the search path and hijack function calls.

DO $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN
    SELECT
      p.oid,
      p.proname,
      pg_get_function_identity_arguments(p.oid) AS args
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.prokind IN ('f', 'p')  -- regular functions and procedures only
      AND NOT EXISTS (
        SELECT 1
        FROM pg_catalog.pg_options_to_table(COALESCE(p.proconfig, ARRAY[]::text[]))
        WHERE option_name = 'search_path'
      )
  LOOP
    EXECUTE format(
      'ALTER FUNCTION public.%I(%s) SET search_path = public',
      r.proname, r.args
    );
  END LOOP;
END $$;
