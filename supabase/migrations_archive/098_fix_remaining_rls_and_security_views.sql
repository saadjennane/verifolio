-- Migration: 098_fix_remaining_rls_and_security_views.sql
-- Fix remaining security issues flagged by Supabase linter:
--   1. policy_exists_rls_disabled: RLS policies exist but RLS not enabled
--   2. rls_disabled_in_public: Tables exposed to PostgREST without RLS
--   3. security_definer_view: Views using owner's permissions instead of caller's

-- ============================================================================
-- PART 1: ENSURE RLS IS ENABLED ON TABLES WITH EXISTING POLICIES
-- (clients, companies, invoices, etc. may not have had RLS actually activated)
-- ============================================================================

ALTER TABLE IF EXISTS clients ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS companies ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS invoice_line_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS quotes ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS quote_line_items ENABLE ROW LEVEL SECURITY;

-- ============================================================================
-- PART 2: USER DATA TABLES NOT COVERED BY MIGRATION 097
-- ============================================================================

-- Custom fields (has user_id)
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'custom_fields') THEN
    ALTER TABLE custom_fields ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "custom_fields_user_isolation" ON custom_fields;
    CREATE POLICY "custom_fields_user_isolation" ON custom_fields FOR ALL USING (auth.uid() = user_id);
  END IF;
END $$;

-- Custom field values (has user_id)
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'custom_field_values') THEN
    ALTER TABLE custom_field_values ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "custom_field_values_user_isolation" ON custom_field_values;
    CREATE POLICY "custom_field_values_user_isolation" ON custom_field_values FOR ALL USING (auth.uid() = user_id);
  END IF;
END $$;

-- Templates (has user_id)
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'templates') THEN
    ALTER TABLE templates ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "templates_user_isolation" ON templates;
    CREATE POLICY "templates_user_isolation" ON templates FOR ALL USING (auth.uid() = user_id);
  END IF;
END $$;

-- Template blocks (no user_id; join to templates via template_id)
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'template_blocks') THEN
    ALTER TABLE template_blocks ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "template_blocks_user_isolation" ON template_blocks;
    CREATE POLICY "template_blocks_user_isolation" ON template_blocks
      FOR ALL USING (
        EXISTS (SELECT 1 FROM templates WHERE templates.id = template_blocks.template_id AND templates.user_id = auth.uid())
      );
  END IF;
END $$;

-- Number sequences (has user_id)
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'number_sequences') THEN
    ALTER TABLE number_sequences ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "number_sequences_user_isolation" ON number_sequences;
    CREATE POLICY "number_sequences_user_isolation" ON number_sequences FOR ALL USING (auth.uid() = user_id);
  END IF;
END $$;

-- ============================================================================
-- PART 3: SYSTEM / REFERENCE TABLES (no user_id, shared seed data)
-- Enable RLS with a SELECT-only public policy to prevent writes via PostgREST
-- ============================================================================

-- Badge types (system seed data)
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'badge_types') THEN
    ALTER TABLE badge_types ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "badge_types_public_read" ON badge_types;
    CREATE POLICY "badge_types_public_read" ON badge_types FOR SELECT USING (true);
  END IF;
END $$;

-- Badge definitions (system seed data)
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'badge_definitions') THEN
    ALTER TABLE badge_definitions ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "badge_definitions_public_read" ON badge_definitions;
    CREATE POLICY "badge_definitions_public_read" ON badge_definitions FOR SELECT USING (true);
  END IF;
END $$;

-- Tag colors (system seed data)
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'tag_colors') THEN
    ALTER TABLE tag_colors ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "tag_colors_public_read" ON tag_colors;
    CREATE POLICY "tag_colors_public_read" ON tag_colors FOR SELECT USING (true);
  END IF;
END $$;

-- AI rules (system-wide rules, no user_id)
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'ai_rules') THEN
    ALTER TABLE ai_rules ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "ai_rules_public_read" ON ai_rules;
    CREATE POLICY "ai_rules_public_read" ON ai_rules FOR SELECT USING (true);
  END IF;
END $$;

-- ============================================================================
-- PART 4: FIX SECURITY DEFINER VIEWS
-- Switch to security_invoker so views run with the calling user's permissions
-- and respect RLS on underlying tables. Requires PostgreSQL 15+.
-- ============================================================================

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.views WHERE table_schema = 'public' AND table_name = 'active_ai_suggestions') THEN
    ALTER VIEW active_ai_suggestions SET (security_invoker = true);
  END IF;
