-- ============================================================================
-- 105 — Security: ownership and storage
--
-- 1. user_id NOT NULL on the tables made nullable by the old "disable RLS"
--    development migrations (002/005).
-- 2. Storage buckets declared in migrations (they were created by hand):
--    - company-assets  public  (logos, proposal images, public profile media)
--    - verifolio-docs  private (entity documents, stamped invoices)
--    - documents       private (archived PDFs sent, supplier documents)
-- 3. Storage policies: each user only writes (and, in private buckets, reads)
--    objects under "<user_id>/...". Replaces the previous policies that let
--    any signed-in user upload or delete any file.
-- ============================================================================

-- 1. Ownership ----------------------------------------------------------------
DO $$
DECLARE
  t TEXT;
  orphans BIGINT;
BEGIN
  FOREACH t IN ARRAY ARRAY['clients', 'companies', 'custom_field_values', 'custom_fields', 'invoices', 'quotes', 'templates'] LOOP
    EXECUTE format('SELECT count(*) FROM public.%I WHERE user_id IS NULL', t) INTO orphans;
    IF orphans > 0 THEN
      RAISE EXCEPTION 'Table %: % row(s) without user_id, assign an owner before applying this migration', t, orphans;
    END IF;
    EXECUTE format('ALTER TABLE public.%I ALTER COLUMN user_id SET NOT NULL', t);
  END LOOP;
END $$;

-- 2. Buckets ------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit)
VALUES
  ('company-assets', 'company-assets', TRUE, 10485760),
  ('verifolio-docs', 'verifolio-docs', FALSE, 26214400),
  ('documents', 'documents', FALSE, 26214400)
ON CONFLICT (id) DO UPDATE
  SET public = EXCLUDED.public,
      file_size_limit = EXCLUDED.file_size_limit;

-- 3. Policies -----------------------------------------------------------------
DROP POLICY IF EXISTS allow_authenticated_uploads ON storage.objects;
DROP POLICY IF EXISTS allow_authenticated_delete ON storage.objects;
DROP POLICY IF EXISTS allow_public_read ON storage.objects;
DROP POLICY IF EXISTS app_objects_owner_select ON storage.objects;
DROP POLICY IF EXISTS app_objects_owner_insert ON storage.objects;
DROP POLICY IF EXISTS app_objects_owner_update ON storage.objects;
DROP POLICY IF EXISTS app_objects_owner_delete ON storage.objects;

-- Public files of company-assets are served by the public URL endpoint,
-- which needs no policy. These policies cover listing and writing.
CREATE POLICY app_objects_owner_select ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id IN ('company-assets', 'verifolio-docs', 'documents')
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
  );

CREATE POLICY app_objects_owner_insert ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id IN ('company-assets', 'verifolio-docs', 'documents')
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
  );

CREATE POLICY app_objects_owner_update ON storage.objects
  FOR UPDATE TO authenticated
  USING (
    bucket_id IN ('company-assets', 'verifolio-docs', 'documents')
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
  )
  WITH CHECK (
    bucket_id IN ('company-assets', 'verifolio-docs', 'documents')
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
  );

CREATE POLICY app_objects_owner_delete ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id IN ('company-assets', 'verifolio-docs', 'documents')
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
  );
