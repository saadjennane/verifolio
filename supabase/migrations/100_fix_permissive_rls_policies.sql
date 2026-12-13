-- Migration: 100_fix_permissive_rls_policies.sql
-- Fix rls_policy_always_true warnings by replacing USING (true) / WITH CHECK (true)
-- policies on tables that have user_id columns.
--
-- With permissive RLS, ANY matching policy grants access, so an old
-- USING (true) policy defeats a proper user_id-scoped policy added later.

-- ============================================================================
-- review_templates
-- Migration 097 added review_templates_user_isolation but never dropped the
-- original review_templates_all (USING true / WITH CHECK true) policy.
-- ============================================================================
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'review_templates') THEN
    DROP POLICY IF EXISTS "review_templates_all" ON review_templates;
    -- Ensure the proper policy exists (097 should have created it, but be safe)
    DROP POLICY IF EXISTS "review_templates_user_isolation" ON review_templates;
    CREATE POLICY "review_templates_user_isolation" ON review_templates
      FOR ALL USING (auth.uid() = user_id);
  END IF;
END $$;

-- ============================================================================
-- contacts
-- Has user_id column. Original migration used USING (true) for dev convenience.
-- ============================================================================
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'contacts') THEN
    DROP POLICY IF EXISTS "contacts_all" ON contacts;
    DROP POLICY IF EXISTS "contacts_user_isolation" ON contacts;
    CREATE POLICY "contacts_user_isolation" ON contacts
      FOR ALL USING (auth.uid() = user_id);
  END IF;
END $$;

-- ============================================================================
-- client_contacts
-- Junction table (client_id → clients, contact_id → contacts). Ownership is
-- determined through contacts.user_id since contacts belong to a user.
-- ============================================================================
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'client_contacts') THEN
    DROP POLICY IF EXISTS "client_contacts_all" ON client_contacts;
    DROP POLICY IF EXISTS "client_contacts_user_isolation" ON client_contacts;
    CREATE POLICY "client_contacts_user_isolation" ON client_contacts
      FOR ALL USING (
        EXISTS (
          SELECT 1 FROM contacts
          WHERE contacts.id = client_contacts.contact_id
            AND contacts.user_id = auth.uid()
        )
      );
  END IF;
END $$;

-- ============================================================================
-- ai_suggestions (INSERT policy)
-- "Service role can insert AI suggestions" uses WITH CHECK (true).
-- Service role bypasses RLS entirely, so this policy only affects non-service
-- callers. Restrict to require user_id match for authenticated inserts.
-- ============================================================================
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'ai_suggestions') THEN
    DROP POLICY IF EXISTS "Service role can insert AI suggestions" ON ai_suggestions;
    DROP POLICY IF EXISTS "ai_suggestions_insert_user" ON ai_suggestions;
    CREATE POLICY "ai_suggestions_insert_user" ON ai_suggestions
      FOR INSERT WITH CHECK (auth.uid() = user_id);
  END IF;
END $$;

-- ============================================================================
-- tracking_events (INSERT policy)
-- Anonymous visitors on public links must be able to insert tracking events.
-- Instead of WITH CHECK (true), validate that user_id matches the owner of
-- the public_link_id being referenced. This prevents arbitrary inserts while
-- still allowing the public tracking use case.
-- ============================================================================
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'tracking_events') THEN
    DROP POLICY IF EXISTS tracking_events_insert_all ON tracking_events;
    DROP POLICY IF EXISTS "tracking_events_insert" ON tracking_events;
    CREATE POLICY "tracking_events_insert" ON tracking_events
      FOR INSERT WITH CHECK (
        -- Authenticated users inserting their own events
        auth.uid() = user_id
        OR
        -- Anonymous visitors: user_id must match the public link owner
        (
          public_link_id IS NOT NULL AND
          EXISTS (
            SELECT 1 FROM public_links
            WHERE public_links.id = tracking_events.public_link_id
              AND public_links.user_id = tracking_events.user_id
          )
        )
      );
  END IF;
END $$;