END $$;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.views WHERE table_schema = 'public' AND table_name = 'user_navigation_view') THEN
    ALTER VIEW user_navigation_view SET (security_invoker = true);
  END IF;
END $$;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.views WHERE table_schema = 'public' AND table_name = 'client_payment_balance') THEN
    ALTER VIEW client_payment_balance SET (security_invoker = true);
  END IF;
END $$;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.views WHERE table_schema = 'public' AND table_name = 'client_contacts_view') THEN
    ALTER VIEW client_contacts_view SET (security_invoker = true);
  END IF;
END $$;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.views WHERE table_schema = 'public' AND table_name = 'treasury_movements') THEN
    ALTER VIEW treasury_movements SET (security_invoker = true);
  END IF;
END $$;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.views WHERE table_schema = 'public' AND table_name = 'invoice_payment_summary') THEN
    ALTER VIEW invoice_payment_summary SET (security_invoker = true);
  END IF;
END $$;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.views WHERE table_schema = 'public' AND table_name = 'unassociated_client_payments') THEN
    ALTER VIEW unassociated_client_payments SET (security_invoker = true);
  END IF;
END $$;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.views WHERE table_schema = 'public' AND table_name = 'pending_client_invoices') THEN
    ALTER VIEW pending_client_invoices SET (security_invoker = true);
  END IF;
END $$;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.views WHERE table_schema = 'public' AND table_name = 'task_templates_with_counts') THEN
    ALTER VIEW task_templates_with_counts SET (security_invoker = true);
  END IF;
END $$;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.views WHERE table_schema = 'public' AND table_name = 'entity_task_progress') THEN
    ALTER VIEW entity_task_progress SET (security_invoker = true);
  END IF;
END $$;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.views WHERE table_schema = 'public' AND table_name = 'task_template_items_by_category') THEN
    ALTER VIEW task_template_items_by_category SET (security_invoker = true);
  END IF;
END $$;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.views WHERE table_schema = 'public' AND table_name = 'tasks_with_owner') THEN
    ALTER VIEW tasks_with_owner SET (security_invoker = true);
  END IF;
END $$;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.views WHERE table_schema = 'public' AND table_name = 'subscriptions_with_supplier') THEN
    ALTER VIEW subscriptions_with_supplier SET (security_invoker = true);
  END IF;
END $$;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.views WHERE table_schema = 'public' AND table_name = 'subscription_payments') THEN
    ALTER VIEW subscription_payments SET (security_invoker = true);
  END IF;
END $$;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.views WHERE table_schema = 'public' AND table_name = 'mission_payment_summary') THEN
    ALTER VIEW mission_payment_summary SET (security_invoker = true);
  END IF;
END $$;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.views WHERE table_schema = 'public' AND table_name = 'entity_tags') THEN
    ALTER VIEW entity_tags SET (security_invoker = true);
  END IF;
END $$;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.views WHERE table_schema = 'public' AND table_name = 'client_balances') THEN
    ALTER VIEW client_balances SET (security_invoker = true);
  END IF;
END $$;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.views WHERE table_schema = 'public' AND table_name = 'user_task_template_categories') THEN
    ALTER VIEW user_task_template_categories SET (security_invoker = true);
  END IF;
END $$;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.views WHERE table_schema = 'public' AND table_name = 'verifolio_missions') THEN
    ALTER VIEW verifolio_missions SET (security_invoker = true);
  END IF;
END $$;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.views WHERE table_schema = 'public' AND table_name = 'supplier_invoice_payment_summary') THEN
    ALTER VIEW supplier_invoice_payment_summary SET (security_invoker = true);
  END IF;
END $$;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.views WHERE table_schema = 'public' AND table_name = 'entity_badges') THEN
    ALTER VIEW entity_badges SET (security_invoker = true);
  END IF;
END $$;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.views WHERE table_schema = 'public' AND table_name = 'unassociated_supplier_payments') THEN
    ALTER VIEW unassociated_supplier_payments SET (security_invoker = true);
  END IF;
END $$;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.views WHERE table_schema = 'public' AND table_name = 'pending_supplier_invoices') THEN
    ALTER VIEW pending_supplier_invoices SET (security_invoker = true);
  END IF;
END $$;
