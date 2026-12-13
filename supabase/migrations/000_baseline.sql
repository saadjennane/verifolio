-- ============================================================================
-- 000 — Baseline: exact schema of production (public schema) on 2026-12-13
--
-- Generated with pg_restore --schema-only -n public from the backup taken
-- before the reset. It replaces migrations 000–100 (kept for history in
-- supabase/migrations_archive/), which no longer replayed on an empty
-- database: some had been applied by hand in a different order, others
-- never (e.g. 047 recreated delivery_notes).
-- Do not edit: add new migrations after 104 instead.
-- ============================================================================

--
-- PostgreSQL database dump
--


-- Dumped from database version 17.6
-- Dumped by pg_dump version 17.12 (Homebrew)

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET transaction_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: client_type; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.client_type AS ENUM (
    'particulier',
    'entreprise'
);


--
-- Name: custom_field_scope; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.custom_field_scope AS ENUM (
    'company',
    'client',
    'document',
    'supplier'
);


--
-- Name: custom_field_type; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.custom_field_type AS ENUM (
    'text'
);


--
-- Name: doc_type; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.doc_type AS ENUM (
    'quote',
    'invoice'
);


--
-- Name: entity_type; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.entity_type AS ENUM (
    'company',
    'client',
    'quote',
    'invoice'
);


--
-- Name: job_profile_category; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.job_profile_category AS ENUM (
    'event',
    'b2b',
    'tech',
    'creative',
    'field',
    'admin',
    'other'
);


--
-- Name: job_variable_type; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.job_variable_type AS ENUM (
    'text',
    'number',
    'duration',
    'select',
    'boolean'
);


--
-- Name: proposal_block_type; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.proposal_block_type AS ENUM (
    'text',
    'text_two_columns',
    'image',
    'video',
    'image_text_left',
    'image_text_right',
    'table',
    'separator'
);


--
-- Name: template_block_type; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.template_block_type AS ENUM (
    'company_logo',
    'company_contact',
    'company_field',
    'client_contact',
    'client_field',
    'document_field',
    'legal_text',
    'notes',
    'items_table',
    'totals_table'
);


--
-- Name: template_zone; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.template_zone AS ENUM (
    'header',
    'doc_info',
    'client',
    'items',
    'totals',
    'footer'
);


--
-- Name: user_variable_type; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.user_variable_type AS ENUM (
    'text',
    'number',
    'date_or_period'
);


--
-- Name: variable_source; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.variable_source AS ENUM (
    'seed',
    'custom'
);


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: tasks; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.tasks (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    title text NOT NULL,
    description text,
    due_date date,
    status text DEFAULT 'open'::text NOT NULL,
    entity_type text,
    entity_id uuid,
    is_system boolean DEFAULT false NOT NULL,
    completed_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    wait_reason text,
    owner_scope text DEFAULT 'me'::text NOT NULL,
    owner_entity_id uuid,
    category text DEFAULT 'Sans catégorie'::text NOT NULL,
    subgroup text,
    CONSTRAINT tasks_entity_type_check CHECK ((entity_type = ANY (ARRAY['deal'::text, 'mission'::text, 'client'::text, 'contact'::text, 'invoice'::text]))),
    CONSTRAINT tasks_owner_scope_check CHECK ((owner_scope = ANY (ARRAY['me'::text, 'client'::text, 'supplier'::text]))),
    CONSTRAINT tasks_status_check CHECK ((status = ANY (ARRAY['open'::text, 'en_attente'::text, 'done'::text])))
);


--
-- Name: COLUMN tasks.wait_reason; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.tasks.wait_reason IS 'Raison d''attente optionnelle, pertinente uniquement quand status = en_attente. Conservée en historique même si status change.';


--
-- Name: COLUMN tasks.owner_scope; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.tasks.owner_scope IS 'Qui est responsable/bloquant: me (freelance), client, supplier';


--
-- Name: COLUMN tasks.owner_entity_id; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.tasks.owner_entity_id IS 'ID du client ou fournisseur si owner_scope != me';


--
-- Name: COLUMN tasks.category; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.tasks.category IS 'Catégorie pour regroupement visuel des tâches';


--
-- Name: COLUMN tasks.subgroup; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.tasks.subgroup IS 'Sous-groupe optionnel au sein de la catégorie';


--
-- Name: apply_task_template(uuid, text, uuid, date, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.apply_task_template(p_template_id uuid, p_entity_type text, p_entity_id uuid, p_reference_date date, p_user_id uuid) RETURNS SETOF public.tasks
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_item RECORD;
  v_new_task tasks%ROWTYPE;
BEGIN
  -- Verify template exists and belongs to user
  IF NOT EXISTS (
    SELECT 1 FROM task_templates
    WHERE id = p_template_id AND user_id = p_user_id
  ) THEN
    RAISE EXCEPTION 'Template not found or access denied';
  END IF;

  -- Create tasks for each template item
  FOR v_item IN
    SELECT * FROM task_template_items
    WHERE template_id = p_template_id
    ORDER BY sort_order
  LOOP
    INSERT INTO tasks (
      user_id,
      title,
      description,
      due_date,
      status,
      entity_type,
      entity_id,
      is_system,
      owner_scope,
      category,
      subgroup
    ) VALUES (
      p_user_id,
      v_item.title,
      v_item.description,
      p_reference_date + v_item.day_offset,
      'open',
      p_entity_type,
      p_entity_id,
      false,
      v_item.owner_scope,
      v_item.category,
      v_item.subgroup
    )
    RETURNING * INTO v_new_task;

    RETURN NEXT v_new_task;
  END LOOP;

  RETURN;
END;
$$;


--
-- Name: associate_payment_to_invoice(uuid, uuid, numeric); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.associate_payment_to_invoice(p_payment_id uuid, p_invoice_id uuid, p_amount numeric DEFAULT NULL::numeric) RETURNS jsonb
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
DECLARE
  v_payment payments%ROWTYPE;
  v_invoice invoices%ROWTYPE;
  v_remaining DECIMAL;
  v_to_allocate DECIMAL;
  v_new_invoice_status TEXT;
BEGIN
  -- Recuperer le paiement
  SELECT * INTO v_payment FROM payments WHERE id = p_payment_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Paiement non trouve');
  END IF;

  -- Verifier que le paiement n'est pas deja associe
  IF v_payment.invoice_id IS NOT NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Paiement deja associe a une facture');
  END IF;

  -- Recuperer la facture
  SELECT * INTO v_invoice FROM invoices WHERE id = p_invoice_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Facture non trouvee');
  END IF;

  -- Verifier que client correspond
  IF v_payment.client_id != v_invoice.client_id THEN
    RETURN jsonb_build_object('success', false, 'error', 'Le client du paiement ne correspond pas a la facture');
  END IF;

  -- Calculer le reste a payer
  SELECT v_invoice.total_ttc - COALESCE(SUM(amount), 0)
  INTO v_remaining
  FROM payments
  WHERE invoice_id = p_invoice_id AND payment_type = 'payment';

  -- Montant a affecter
  v_to_allocate := COALESCE(p_amount, LEAST(v_payment.amount, v_remaining));

  IF v_to_allocate <= 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'Facture deja payee');
  END IF;

  IF v_to_allocate > v_payment.amount THEN
    RETURN jsonb_build_object('success', false, 'error', 'Montant superieur au paiement disponible');
  END IF;

  -- Mettre a jour le paiement
  UPDATE payments
  SET
    invoice_id = p_invoice_id,
    payment_type = 'payment'
  WHERE id = p_payment_id;

  -- Calculer le nouveau solde et mettre a jour le statut de la facture
  SELECT v_invoice.total_ttc - COALESCE(SUM(amount), 0)
  INTO v_remaining
  FROM payments
  WHERE invoice_id = p_invoice_id AND payment_type = 'payment';

  IF v_remaining <= 0 THEN
    v_new_invoice_status := 'payee';
  ELSIF v_remaining < v_invoice.total_ttc THEN
    v_new_invoice_status := 'partielle';
  ELSE
    v_new_invoice_status := v_invoice.status;
  END IF;

  UPDATE invoices
  SET status = v_new_invoice_status
  WHERE id = p_invoice_id;

  RETURN jsonb_build_object(
    'success', true,
    'allocated', v_to_allocate,
    'remaining', v_remaining,
    'new_status', v_new_invoice_status
  );
END;
$$;


--
-- Name: associate_payment_to_supplier_invoice(uuid, uuid, numeric); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.associate_payment_to_supplier_invoice(p_payment_id uuid, p_supplier_invoice_id uuid, p_amount numeric DEFAULT NULL::numeric) RETURNS jsonb
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
DECLARE
  v_payment payments%ROWTYPE;
  v_invoice supplier_invoices%ROWTYPE;
  v_remaining DECIMAL;
  v_to_allocate DECIMAL;
  v_new_invoice_status TEXT;
BEGIN
  -- Recuperer le paiement
  SELECT * INTO v_payment FROM payments WHERE id = p_payment_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Paiement non trouve');
  END IF;

  -- Verifier que le paiement n'est pas deja associe
  IF v_payment.supplier_invoice_id IS NOT NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Paiement deja associe a une facture');
  END IF;

  -- Recuperer la facture fournisseur
  SELECT * INTO v_invoice FROM supplier_invoices WHERE id = p_supplier_invoice_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Facture fournisseur non trouvee');
  END IF;

  -- Verifier que fournisseur correspond
  IF v_payment.supplier_id != v_invoice.supplier_id THEN
    RETURN jsonb_build_object('success', false, 'error', 'Le fournisseur du paiement ne correspond pas a la facture');
  END IF;

  -- Calculer le reste a payer
  SELECT v_invoice.total_ttc - COALESCE(SUM(amount), 0)
  INTO v_remaining
  FROM payments
  WHERE supplier_invoice_id = p_supplier_invoice_id AND payment_type = 'supplier_payment';

  -- Montant a affecter
  v_to_allocate := COALESCE(p_amount, LEAST(v_payment.amount, v_remaining));

  IF v_to_allocate <= 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'Facture deja payee');
  END IF;

  IF v_to_allocate > v_payment.amount THEN
    RETURN jsonb_build_object('success', false, 'error', 'Montant superieur au paiement disponible');
  END IF;

  -- Mettre a jour le paiement
  UPDATE payments
  SET
    supplier_invoice_id = p_supplier_invoice_id,
    payment_type = 'supplier_payment'
  WHERE id = p_payment_id;

  -- Calculer le nouveau solde et mettre a jour le statut de la facture
  SELECT v_invoice.total_ttc - COALESCE(SUM(amount), 0)
  INTO v_remaining
  FROM payments
  WHERE supplier_invoice_id = p_supplier_invoice_id AND payment_type = 'supplier_payment';

  IF v_remaining <= 0 THEN
    v_new_invoice_status := 'paid';
  ELSIF v_remaining < v_invoice.total_ttc THEN
    v_new_invoice_status := 'partial';
  ELSE
    v_new_invoice_status := v_invoice.status;
  END IF;

  UPDATE supplier_invoices
  SET status = v_new_invoice_status
  WHERE id = p_supplier_invoice_id;

  RETURN jsonb_build_object(
    'success', true,
    'allocated', v_to_allocate,
    'remaining', v_remaining,
    'new_status', v_new_invoice_status
  );
END;
$$;


--
-- Name: auto_complete_subscription_payments(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.auto_complete_subscription_payments() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
  -- Quand on met a jour un abonnement, verifier les paiements schedules
  IF NEW.auto_debit = true AND NEW.status = 'active' THEN
    UPDATE payments
    SET payment_status = 'completed'
    WHERE subscription_id = NEW.id
    AND payment_type = 'subscription'
    AND payment_status = 'scheduled'
    AND payment_date <= CURRENT_DATE;
  END IF;

  RETURN NEW;
END;
$$;


--
-- Name: auto_complete_task_mission_invoiced(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.auto_complete_task_mission_invoiced() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
  IF NEW.status = 'invoiced' AND (OLD.status IS NULL OR OLD.status != 'invoiced') THEN
    -- Marquer la task "Facturer la mission" comme done
    UPDATE tasks
    SET status = 'done'
    WHERE user_id = NEW.user_id
      AND entity_type = 'mission'
      AND entity_id = NEW.id
      AND title = 'Facturer la mission'
      AND status = 'open'
      AND is_system = true;
  END IF;

  RETURN NEW;
END;
$$;


--
-- Name: auto_fill_mission_id_review(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.auto_fill_mission_id_review() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
DECLARE
  v_mission_id UUID;
BEGIN
  IF NEW.mission_id IS NULL THEN
    -- Récupérer mission_id depuis review_request
    SELECT rr.mission_id INTO v_mission_id
    FROM review_requests rr
    WHERE rr.id = NEW.review_request_id;

    NEW.mission_id = v_mission_id;
  END IF;

  RETURN NEW;
END;
$$;


--
-- Name: auto_fill_mission_id_review_request(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.auto_fill_mission_id_review_request() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
DECLARE
  v_mission_id UUID;
BEGIN
  IF NEW.mission_id IS NULL AND NEW.invoice_id IS NOT NULL THEN
    -- Récupérer mission_id depuis invoice
    SELECT mi.mission_id INTO v_mission_id
    FROM mission_invoices mi
    WHERE mi.invoice_id = NEW.invoice_id
    LIMIT 1;

    NEW.mission_id = v_mission_id;
  END IF;

  RETURN NEW;
END;
$$;


--
-- Name: auto_link_proposal_to_deal(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.auto_link_proposal_to_deal() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
  -- Si la proposition a un deal_id, créer automatiquement l'entrée dans deal_documents
  IF NEW.deal_id IS NOT NULL THEN
    INSERT INTO deal_documents (deal_id, document_type, proposal_id)
    VALUES (NEW.deal_id, 'proposal', NEW.id)
    ON CONFLICT (deal_id, document_type, quote_id, proposal_id) DO NOTHING;
  END IF;

  RETURN NEW;
END;
$$;


--
-- Name: FUNCTION auto_link_proposal_to_deal(); Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON FUNCTION public.auto_link_proposal_to_deal() IS 'Auto-lie une proposition à son deal dans deal_documents';


--
-- Name: auto_link_quote_to_deal(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.auto_link_quote_to_deal() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
  -- Si le devis a un deal_id, créer automatiquement l'entrée dans deal_documents
  IF NEW.deal_id IS NOT NULL THEN
    INSERT INTO deal_documents (deal_id, document_type, quote_id)
    VALUES (NEW.deal_id, 'quote', NEW.id)
    ON CONFLICT (deal_id, document_type, quote_id, proposal_id) DO NOTHING;
  END IF;

  RETURN NEW;
END;
$$;


--
-- Name: FUNCTION auto_link_quote_to_deal(); Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON FUNCTION public.auto_link_quote_to_deal() IS 'Auto-lie un devis à son deal dans deal_documents';


--
-- Name: auto_set_default_activity(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.auto_set_default_activity() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
  -- Si c'est la première activité de l'utilisateur, la mettre par défaut
  IF NOT EXISTS (
    SELECT 1 FROM user_activities
    WHERE user_id = NEW.user_id AND id != NEW.id
  ) THEN
    NEW.is_default := true;
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: calculate_next_due_date(date, text, integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.calculate_next_due_date(p_date date, p_frequency text, p_frequency_days integer DEFAULT NULL::integer) RETURNS date
    LANGUAGE plpgsql IMMUTABLE
    SET search_path TO 'public'
    AS $$
BEGIN
  RETURN CASE p_frequency
    WHEN 'monthly' THEN p_date + INTERVAL '1 month'
    WHEN 'quarterly' THEN p_date + INTERVAL '3 months'
    WHEN 'yearly' THEN p_date + INTERVAL '1 year'
    WHEN 'custom' THEN p_date + (p_frequency_days || ' days')::INTERVAL
    ELSE p_date + INTERVAL '1 month'
  END;
END;
$$;


--
-- Name: check_deal_late_badge(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.check_deal_late_badge(p_deal_id uuid) RETURNS boolean
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
DECLARE
  v_is_late BOOLEAN := false;
  v_has_overdue_tasks BOOLEAN;
  v_has_overdue_missions BOOLEAN;
  v_has_overdue_invoices BOOLEAN;
BEGIN
  -- Vérifier les tâches échues liées au deal
  SELECT EXISTS (
    SELECT 1 FROM tasks
    WHERE entity_type = 'deal'
    AND entity_id = p_deal_id
    AND status = 'open'
    AND due_date < CURRENT_DATE
  ) INTO v_has_overdue_tasks;

  -- Vérifier les missions en retard liées au deal
  SELECT EXISTS (
    SELECT 1 FROM missions
    WHERE deal_id = p_deal_id
    AND status IN ('in_progress', 'delivered', 'to_invoice')
    AND (
      (delivered_at IS NULL AND started_at < CURRENT_DATE - INTERVAL '30 days')
      OR (to_invoice_at IS NOT NULL AND to_invoice_at < CURRENT_DATE AND invoiced_at IS NULL)
    )
  ) INTO v_has_overdue_missions;

  -- Vérifier les factures impayées échues
  SELECT EXISTS (
    SELECT 1 FROM invoices i
    JOIN deal_documents dd ON dd.invoice_id = i.id
    WHERE dd.deal_id = p_deal_id
    AND i.status != 'payee'
    AND i.date_echeance < CURRENT_DATE
  ) INTO v_has_overdue_invoices;

  v_is_late := v_has_overdue_tasks OR v_has_overdue_missions OR v_has_overdue_invoices;

  RETURN v_is_late;
END;
$$;


--
-- Name: check_invoice_has_mission(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.check_invoice_has_mission() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
  -- Cette fonction sera appelée APRÈS l'insertion
  -- Elle vérifie que la facture est bien liée à une mission
  -- Si non, on lève une erreur (mais on laisse l'application gérer cela)

  -- Pour l'instant, on ne bloque pas côté DB car cela casserait les flux existants
  -- La validation est faite côté API

  RETURN NEW;
END;
$$;


--
-- Name: check_max_activity_variables(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.check_max_activity_variables() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
  IF (SELECT COUNT(*) FROM user_activity_variables WHERE activity_id = NEW.activity_id) >= 20 THEN
    RAISE EXCEPTION 'Une activité ne peut pas avoir plus de 20 variables';
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: check_max_user_activities(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.check_max_user_activities() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
  IF (SELECT COUNT(*) FROM user_activities WHERE user_id = NEW.user_id) >= 10 THEN
    RAISE EXCEPTION 'Un utilisateur ne peut pas avoir plus de 10 activités';
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: check_max_variables_per_profile(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.check_max_variables_per_profile() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
  IF (SELECT COUNT(*) FROM job_profile_variables WHERE profile_id = NEW.profile_id) >= 5 THEN
    IF TG_OP = 'INSERT' THEN
      RAISE EXCEPTION 'Un profil métier ne peut pas avoir plus de 5 variables suggérées';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: check_mission_payment_status(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.check_mission_payment_status() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
DECLARE
  v_mission_id UUID;
  v_unpaid_count INT;
BEGIN
  -- Trouver la mission liée à cette facture
  SELECT mi.mission_id INTO v_mission_id
  FROM mission_invoices mi
  WHERE mi.invoice_id = COALESCE(NEW.invoice_id, OLD.invoice_id);

  IF v_mission_id IS NOT NULL THEN
    -- Compter les factures non entièrement payées
    SELECT COUNT(*) INTO v_unpaid_count
    FROM mission_invoices mi
    JOIN invoice_payment_summary ips ON ips.id = mi.invoice_id
    WHERE mi.mission_id = v_mission_id
    AND ips.remaining > 0;

    -- Si toutes les factures sont payées, passer la mission à 'paid'
    IF v_unpaid_count = 0 THEN
      UPDATE missions
      SET status = 'paid', paid_at = NOW()
      WHERE id = v_mission_id
      AND status = 'invoiced';
    -- Si un paiement est supprimé/modifié et qu'il reste du solde, revenir à 'invoiced'
    ELSIF TG_OP IN ('DELETE', 'UPDATE') THEN
      UPDATE missions
      SET status = 'invoiced', paid_at = NULL
      WHERE id = v_mission_id
      AND status = 'paid';
    END IF;
  END IF;

  RETURN COALESCE(NEW, OLD);
END;
$$;


--
-- Name: complete_subscription_payment(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.complete_subscription_payment(p_payment_id uuid) RETURNS boolean
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
DECLARE
  v_subscription_id UUID;
  v_payment_date DATE;
  v_frequency TEXT;
  v_frequency_days INT;
BEGIN
  -- Recuperer les infos du paiement
  SELECT p.subscription_id, p.payment_date, s.frequency, s.frequency_days
  INTO v_subscription_id, v_payment_date, v_frequency, v_frequency_days
  FROM payments p
  JOIN subscriptions s ON s.id = p.subscription_id
  WHERE p.id = p_payment_id
  AND p.payment_type = 'subscription'
  AND p.payment_status IN ('pending', 'scheduled');

  IF v_subscription_id IS NULL THEN
    RETURN FALSE;
  END IF;

  -- Marquer comme complete
  UPDATE payments
  SET payment_status = 'completed'
  WHERE id = p_payment_id;

  -- Avancer next_due_date si necessaire
  UPDATE subscriptions
  SET next_due_date = calculate_next_due_date(
    v_payment_date,
    v_frequency,
    v_frequency_days
  )
  WHERE id = v_subscription_id
  AND next_due_date <= v_payment_date;

  RETURN TRUE;
END;
$$;


--
-- Name: copy_seed_variables_to_activity(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.copy_seed_variables_to_activity() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
DECLARE
  v_record RECORD;
  v_type user_variable_type;
BEGIN
  -- Pour chaque variable du job_profile
  FOR v_record IN
    SELECT key, label, type, position
    FROM job_profile_variables
    WHERE profile_id = NEW.job_profile_id
    ORDER BY position
  LOOP
    -- Mapper les types seed vers nos types restreints
    -- text, number, duration -> text, number, date_or_period
    CASE v_record.type::text
      WHEN 'number' THEN v_type := 'number';
      WHEN 'duration' THEN v_type := 'date_or_period';
      WHEN 'date_or_period' THEN v_type := 'date_or_period';
      ELSE v_type := 'text';
    END CASE;

    -- Insérer la variable copiée
    INSERT INTO user_activity_variables (
      user_id,
      activity_id,
      key,
      label,
      type,
      source,
      is_active,
      sort_order
    ) VALUES (
      NEW.user_id,
      NEW.id,
      v_record.key,
      v_record.label,
      v_type,
      'seed',
      true,
      v_record.position
    );
  END LOOP;

  RETURN NEW;
END;
$$;


--
-- Name: create_ai_suggestion(uuid, text, text, text, text, text, uuid, jsonb, jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.create_ai_suggestion(p_user_id uuid, p_type text, p_priority text, p_title text, p_description text, p_entity_type text DEFAULT NULL::text, p_entity_id uuid DEFAULT NULL::uuid, p_suggested_action jsonb DEFAULT NULL::jsonb, p_context jsonb DEFAULT NULL::jsonb) RETURNS uuid
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
DECLARE
  v_suggestion_id UUID;
BEGIN
  INSERT INTO ai_suggestions (
    user_id,
    suggestion_type,
    priority,
    title,
    description,
    entity_type,
    entity_id,
    suggested_action,
    context
  ) VALUES (
    p_user_id,
    p_type,
    p_priority,
    p_title,
    p_description,
    p_entity_type,
    p_entity_id,
    p_suggested_action,
    p_context
  )
  RETURNING id INTO v_suggestion_id;

  RETURN v_suggestion_id;
END;
$$;


--
-- Name: FUNCTION create_ai_suggestion(p_user_id uuid, p_type text, p_priority text, p_title text, p_description text, p_entity_type text, p_entity_id uuid, p_suggested_action jsonb, p_context jsonb); Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON FUNCTION public.create_ai_suggestion(p_user_id uuid, p_type text, p_priority text, p_title text, p_description text, p_entity_type text, p_entity_id uuid, p_suggested_action jsonb, p_context jsonb) IS 'Crée une nouvelle suggestion IA pour un utilisateur';


--
-- Name: create_default_proposal_page(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.create_default_proposal_page() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
DECLARE
  v_page_id UUID;
  v_section_id UUID;
BEGIN
  -- Créer la première page
  INSERT INTO proposal_pages (proposal_id, title, sort_order)
  VALUES (NEW.id, 'Introduction', 0)
  RETURNING id INTO v_page_id;

  -- Créer une section par défaut
  INSERT INTO proposal_page_sections (page_id, title, sort_order)
  VALUES (v_page_id, 'Présentation', 0)
  RETURNING id INTO v_section_id;

  -- Créer un bloc texte par défaut
  INSERT INTO proposal_blocks (section_id, type, content, sort_order)
  VALUES (
    v_section_id,
    'text',
    '{"html": "<h1>Votre proposition</h1><p>Commencez à rédiger votre proposition ici...</p>"}',
    0
  );

  RETURN NEW;
END;
$$;


--
-- Name: create_system_task(uuid, text, text, text, uuid, date); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.create_system_task(p_user_id uuid, p_title text, p_description text, p_entity_type text, p_entity_id uuid, p_due_date date DEFAULT NULL::date) RETURNS uuid
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
DECLARE
  v_task_id UUID;
  v_existing_task_id UUID;
BEGIN
  -- Vérifier si une task similaire existe déjà (open, même entité, même titre)
  SELECT id INTO v_existing_task_id
  FROM tasks
  WHERE user_id = p_user_id
    AND entity_type = p_entity_type
    AND entity_id = p_entity_id
    AND title = p_title
    AND status = 'open'
    AND is_system = true
  LIMIT 1;

  IF v_existing_task_id IS NOT NULL THEN
    RETURN v_existing_task_id;
  END IF;

  -- Créer la task
  INSERT INTO tasks (user_id, title, description, entity_type, entity_id, is_system, due_date)
  VALUES (p_user_id, p_title, p_description, p_entity_type, p_entity_id, true, p_due_date)
  RETURNING id INTO v_task_id;

  RETURN v_task_id;
END;
$$;


--
-- Name: days_between(timestamp with time zone, timestamp with time zone); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.days_between(p_start_date timestamp with time zone, p_end_date timestamp with time zone) RETURNS integer
    LANGUAGE plpgsql IMMUTABLE
    SET search_path TO 'public'
    AS $$
BEGIN
  RETURN EXTRACT(DAY FROM (p_end_date - p_start_date))::INT;
END;
$$;


--
-- Name: FUNCTION days_between(p_start_date timestamp with time zone, p_end_date timestamp with time zone); Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON FUNCTION public.days_between(p_start_date timestamp with time zone, p_end_date timestamp with time zone) IS 'Calcule le nombre de jours entre deux dates';


--
-- Name: deal_has_quote(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.deal_has_quote(p_deal_id uuid) RETURNS boolean
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
DECLARE
  v_quote_count INTEGER;
BEGIN
  SELECT COUNT(*) INTO v_quote_count
  FROM quotes
  WHERE deal_id = p_deal_id;

  RETURN v_quote_count > 0;
END;
$$;


--
-- Name: deal_is_late(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.deal_is_late(p_deal_id uuid) RETURNS boolean
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
DECLARE
  v_deal_status TEXT;
  v_has_overdue_tasks BOOLEAN := false;
  v_has_overdue_missions BOOLEAN := false;
  v_has_overdue_invoices BOOLEAN := false;
  v_is_late BOOLEAN := false;
BEGIN
  -- Récupérer le statut du deal
  SELECT status INTO v_deal_status
  FROM deals
  WHERE id = p_deal_id;

  -- Un deal LOST ou ARCHIVED n'est jamais en retard
  IF v_deal_status IN ('lost', 'archived') THEN
    RETURN false;
  END IF;

  -- Vérifier les tâches en retard
  -- IMPORTANT: tasks utilise entity_type/entity_id, pas deal_id directement
  SELECT EXISTS (
    SELECT 1 FROM tasks
    WHERE entity_type = 'deal'
    AND entity_id = p_deal_id
    AND status != 'done'
    AND due_date IS NOT NULL
    AND due_date < CURRENT_DATE
  ) INTO v_has_overdue_tasks;

  -- Vérifier les missions en retard
  SELECT EXISTS (
    SELECT 1 FROM missions
    WHERE deal_id = p_deal_id
    AND status IN ('in_progress', 'delivered', 'to_invoice')
    AND (
      (delivered_at IS NULL AND started_at < CURRENT_DATE - INTERVAL '30 days')
      OR (to_invoice_at IS NOT NULL AND to_invoice_at < CURRENT_DATE AND invoiced_at IS NULL)
    )
  ) INTO v_has_overdue_missions;

  -- Vérifier les factures impayées échues
  -- IMPORTANT: Les factures sont liées aux missions via invoices.mission_id
  SELECT EXISTS (
    SELECT 1 FROM invoices i
    JOIN missions m ON m.id = i.mission_id
    WHERE m.deal_id = p_deal_id
    AND i.status != 'payee'
    AND i.date_echeance IS NOT NULL
    AND i.date_echeance < CURRENT_DATE
  ) INTO v_has_overdue_invoices;

  v_is_late := v_has_overdue_tasks OR v_has_overdue_missions OR v_has_overdue_invoices;

  RETURN v_is_late;
END;
$$;


--
-- Name: detect_invoice_reminder_suggestions(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.detect_invoice_reminder_suggestions() RETURNS void
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
DECLARE
  v_invoice RECORD;
BEGIN
  FOR v_invoice IN
    SELECT
      i.id,
      i.user_id,
      i.numero,
      i.date_emission
    FROM invoices i
    WHERE i.status = 'sent'
      AND i.date_emission < NOW() - INTERVAL '10 days'
      AND NOT EXISTS (
        SELECT 1 FROM ai_suggestions s
        WHERE s.entity_type = 'invoice'
          AND s.entity_id = i.id
          AND s.suggestion_type = 'reminder'
          AND s.status = 'pending'
      )
  LOOP
    PERFORM create_ai_suggestion(
      v_invoice.user_id,
      'reminder',
      'medium',
      'Relance client suggérée',
      'La facture ' || v_invoice.numero || ' a été envoyée il y a plus de 10 jours. Souhaites-tu relancer le client ?',
      'invoice',
      v_invoice.id,
      jsonb_build_object('type', 'send_reminder_email', 'invoice_id', v_invoice.id),
      jsonb_build_object('sent_days_ago', EXTRACT(DAY FROM NOW() - v_invoice.date_emission))
    );
  END LOOP;
END;
$$;


--
-- Name: FUNCTION detect_invoice_reminder_suggestions(); Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON FUNCTION public.detect_invoice_reminder_suggestions() IS 'Détecte les factures envoyées nécessitant une relance';


--
-- Name: detect_invoice_suggestions(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.detect_invoice_suggestions() RETURNS void
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
DECLARE
  v_mission RECORD;
BEGIN
  FOR v_mission IN
    SELECT
      m.id,
      m.user_id,
      m.title,
      m.delivered_at
    FROM missions m
    WHERE m.status = 'to_invoice'
      AND m.delivered_at IS NOT NULL
      AND m.delivered_at < NOW() - INTERVAL '7 days'
      AND NOT EXISTS (
        SELECT 1 FROM ai_suggestions s
        WHERE s.entity_type = 'mission'
          AND s.entity_id = m.id
          AND s.suggestion_type = 'action'
          AND s.status = 'pending'
          AND s.suggested_action->>'type' = 'generate_invoice'
      )
  LOOP
    PERFORM create_ai_suggestion(
      v_mission.user_id,
      'action',
      'medium',
      'Mission livrée - Facturation suggérée',
      'La mission "' || v_mission.title || '" a été livrée il y a plus de 7 jours. Souhaites-tu générer la facture ?',
      'mission',
      v_mission.id,
      jsonb_build_object('type', 'generate_invoice', 'mission_id', v_mission.id),
      jsonb_build_object('delivered_days_ago', EXTRACT(DAY FROM NOW() - v_mission.delivered_at))
    );
  END LOOP;
END;
$$;


--
-- Name: FUNCTION detect_invoice_suggestions(); Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON FUNCTION public.detect_invoice_suggestions() IS 'Détecte les missions livrées qui devraient être facturées';


--
-- Name: detect_review_request_suggestions(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.detect_review_request_suggestions() RETURNS void
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
DECLARE
  v_mission RECORD;
BEGIN
  FOR v_mission IN
    SELECT
      m.id,
      m.user_id,
      m.title,
      m.invoiced_at
    FROM missions m
    WHERE m.status = 'invoiced'
      AND m.invoiced_at IS NOT NULL
      AND m.invoiced_at < NOW() - INTERVAL '14 days'
      AND NOT EXISTS (
        SELECT 1 FROM review_requests rr
        WHERE rr.user_id = m.user_id
          AND EXISTS (
            SELECT 1 FROM invoices i
            JOIN mission_invoices mi ON mi.invoice_id = i.id
            WHERE mi.mission_id = m.id AND rr.invoice_id = i.id
          )
      )
      AND NOT EXISTS (
        SELECT 1 FROM ai_suggestions s
        WHERE s.entity_type = 'mission'
          AND s.entity_id = m.id
          AND s.suggestion_type = 'action'
          AND s.suggested_action->>'type' = 'create_review_request'
          AND s.status = 'pending'
      )
  LOOP
    PERFORM create_ai_suggestion(
      v_mission.user_id,
      'action',
      'low',
      'Demande d''avis client suggérée',
      'La mission "' || v_mission.title || '" est facturée depuis plus de 14 jours. Souhaites-tu demander un avis client ?',
      'mission',
      v_mission.id,
      jsonb_build_object('type', 'create_review_request', 'mission_id', v_mission.id),
      jsonb_build_object('invoiced_days_ago', EXTRACT(DAY FROM NOW() - v_mission.invoiced_at))
    );
  END LOOP;
END;
$$;


--
-- Name: FUNCTION detect_review_request_suggestions(); Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON FUNCTION public.detect_review_request_suggestions() IS 'Détecte les missions facturées pour lesquelles demander un avis';


--
-- Name: detect_urgent_deal_suggestions(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.detect_urgent_deal_suggestions() RETURNS void
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
DECLARE
  v_deal RECORD;
BEGIN
  FOR v_deal IN
    SELECT
      d.id,
      d.user_id,
      d.title,
      d.expected_closing_date
    FROM deals d
    WHERE d.status IN ('draft', 'sent')
      AND d.expected_closing_date IS NOT NULL
      AND d.expected_closing_date BETWEEN NOW() AND NOW() + INTERVAL '7 days'
      AND NOT EXISTS (
        SELECT 1 FROM deal_badges db
        WHERE db.deal_id = d.id AND db.badge = 'urgent'
      )
      AND NOT EXISTS (
        SELECT 1 FROM ai_suggestions s
        WHERE s.entity_type = 'deal'
          AND s.entity_id = d.id
          AND s.suggestion_type = 'warning'
          AND s.status = 'pending'
      )
  LOOP
    PERFORM create_ai_suggestion(
      v_deal.user_id,
      'warning',
      'high',
      'Deal urgent - Date de clôture proche',
      'Le deal "' || v_deal.title || '" a une date de clôture dans moins de 7 jours. Souhaites-tu le marquer comme URGENT ?',
      'deal',
      v_deal.id,
      jsonb_build_object('type', 'add_urgent_badge', 'deal_id', v_deal.id),
      jsonb_build_object('days_until_closing', EXTRACT(DAY FROM v_deal.expected_closing_date - NOW()))
    );
  END LOOP;
END;
$$;


--
-- Name: FUNCTION detect_urgent_deal_suggestions(); Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON FUNCTION public.detect_urgent_deal_suggestions() IS 'Détecte les deals avec date de clôture proche';


--
-- Name: dissociate_payment_from_invoice(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.dissociate_payment_from_invoice(p_payment_id uuid) RETURNS jsonb
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
DECLARE
  v_payment payments%ROWTYPE;
  v_invoice_id UUID;
  v_supplier_invoice_id UUID;
BEGIN
  SELECT * INTO v_payment FROM payments WHERE id = p_payment_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Paiement non trouve');
  END IF;

  v_invoice_id := v_payment.invoice_id;
  v_supplier_invoice_id := v_payment.supplier_invoice_id;

  -- Dissocier
  UPDATE payments
  SET
    invoice_id = NULL,
    supplier_invoice_id = NULL,
    payment_type = CASE
      WHEN v_payment.payment_type = 'payment' THEN 'advance'
      WHEN v_payment.payment_type = 'supplier_payment' THEN 'supplier_advance'
      ELSE v_payment.payment_type
    END
  WHERE id = p_payment_id;

  -- Mettre a jour le statut de la facture si necessaire
  IF v_invoice_id IS NOT NULL THEN
    PERFORM update_invoice_status_from_payments(v_invoice_id);
  END IF;

  IF v_supplier_invoice_id IS NOT NULL THEN
    PERFORM update_supplier_invoice_status_from_payments(v_supplier_invoice_id);
  END IF;

  RETURN jsonb_build_object('success', true);
END;
$$;


--
-- Name: ensure_single_default_review_template(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.ensure_single_default_review_template() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
  IF NEW.is_default = true THEN
    UPDATE review_templates
    SET is_default = false
    WHERE user_id = NEW.user_id
      AND id != NEW.id
      AND is_default = true;
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: generate_bl_number(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.generate_bl_number(p_user_id uuid) RETURNS text
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
DECLARE
  v_count INTEGER;
  v_year TEXT;
BEGIN
  v_year := to_char(now(), 'YYYY');

  SELECT COUNT(*) + 1 INTO v_count
  FROM delivery_notes
  WHERE user_id = p_user_id
    AND date_emission >= date_trunc('year', now());

  RETURN 'BL-' || v_year || '-' || lpad(v_count::TEXT, 4, '0');
END;
$$;


--
-- Name: generate_document_number(text, integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.generate_document_number(p_prefix text, p_year integer DEFAULT (EXTRACT(year FROM CURRENT_DATE))::integer) RETURNS text
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
DECLARE
  v_sequence INT;
  v_number TEXT;
BEGIN
  -- Générer un numéro séquentiel pour l'année
  -- Note: Cette implémentation simple pourrait être améliorée avec une table de séquences
  v_sequence := (RANDOM() * 9000 + 1000)::INT; -- Placeholder, devrait être séquentiel
  v_number := p_prefix || '-' || p_year || '-' || LPAD(v_sequence::TEXT, 4, '0');

  RETURN v_number;
END;
$$;


--
-- Name: FUNCTION generate_document_number(p_prefix text, p_year integer); Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON FUNCTION public.generate_document_number(p_prefix text, p_year integer) IS 'Génère un numéro de document unique avec préfixe et année';


--
-- Name: generate_po_number(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.generate_po_number(p_user_id uuid) RETURNS text
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
DECLARE
  v_count INTEGER;
  v_year TEXT;
BEGIN
  v_year := to_char(now(), 'YYYY');

  SELECT COUNT(*) + 1 INTO v_count
  FROM purchase_orders
  WHERE user_id = p_user_id
    AND date_emission >= date_trunc('year', now());

  RETURN 'PO-' || v_year || '-' || lpad(v_count::TEXT, 4, '0');
END;
$$;


--
-- Name: generate_public_token(integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.generate_public_token(length integer DEFAULT 32) RETURNS text
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
DECLARE
  chars TEXT := 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  result TEXT := '';
  i INTEGER;
BEGIN
  FOR i IN 1..length LOOP
    result := result || substr(chars, floor(random() * length(chars) + 1)::INTEGER, 1);
  END LOOP;
  RETURN result;
END;
$$;


--
-- Name: generate_review_token(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.generate_review_token() RETURNS text
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
  RETURN encode(gen_random_bytes(16), 'hex');
END;
$$;


--
-- Name: generate_subscription_payments(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.generate_subscription_payments(p_user_id uuid DEFAULT NULL::uuid) RETURNS integer
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
DECLARE
  v_subscription RECORD;
  v_count INT := 0;
  v_new_status TEXT;
  v_payment_exists BOOLEAN;
BEGIN
  -- Pour chaque abonnement actif avec echeance dans les 30 jours
  FOR v_subscription IN
    SELECT s.*
    FROM subscriptions s
    WHERE s.status = 'active'
    AND s.next_due_date <= CURRENT_DATE + INTERVAL '30 days'
    AND (p_user_id IS NULL OR s.user_id = p_user_id)
  LOOP
    -- Verifier si le paiement existe deja pour cette echeance
    SELECT EXISTS(
      SELECT 1 FROM payments
      WHERE subscription_id = v_subscription.id
      AND payment_date = v_subscription.next_due_date
    ) INTO v_payment_exists;

    IF NOT v_payment_exists THEN
      -- Determiner le statut selon auto_debit et date
      IF v_subscription.auto_debit THEN
        IF v_subscription.next_due_date <= CURRENT_DATE THEN
          v_new_status := 'completed';
        ELSE
          v_new_status := 'scheduled';
        END IF;
      ELSE
        v_new_status := 'pending';
      END IF;

      -- Creer le paiement
      INSERT INTO payments (
        user_id,
        subscription_id,
        supplier_id,
        amount,
        payment_date,
        payment_method,
        payment_type,
        payment_status,
        notes
      ) VALUES (
        v_subscription.user_id,
        v_subscription.id,
        v_subscription.supplier_id,
        v_subscription.amount,
        v_subscription.next_due_date,
        CASE WHEN v_subscription.auto_debit THEN 'prelevement' ELSE 'virement' END,
        'subscription',
        v_new_status,
        v_subscription.name
      );

      v_count := v_count + 1;

      -- Si echeance passee, avancer next_due_date
      IF v_subscription.next_due_date <= CURRENT_DATE THEN
        UPDATE subscriptions
        SET next_due_date = calculate_next_due_date(
          v_subscription.next_due_date,
          v_subscription.frequency,
          v_subscription.frequency_days
        )
        WHERE id = v_subscription.id;
      END IF;
    END IF;
  END LOOP;

  RETURN v_count;
END;
$$;


--
-- Name: generate_verifolio_slug(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.generate_verifolio_slug(base_name text) RETURNS text
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $_$
DECLARE
  base_slug TEXT;
  final_slug TEXT;
  counter INTEGER := 0;
BEGIN
  -- Normaliser le nom en slug
  base_slug := lower(regexp_replace(
    regexp_replace(
      unaccent(base_name),
      '[^a-zA-Z0-9]+', '-', 'g'
    ),
    '^-|-$', '', 'g'
  ));

  -- Limiter la longueur
  base_slug := left(base_slug, 50);

  -- Chercher un slug unique
  final_slug := base_slug;
  WHILE EXISTS (SELECT 1 FROM verifolio_profiles WHERE slug = final_slug) LOOP
    counter := counter + 1;
    final_slug := base_slug || '-' || counter;
  END LOOP;

  RETURN final_slug;
END;
$_$;


--
-- Name: get_mission_suppliers(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.get_mission_suppliers(p_mission_id uuid) RETURNS TABLE(supplier_id uuid, supplier_nom text)
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
  RETURN QUERY
  SELECT
    ms.supplier_id,
    c.nom
  FROM mission_suppliers ms
  JOIN clients c ON c.id = ms.supplier_id
  WHERE ms.mission_id = p_mission_id
  ORDER BY c.nom;
END;
$$;


--
-- Name: get_mission_tags_for_invoice(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.get_mission_tags_for_invoice(p_invoice_id uuid) RETURNS jsonb
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
DECLARE
  v_tags JSONB;
BEGIN
  SELECT jsonb_agg(jsonb_build_object('tag', mt.tag, 'color', mt.color))
  INTO v_tags
  FROM mission_invoices mi
  JOIN mission_tags mt ON mt.mission_id = mi.mission_id
  WHERE mi.invoice_id = p_invoice_id;

  RETURN COALESCE(v_tags, '[]'::jsonb);
END;
$$;


--
-- Name: get_subscriptions_summary(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.get_subscriptions_summary(p_user_id uuid) RETURNS TABLE(total_monthly numeric, total_yearly numeric, active_count integer, pending_payments integer, overdue_payments integer)
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
  RETURN QUERY
  SELECT
    -- Total mensuel (converti pour uniformite)
    COALESCE(SUM(
      CASE s.frequency
        WHEN 'monthly' THEN s.amount
        WHEN 'quarterly' THEN s.amount / 3
        WHEN 'yearly' THEN s.amount / 12
        WHEN 'custom' THEN s.amount * 30.0 / COALESCE(s.frequency_days, 30)
        ELSE s.amount
      END
    ) FILTER (WHERE s.status = 'active'), 0)::DECIMAL AS total_monthly,

    -- Total annuel
    COALESCE(SUM(
      CASE s.frequency
        WHEN 'monthly' THEN s.amount * 12
        WHEN 'quarterly' THEN s.amount * 4
        WHEN 'yearly' THEN s.amount
        WHEN 'custom' THEN s.amount * 365.0 / COALESCE(s.frequency_days, 30)
        ELSE s.amount * 12
      END
    ) FILTER (WHERE s.status = 'active'), 0)::DECIMAL AS total_yearly,

    -- Nombre actifs
    COUNT(*) FILTER (WHERE s.status = 'active')::INT AS active_count,

    -- Paiements en attente
    (SELECT COUNT(*) FROM payments p
     WHERE p.user_id = p_user_id
     AND p.payment_type = 'subscription'
     AND p.payment_status = 'pending')::INT AS pending_payments,

    -- Paiements en retard
    (SELECT COUNT(*) FROM payments p
     WHERE p.user_id = p_user_id
     AND p.payment_type = 'subscription'
     AND p.payment_status = 'pending'
     AND p.payment_date < CURRENT_DATE)::INT AS overdue_payments

  FROM subscriptions s
  WHERE s.user_id = p_user_id;
END;
$$;


--
-- Name: get_treasury_kpis(uuid, date, date); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.get_treasury_kpis(p_user_id uuid, p_from_date date DEFAULT NULL::date, p_to_date date DEFAULT NULL::date) RETURNS TABLE(total_encaisse numeric, total_decaisse numeric, solde_net numeric, a_encaisser numeric, a_payer numeric, en_retard_encaissement numeric, en_retard_paiement numeric, a_venir_encaissement numeric, a_venir_paiement numeric)
    LANGUAGE plpgsql STABLE
    SET search_path TO 'public'
    AS $$
BEGIN
  RETURN QUERY
  SELECT
    -- Total encaisse (IN) pour la periode
    COALESCE((
      SELECT SUM(tm.amount)
      FROM treasury_movements tm
      WHERE tm.user_id = p_user_id
        AND tm.direction = 'in'
        AND (p_from_date IS NULL OR tm.date >= p_from_date)
        AND (p_to_date IS NULL OR tm.date <= p_to_date)
    ), 0)::DECIMAL(12,2) AS total_encaisse,

    -- Total decaisse (OUT) pour la periode
    COALESCE((
      SELECT SUM(tm.amount)
      FROM treasury_movements tm
      WHERE tm.user_id = p_user_id
        AND tm.direction = 'out'
        AND (p_from_date IS NULL OR tm.date >= p_from_date)
        AND (p_to_date IS NULL OR tm.date <= p_to_date)
    ), 0)::DECIMAL(12,2) AS total_decaisse,

    -- Solde net = IN - OUT
    (COALESCE((
      SELECT SUM(CASE WHEN tm.direction = 'in' THEN tm.amount ELSE -tm.amount END)
      FROM treasury_movements tm
      WHERE tm.user_id = p_user_id
        AND (p_from_date IS NULL OR tm.date >= p_from_date)
        AND (p_to_date IS NULL OR tm.date <= p_to_date)
    ), 0))::DECIMAL(12,2) AS solde_net,

    -- A encaisser (factures clients non payees, hors brouillon/annulee)
    COALESCE((
      SELECT SUM(ips.remaining)
      FROM invoice_payment_summary ips
      WHERE ips.user_id = p_user_id
        AND ips.payment_status != 'paye'
        AND ips.status NOT IN ('brouillon', 'annulee')
    ), 0)::DECIMAL(12,2) AS a_encaisser,

    -- A payer (factures fournisseurs non payees)
    COALESCE((
      SELECT SUM(sips.remaining)
      FROM supplier_invoice_payment_summary sips
      WHERE sips.user_id = p_user_id
        AND sips.payment_status != 'paye'
        AND sips.status NOT IN ('cancelled')
    ), 0)::DECIMAL(12,2) AS a_payer,

    -- En retard encaissement (factures clients echues non payees)
    COALESCE((
      SELECT SUM(ips.remaining)
      FROM invoice_payment_summary ips
      WHERE ips.user_id = p_user_id
        AND ips.payment_status != 'paye'
        AND ips.status = 'envoyee'
        AND ips.date_echeance < CURRENT_DATE
    ), 0)::DECIMAL(12,2) AS en_retard_encaissement,

    -- En retard paiement (factures fournisseurs echues non payees)
    COALESCE((
      SELECT SUM(sips.remaining)
      FROM supplier_invoice_payment_summary sips
      WHERE sips.user_id = p_user_id
        AND sips.payment_status != 'paye'
        AND sips.status NOT IN ('cancelled')
        AND sips.date_echeance IS NOT NULL
        AND sips.date_echeance < CURRENT_DATE
    ), 0)::DECIMAL(12,2) AS en_retard_paiement,

    -- A venir encaissement (factures clients non echues)
    COALESCE((
      SELECT SUM(ips.remaining)
      FROM invoice_payment_summary ips
      WHERE ips.user_id = p_user_id
        AND ips.payment_status != 'paye'
        AND ips.status = 'envoyee'
        AND (ips.date_echeance IS NULL OR ips.date_echeance >= CURRENT_DATE)
    ), 0)::DECIMAL(12,2) AS a_venir_encaissement,

    -- A venir paiement (factures fournisseurs non echues)
    COALESCE((
      SELECT SUM(sips.remaining)
      FROM supplier_invoice_payment_summary sips
      WHERE sips.user_id = p_user_id
        AND sips.payment_status != 'paye'
        AND sips.status NOT IN ('cancelled')
        AND (sips.date_echeance IS NULL OR sips.date_echeance >= CURRENT_DATE)
    ), 0)::DECIMAL(12,2) AS a_venir_paiement;
END;
$$;


--
-- Name: FUNCTION get_treasury_kpis(p_user_id uuid, p_from_date date, p_to_date date); Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON FUNCTION public.get_treasury_kpis(p_user_id uuid, p_from_date date, p_to_date date) IS 'Calcule les KPIs de tresorerie pour une periode donnee';


--
-- Name: initialize_user_navigation_preferences(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.initialize_user_navigation_preferences(p_user_id uuid) RETURNS void
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
  -- Ordre par défaut
  INSERT INTO user_navigation_preferences (user_id, tab_key, display_order, is_visible) VALUES
    (p_user_id, 'deals', 0, true),
    (p_user_id, 'missions', 1, true),
    (p_user_id, 'clients', 2, true),
    (p_user_id, 'contacts', 3, true),
    (p_user_id, 'invoices', 4, true),
    (p_user_id, 'quotes', 5, true),
    (p_user_id, 'proposals', 6, true),
    (p_user_id, 'reviews', 7, true),
    (p_user_id, 'documents', 8, true),
    (p_user_id, 'todos', 9, true)
  ON CONFLICT (user_id, tab_key) DO NOTHING;
END;
$$;


--
-- Name: FUNCTION initialize_user_navigation_preferences(p_user_id uuid); Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON FUNCTION public.initialize_user_navigation_preferences(p_user_id uuid) IS 'Initialise les préférences de navigation par défaut pour un nouvel utilisateur';


--
-- Name: is_future_date(timestamp with time zone); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.is_future_date(p_date timestamp with time zone) RETURNS boolean
    LANGUAGE plpgsql STABLE
    SET search_path TO 'public'
    AS $$
BEGIN
  RETURN p_date > now();
END;
$$;


--
-- Name: FUNCTION is_future_date(p_date timestamp with time zone); Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON FUNCTION public.is_future_date(p_date timestamp with time zone) IS 'Vérifie si une date est dans le futur';


--
-- Name: is_past_date(timestamp with time zone); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.is_past_date(p_date timestamp with time zone) RETURNS boolean
    LANGUAGE plpgsql STABLE
    SET search_path TO 'public'
    AS $$
BEGIN
  RETURN p_date < now();
END;
$$;


--
-- Name: FUNCTION is_past_date(p_date timestamp with time zone); Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON FUNCTION public.is_past_date(p_date timestamp with time zone) IS 'Vérifie si une date est dans le passé';


--
-- Name: is_valid_email(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.is_valid_email(p_email text) RETURNS boolean
    LANGUAGE plpgsql IMMUTABLE
    SET search_path TO 'public'
    AS $_$
BEGIN
  RETURN p_email ~* '^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$';
END;
$_$;


--
-- Name: FUNCTION is_valid_email(p_email text); Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON FUNCTION public.is_valid_email(p_email text) IS 'Valide le format d''une adresse email';


--
-- Name: mission_can_be_displayed_on_verifolio(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.mission_can_be_displayed_on_verifolio(p_mission_id uuid) RETURNS boolean
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
DECLARE
  v_mission RECORD;
  v_published_reviews_count INTEGER;
BEGIN
  -- Récupérer la mission
  SELECT * INTO v_mission
  FROM missions
  WHERE id = p_mission_id;

  IF v_mission IS NULL THEN
    RETURN false;
  END IF;

  -- Vérifier que visible_on_verifolio = true
  IF NOT v_mission.visible_on_verifolio THEN
    RETURN false;
  END IF;

  -- Vérifier qu'il y a un contexte minimum
  IF v_mission.mission_context IS NULL OR LENGTH(TRIM(v_mission.mission_context)) < 50 THEN
    RETURN false;
  END IF;

  -- Vérifier qu'il y a au moins une review publiée
  SELECT COUNT(*) INTO v_published_reviews_count
  FROM reviews
  WHERE mission_id = p_mission_id
    AND is_published = true;

  IF v_published_reviews_count = 0 THEN
    RETURN false;
  END IF;

  RETURN true;
END;
$$;


--
-- Name: next_sequence(uuid, text, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.next_sequence(p_user_id uuid, p_doc_type text, p_period_key text, p_prefix_key text DEFAULT ''::text) RETURNS integer
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
DECLARE
  v_next_value INTEGER;
BEGIN
  -- Validation du doc_type
  IF p_doc_type NOT IN ('invoice', 'quote') THEN
    RAISE EXCEPTION 'Invalid doc_type: %. Must be invoice or quote', p_doc_type;
  END IF;

  -- UPSERT atomique avec increment
  INSERT INTO number_sequences (user_id, doc_type, period_key, prefix_key, last_value)
  VALUES (p_user_id, p_doc_type, p_period_key, p_prefix_key, 1)
  ON CONFLICT (user_id, doc_type, period_key, prefix_key)
  DO UPDATE SET
    last_value = number_sequences.last_value + 1,
    updated_at = NOW()
  RETURNING last_value INTO v_next_value;

  RETURN v_next_value;
END;
$$;


--
-- Name: FUNCTION next_sequence(p_user_id uuid, p_doc_type text, p_period_key text, p_prefix_key text); Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON FUNCTION public.next_sequence(p_user_id uuid, p_doc_type text, p_period_key text, p_prefix_key text) IS 'Retourne la prochaine valeur de séquence de façon atomique (thread-safe)';


--
-- Name: prevent_manual_automatic_badge(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.prevent_manual_automatic_badge() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
  -- Vérifier si c'est un badge automatique
  IF NEW.badge IN (SELECT id FROM badge_types WHERE is_automatic = true) THEN
    -- Autoriser seulement si appelé par le système (via sync function)
    IF current_setting('app.allow_automatic_badge', true) IS NULL THEN
      RAISE EXCEPTION 'Le badge % est automatique et ne peut pas être ajouté manuellement', NEW.badge;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;


--
-- Name: reassign_default_on_delete(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.reassign_default_on_delete() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
  -- Si l'activité supprimée était la default
  IF OLD.is_default = true THEN
    -- Trouver la plus récente restante et la mettre default
    UPDATE user_activities
    SET is_default = true
    WHERE id = (
      SELECT id FROM user_activities
      WHERE user_id = OLD.user_id
      ORDER BY created_at DESC
      LIMIT 1
    );
  END IF;
  RETURN OLD;
END;
$$;


--
-- Name: reorder_navigation_tabs(uuid, jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.reorder_navigation_tabs(p_user_id uuid, p_tab_orders jsonb) RETURNS void
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
DECLARE
  v_item JSONB;
BEGIN
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_tab_orders)
  LOOP
    UPDATE user_navigation_preferences
    SET display_order = (v_item->>'order')::INT
    WHERE user_id = p_user_id
      AND tab_key = (v_item->>'tab_key');
  END LOOP;
END;
$$;


--
-- Name: FUNCTION reorder_navigation_tabs(p_user_id uuid, p_tab_orders jsonb); Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON FUNCTION public.reorder_navigation_tabs(p_user_id uuid, p_tab_orders jsonb) IS 'Réordonne les onglets de navigation';


--
-- Name: set_payment_client_from_invoice(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.set_payment_client_from_invoice() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
  -- Si invoice_id est fourni mais pas client_id, récupérer le client de la facture
  IF NEW.invoice_id IS NOT NULL AND NEW.client_id IS NULL THEN
    SELECT client_id INTO NEW.client_id
    FROM invoices
    WHERE id = NEW.invoice_id;
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: set_payment_supplier_from_invoice(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.set_payment_supplier_from_invoice() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
  -- Si supplier_invoice_id est fourni mais pas supplier_id, recuperer le fournisseur
  IF NEW.supplier_invoice_id IS NOT NULL AND NEW.supplier_id IS NULL THEN
    SELECT supplier_id INTO NEW.supplier_id
    FROM supplier_invoices
    WHERE id = NEW.supplier_invoice_id;
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: should_have_urgent_badge(text, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.should_have_urgent_badge(entity_type text, entity_id uuid) RETURNS boolean
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
DECLARE
  v_urgent BOOLEAN := false;
  v_sent_at TIMESTAMPTZ;
  v_date_echeance DATE;
BEGIN
  IF entity_type = 'deal' THEN
    SELECT sent_at INTO v_sent_at
    FROM deals
    WHERE id = entity_id;

    -- Deal est urgent si envoyé il y a plus de 7 jours sans réponse
    IF v_sent_at IS NOT NULL AND v_sent_at < now() - INTERVAL '7 days' THEN
      v_urgent := true;
    END IF;

  ELSIF entity_type = 'mission' THEN
    -- Mission urgente si une facture a une échéance dans moins de 7 jours
    SELECT MIN(i.date_echeance) INTO v_date_echeance
    FROM mission_invoices mi
    JOIN invoices i ON i.id = mi.invoice_id
    WHERE mi.mission_id = entity_id
    AND i.status IN ('envoyee', 'sent')
    AND i.date_echeance IS NOT NULL;

    IF v_date_echeance IS NOT NULL AND v_date_echeance <= CURRENT_DATE + INTERVAL '7 days' THEN
      v_urgent := true;
    END IF;
  END IF;

  RETURN v_urgent;
END;
$$;


--
-- Name: slugify(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.slugify(p_text text) RETURNS text
    LANGUAGE plpgsql IMMUTABLE
    SET search_path TO 'public'
    AS $$
BEGIN
  RETURN lower(
    regexp_replace(
      regexp_replace(
        regexp_replace(p_text, '[àáâãäå]', 'a', 'g'),
        '[èéêë]', 'e', 'g'
      ),
      '[^a-z0-9]+', '-', 'g'
    )
  );
END;
$$;


--
-- Name: FUNCTION slugify(p_text text); Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON FUNCTION public.slugify(p_text text) IS 'Convertit un texte en slug URL-friendly';


--
-- Name: sync_deal_late_badge(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.sync_deal_late_badge(p_deal_id uuid) RETURNS void
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
DECLARE
  v_is_late BOOLEAN;
  v_badge_exists BOOLEAN;
BEGIN
  -- Vérifier si le deal est en retard
  v_is_late := deal_is_late(p_deal_id);

  -- Vérifier si le badge existe déjà
  SELECT EXISTS (
    SELECT 1 FROM deal_badges
    WHERE deal_id = p_deal_id
    AND badge = 'EN RETARD'
  ) INTO v_badge_exists;

  -- Ajouter le badge si nécessaire
  IF v_is_late AND NOT v_badge_exists THEN
    INSERT INTO deal_badges (deal_id, badge, variant)
    VALUES (p_deal_id, 'EN RETARD', 'red')
    ON CONFLICT (deal_id, badge) DO NOTHING;
  END IF;

  -- Retirer le badge si plus en retard
  IF NOT v_is_late AND v_badge_exists THEN
    DELETE FROM deal_badges
    WHERE deal_id = p_deal_id
    AND badge = 'EN RETARD';
  END IF;
END;
$$;


--
-- Name: sync_task_overdue_badge(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.sync_task_overdue_badge(p_task_id uuid) RETURNS void
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
DECLARE
  v_is_overdue BOOLEAN;
  v_badge_exists BOOLEAN;
BEGIN
  v_is_overdue := task_is_overdue(p_task_id);

  SELECT EXISTS (
    SELECT 1 FROM task_badges
    WHERE task_id = p_task_id
    AND badge = 'EN RETARD'
  ) INTO v_badge_exists;

  -- Ajouter le badge si en retard
  IF v_is_overdue AND NOT v_badge_exists THEN
    INSERT INTO task_badges (task_id, badge, variant)
    VALUES (p_task_id, 'EN RETARD', 'red')
    ON CONFLICT (task_id, badge) DO NOTHING;
  END IF;

  -- Retirer le badge si plus en retard
  IF NOT v_is_overdue AND v_badge_exists THEN
    DELETE FROM task_badges
    WHERE task_id = p_task_id
    AND badge = 'EN RETARD';
  END IF;
END;
$$;


--
-- Name: task_is_overdue(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.task_is_overdue(p_task_id uuid) RETURNS boolean
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
DECLARE
  v_task RECORD;
BEGIN
  SELECT status, due_date INTO v_task
  FROM tasks
  WHERE id = p_task_id;

  -- Une task done n'est jamais en retard
  IF v_task.status = 'done' THEN
    RETURN false;
  END IF;

  -- Vérifier si la due_date est dépassée
  IF v_task.due_date IS NOT NULL AND v_task.due_date < CURRENT_DATE THEN
    RETURN true;
  END IF;

  RETURN false;
END;
$$;


--
-- Name: toggle_navigation_tab_visibility(uuid, text, boolean); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.toggle_navigation_tab_visibility(p_user_id uuid, p_tab_key text, p_is_visible boolean) RETURNS void
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
  UPDATE user_navigation_preferences
  SET is_visible = p_is_visible
  WHERE user_id = p_user_id
    AND tab_key = p_tab_key;
END;
$$;


--
-- Name: FUNCTION toggle_navigation_tab_visibility(p_user_id uuid, p_tab_key text, p_is_visible boolean); Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON FUNCTION public.toggle_navigation_tab_visibility(p_user_id uuid, p_tab_key text, p_is_visible boolean) IS 'Active/désactive la visibilité d''un onglet';


--
-- Name: trigger_sync_deal_late_badge_from_invoice(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.trigger_sync_deal_late_badge_from_invoice() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
DECLARE
  v_deal_ids UUID[];
BEGIN
  -- IMPORTANT: Les factures sont liées aux missions via invoices.mission_id
  -- Les missions sont liées aux deals via missions.deal_id
  IF TG_OP IN ('INSERT', 'UPDATE') AND NEW.mission_id IS NOT NULL THEN
    SELECT ARRAY_AGG(DISTINCT m.deal_id) INTO v_deal_ids
    FROM missions m
    WHERE m.id = NEW.mission_id
    AND m.deal_id IS NOT NULL;
  ELSIF TG_OP = 'DELETE' AND OLD.mission_id IS NOT NULL THEN
    SELECT ARRAY_AGG(DISTINCT m.deal_id) INTO v_deal_ids
    FROM missions m
    WHERE m.id = OLD.mission_id
    AND m.deal_id IS NOT NULL;
  END IF;

  -- Synchroniser les badges pour tous les deals affectés
  IF v_deal_ids IS NOT NULL AND array_length(v_deal_ids, 1) > 0 THEN
    PERFORM sync_deal_late_badge(unnest(v_deal_ids));
  END IF;

  RETURN COALESCE(NEW, OLD);
END;
$$;


--
-- Name: trigger_sync_deal_late_badge_from_mission(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.trigger_sync_deal_late_badge_from_mission() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
  IF TG_OP IN ('INSERT', 'UPDATE') AND NEW.deal_id IS NOT NULL THEN
    PERFORM sync_deal_late_badge(NEW.deal_id);
  END IF;

  IF TG_OP IN ('UPDATE', 'DELETE') AND OLD.deal_id IS NOT NULL THEN
    PERFORM sync_deal_late_badge(OLD.deal_id);
  END IF;

  RETURN COALESCE(NEW, OLD);
END;
$$;


--
-- Name: trigger_sync_deal_late_badge_from_task(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.trigger_sync_deal_late_badge_from_task() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
  -- IMPORTANT: tasks utilise entity_type/entity_id, pas deal_id
  IF TG_OP IN ('INSERT', 'UPDATE') AND NEW.entity_type = 'deal' AND NEW.entity_id IS NOT NULL THEN
    PERFORM sync_deal_late_badge(NEW.entity_id);
  END IF;

  IF TG_OP IN ('UPDATE', 'DELETE') AND OLD.entity_type = 'deal' AND OLD.entity_id IS NOT NULL THEN
    PERFORM sync_deal_late_badge(OLD.entity_id);
  END IF;

  RETURN COALESCE(NEW, OLD);
END;
$$;


--
-- Name: trigger_sync_task_overdue_badge(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.trigger_sync_task_overdue_badge() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
  IF TG_OP IN ('INSERT', 'UPDATE') THEN
    PERFORM sync_task_overdue_badge(NEW.id);
  END IF;

  RETURN COALESCE(NEW, OLD);
END;
$$;


--
-- Name: trigger_task_mission_delivered(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.trigger_task_mission_delivered() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
  IF NEW.status = 'to_invoice' AND (OLD.status IS NULL OR OLD.status != 'to_invoice') THEN
    PERFORM create_system_task(
      NEW.user_id,
      'Facturer la mission',
      'La mission "' || NEW.title || '" est livrée et prête à être facturée.',
      'mission',
      NEW.id,
      CURRENT_DATE + INTERVAL '7 days' -- Due dans 7 jours
    );
  END IF;

  RETURN NEW;
END;
$$;


--
-- Name: trigger_task_mission_invoiced(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.trigger_task_mission_invoiced() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
DECLARE
  v_mission RECORD;
BEGIN
  -- Récupérer la mission
  SELECT * INTO v_mission
  FROM missions
  WHERE id = NEW.mission_id;

  IF v_mission.status IN ('invoiced', 'paid') THEN
    PERFORM create_system_task(
      v_mission.user_id,
      'Demander un avis client',
      'La mission "' || v_mission.title || '" est facturée. Pensez à demander un avis client.',
      'mission',
      v_mission.id,
      CURRENT_DATE + INTERVAL '14 days' -- Due dans 14 jours
    );
  END IF;

  RETURN NEW;
END;
$$;


--
-- Name: update_ai_suggestions_updated_at(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.update_ai_suggestions_updated_at() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;


--
-- Name: update_deal_status_dates(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.update_deal_status_dates() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
  -- Quand le statut change, mettre à jour les dates correspondantes
  IF NEW.status != OLD.status THEN
    CASE NEW.status
      WHEN 'sent' THEN
        NEW.sent_at = now();
      WHEN 'won' THEN
        NEW.won_at = now();
      WHEN 'lost' THEN
        NEW.lost_at = now();
      WHEN 'archived' THEN
        NEW.archived_at = now();
      ELSE
        -- Pour new et draft, pas de date spécifique
    END CASE;
  END IF;

  RETURN NEW;
END;
$$;


--
-- Name: update_invoice_status_from_payments(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.update_invoice_status_from_payments(p_invoice_id uuid) RETURNS void
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
DECLARE
  v_total_ttc DECIMAL;
  v_total_paid DECIMAL;
  v_new_status TEXT;
BEGIN
  SELECT total_ttc INTO v_total_ttc FROM invoices WHERE id = p_invoice_id;

  SELECT COALESCE(SUM(amount), 0)
  INTO v_total_paid
  FROM payments
  WHERE invoice_id = p_invoice_id AND payment_type = 'payment';

  IF v_total_paid >= v_total_ttc THEN
    v_new_status := 'payee';
  ELSIF v_total_paid > 0 THEN
    v_new_status := 'partielle';
  ELSE
    v_new_status := 'envoyee';
  END IF;

  UPDATE invoices SET status = v_new_status WHERE id = p_invoice_id;
END;
$$;


--
-- Name: update_mission_invoice_status(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.update_mission_invoice_status() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
DECLARE
  v_mission_id UUID;
  v_invoice_count INT;
  v_sent_invoice_count INT;
  v_paid_invoice_count INT;
  v_current_status TEXT;
BEGIN
  -- Récupérer la mission liée
  IF TG_OP = 'DELETE' THEN
    v_mission_id = OLD.mission_id;
  ELSE
    v_mission_id = NEW.mission_id;
  END IF;

  -- Compter les factures
  SELECT COUNT(*) INTO v_invoice_count
  FROM mission_invoices mi
  JOIN invoices i ON i.id = mi.invoice_id
  WHERE mi.mission_id = v_mission_id;

  SELECT COUNT(*) INTO v_sent_invoice_count
  FROM mission_invoices mi
  JOIN invoices i ON i.id = mi.invoice_id
  WHERE mi.mission_id = v_mission_id
  AND i.status = 'sent';

  SELECT COUNT(*) INTO v_paid_invoice_count
  FROM mission_invoices mi
  JOIN invoices i ON i.id = mi.invoice_id
  WHERE mi.mission_id = v_mission_id
  AND i.status = 'paid';

  SELECT status INTO v_current_status
  FROM missions
  WHERE id = v_mission_id;

  -- Logique de transition
  IF v_sent_invoice_count > 0 AND v_current_status = 'to_invoice' THEN
    UPDATE missions SET status = 'invoiced' WHERE id = v_mission_id;
  ELSIF v_invoice_count > 0 AND v_paid_invoice_count = v_invoice_count AND v_current_status = 'invoiced' THEN
    UPDATE missions SET status = 'paid' WHERE id = v_mission_id;
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  ELSE
    RETURN NEW;
  END IF;
END;
$$;


--
-- Name: update_mission_status_dates(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.update_mission_status_dates() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
  IF NEW.status = 'in_progress' AND OLD.status != 'in_progress' THEN
    NEW.started_at = now();
  ELSIF NEW.status = 'delivered' AND OLD.status != 'delivered' THEN
    NEW.delivered_at = now();
    -- Auto-transition vers TO_INVOICE
    NEW.status = 'to_invoice';
    NEW.to_invoice_at = now();
  ELSIF NEW.status = 'to_invoice' AND OLD.status != 'to_invoice' THEN
    NEW.to_invoice_at = now();
  ELSIF NEW.status = 'invoiced' AND OLD.status != 'invoiced' THEN
    NEW.invoiced_at = now();
  ELSIF NEW.status = 'paid' AND OLD.status != 'paid' THEN
    NEW.paid_at = now();
  ELSIF NEW.status = 'closed' AND OLD.status != 'closed' THEN
    NEW.closed_at = now();
  ELSIF NEW.status = 'cancelled' AND OLD.status != 'cancelled' THEN
    NEW.cancelled_at = now();
  END IF;

  RETURN NEW;
END;
$$;


--
-- Name: update_number_sequences_updated_at(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.update_number_sequences_updated_at() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;


--
-- Name: update_supplier_invoice_payment_status(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.update_supplier_invoice_payment_status() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
DECLARE
  v_supplier_invoice_id UUID;
  v_total_paid DECIMAL(12,2);
  v_total_ttc DECIMAL(12,2);
BEGIN
  v_supplier_invoice_id := COALESCE(NEW.supplier_invoice_id, OLD.supplier_invoice_id);

  IF v_supplier_invoice_id IS NOT NULL THEN
    -- Calculer le total paye
    SELECT
      COALESCE(SUM(amount) FILTER (WHERE payment_type IN ('supplier_payment', 'supplier_advance')), 0)
        - COALESCE(SUM(amount) FILTER (WHERE payment_type = 'supplier_refund'), 0),
      si.total_ttc
    INTO v_total_paid, v_total_ttc
    FROM supplier_invoices si
    LEFT JOIN payments p ON p.supplier_invoice_id = si.id
    WHERE si.id = v_supplier_invoice_id
    GROUP BY si.id, si.total_ttc;

    -- Mettre a jour le statut
    IF v_total_paid >= COALESCE(v_total_ttc, 0) THEN
      UPDATE supplier_invoices
      SET status = 'paid', paid_at = NOW()
      WHERE id = v_supplier_invoice_id
        AND status != 'paid';
    ELSE
      UPDATE supplier_invoices
      SET status = 'pending', paid_at = NULL
      WHERE id = v_supplier_invoice_id
        AND status = 'paid';
    END IF;
  END IF;

  RETURN COALESCE(NEW, OLD);
END;
$$;


--
-- Name: update_supplier_invoice_status_from_payments(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.update_supplier_invoice_status_from_payments(p_supplier_invoice_id uuid) RETURNS void
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
DECLARE
  v_total_ttc DECIMAL;
  v_total_paid DECIMAL;
  v_new_status TEXT;
BEGIN
  SELECT total_ttc INTO v_total_ttc FROM supplier_invoices WHERE id = p_supplier_invoice_id;

  SELECT COALESCE(SUM(amount), 0)
  INTO v_total_paid
  FROM payments
  WHERE supplier_invoice_id = p_supplier_invoice_id AND payment_type = 'supplier_payment';

  IF v_total_paid >= v_total_ttc THEN
    v_new_status := 'paid';
  ELSIF v_total_paid > 0 THEN
    v_new_status := 'partial';
  ELSE
    v_new_status := 'pending';
  END IF;

  UPDATE supplier_invoices SET status = v_new_status WHERE id = p_supplier_invoice_id;
END;
$$;


--
-- Name: update_task_completed_at(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.update_task_completed_at() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
  IF NEW.status = 'done' AND OLD.status != 'done' THEN
    NEW.completed_at = now();
  ELSIF NEW.status IN ('open', 'en_attente') AND OLD.status = 'done' THEN
    NEW.completed_at = NULL;
  END IF;

  RETURN NEW;
END;
$$;


--
-- Name: update_updated_at(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.update_updated_at() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;


--
-- Name: FUNCTION update_updated_at(); Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON FUNCTION public.update_updated_at() IS 'Fonction trigger pour mettre à jour automatiquement le champ updated_at lors d''une modification';


--
-- Name: update_updated_at_column(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.update_updated_at_column() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;


--
-- Name: update_user_profiles_updated_at(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.update_user_profiles_updated_at() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;


--
-- Name: update_user_tag_library(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.update_user_tag_library() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
  -- Insérer ou mettre à jour le tag dans la bibliothèque utilisateur
  INSERT INTO user_tag_library (user_id, tag, color, usage_count, last_used_at)
  SELECT
    CASE TG_TABLE_NAME
      WHEN 'deal_tags' THEN (SELECT user_id FROM deals WHERE id = NEW.deal_id)
      WHEN 'mission_tags' THEN (SELECT user_id FROM missions WHERE id = NEW.mission_id)
    END,
    NEW.tag,
    NEW.color,
    1,
    now()
  ON CONFLICT (user_id, tag)
  DO UPDATE SET
    usage_count = user_tag_library.usage_count + 1,
    last_used_at = now(),
    color = EXCLUDED.color;

  RETURN NEW;
END;
$$;


--
-- Name: validate_review_request_creation(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.validate_review_request_creation(p_invoice_id uuid) RETURNS TABLE(valid boolean, error_message text, mission_id uuid)
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
DECLARE
  v_invoice RECORD;
  v_mission_id UUID;
BEGIN
  -- Vérifier que la facture existe et est envoyée
  SELECT * INTO v_invoice
  FROM invoices
  WHERE id = p_invoice_id;

  IF v_invoice IS NULL THEN
    RETURN QUERY SELECT false, 'Facture introuvable', NULL::UUID;
    RETURN;
  END IF;

  IF v_invoice.status NOT IN ('sent', 'envoyee') THEN
    RETURN QUERY SELECT false, 'La facture doit être envoyée (status: sent)', NULL::UUID;
    RETURN;
  END IF;

  -- Récupérer la mission liée
  SELECT mi.mission_id INTO v_mission_id
  FROM mission_invoices mi
  WHERE mi.invoice_id = p_invoice_id
  LIMIT 1;

  IF v_mission_id IS NULL THEN
    RETURN QUERY SELECT false, 'La facture doit être liée à une mission', NULL::UUID;
    RETURN;
  END IF;

  -- Tout est OK
  RETURN QUERY SELECT true, NULL::TEXT, v_mission_id;
END;
$$;


--
-- Name: validate_task_owner(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.validate_task_owner() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
  -- Si owner_scope = 'me', owner_entity_id doit être null
  IF NEW.owner_scope = 'me' THEN
    NEW.owner_entity_id = NULL;
  END IF;

  -- Si owner_scope = 'client' ou 'supplier', owner_entity_id est requis
  IF NEW.owner_scope IN ('client', 'supplier') AND NEW.owner_entity_id IS NULL THEN
    RAISE EXCEPTION 'owner_entity_id is required when owner_scope is client or supplier';
  END IF;

  RETURN NEW;
END;
$$;


--
-- Name: ai_suggestions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ai_suggestions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    suggestion_type text NOT NULL,
    priority text DEFAULT 'medium'::text NOT NULL,
    title text NOT NULL,
    description text NOT NULL,
    entity_type text,
    entity_id uuid,
    suggested_action jsonb,
    context jsonb,
    status text DEFAULT 'pending'::text NOT NULL,
    dismissed_at timestamp with time zone,
    accepted_at timestamp with time zone,
    executed_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT ai_suggestions_entity_type_check CHECK ((entity_type = ANY (ARRAY['deal'::text, 'mission'::text, 'client'::text, 'invoice'::text, 'review_request'::text]))),
    CONSTRAINT ai_suggestions_priority_check CHECK ((priority = ANY (ARRAY['low'::text, 'medium'::text, 'high'::text, 'urgent'::text]))),
    CONSTRAINT ai_suggestions_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'accepted'::text, 'dismissed'::text, 'executed'::text])))
);


--
-- Name: TABLE ai_suggestions; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.ai_suggestions IS 'Suggestions générées par l''IA pour aider l''utilisateur (toujours avec confirmation)';


--
-- Name: deals; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.deals (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    client_id uuid NOT NULL,
    title text NOT NULL,
    description text,
    status text DEFAULT 'new'::text NOT NULL,
    estimated_amount numeric(10,2),
    final_amount numeric(10,2),
    received_at timestamp with time zone,
    sent_at timestamp with time zone,
    won_at timestamp with time zone,
    lost_at timestamp with time zone,
    archived_at timestamp with time zone,
    mission_id uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    currency text DEFAULT 'EUR'::text NOT NULL,
    deleted_at timestamp with time zone,
    CONSTRAINT deals_status_check CHECK ((status = ANY (ARRAY['new'::text, 'draft'::text, 'sent'::text, 'won'::text, 'lost'::text, 'archived'::text])))
);


--
-- Name: TABLE deals; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.deals IS 'Opportunités commerciales avec statuts exclusifs';


--
-- Name: COLUMN deals.status; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.deals.status IS 'Statuts exclusifs: new, draft, sent, won, lost, archived';


--
-- Name: COLUMN deals.mission_id; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.deals.mission_id IS 'Mission créée si deal won';


--
-- Name: COLUMN deals.deleted_at; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.deals.deleted_at IS 'Soft delete timestamp. Items with this set are in trash.';


--
-- Name: invoices; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.invoices (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid,
    client_id uuid NOT NULL,
    quote_id uuid,
    numero text NOT NULL,
    date_emission date DEFAULT CURRENT_DATE NOT NULL,
    date_echeance date,
    status text DEFAULT 'brouillon'::text NOT NULL,
    devise text DEFAULT 'EUR'::text,
    total_ht numeric(12,2) DEFAULT 0,
    total_tva numeric(12,2) DEFAULT 0,
    total_ttc numeric(12,2) DEFAULT 0,
    notes text,
    pdf_url text,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now(),
    mission_id uuid,
    version_number integer DEFAULT 1,
    parent_invoice_id uuid,
    deleted_at timestamp with time zone,
    vat_enabled boolean DEFAULT true NOT NULL,
    stamped_document_url text,
    CONSTRAINT invoices_status_check CHECK ((status = ANY (ARRAY['brouillon'::text, 'envoyee'::text, 'payee'::text, 'annulee'::text])))
);


--
-- Name: COLUMN invoices.deleted_at; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.invoices.deleted_at IS 'Soft delete timestamp. Items with this set are in trash.';


--
-- Name: COLUMN invoices.vat_enabled; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.invoices.vat_enabled IS 'Override: true = show VAT, false = hide VAT. Copied from client on creation.';


--
-- Name: COLUMN invoices.stamped_document_url; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.invoices.stamped_document_url IS 'URL du document cachete/signe uploade par l''utilisateur (stocke dans bucket verifolio-docs). Ce champ est purement informatif et ne modifie pas le statut de la facture.';


--
-- Name: missions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.missions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    deal_id uuid,
    client_id uuid NOT NULL,
    title text NOT NULL,
    description text,
    status text DEFAULT 'in_progress'::text NOT NULL,
    started_at timestamp with time zone,
    delivered_at timestamp with time zone,
    to_invoice_at timestamp with time zone,
    invoiced_at timestamp with time zone,
    paid_at timestamp with time zone,
    closed_at timestamp with time zone,
    cancelled_at timestamp with time zone,
    visible_on_verifolio boolean DEFAULT false NOT NULL,
    estimated_amount numeric(10,2),
    final_amount numeric(10,2),
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    mission_context text,
    deleted_at timestamp with time zone,
    CONSTRAINT missions_status_check CHECK ((status = ANY (ARRAY['in_progress'::text, 'delivered'::text, 'to_invoice'::text, 'invoiced'::text, 'paid'::text, 'closed'::text, 'cancelled'::text])))
);


--
-- Name: COLUMN missions.deal_id; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.missions.deal_id IS 'Optional reference to a deal. A mission can exist without a deal.';


--
-- Name: COLUMN missions.deleted_at; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.missions.deleted_at IS 'Soft delete timestamp. Items with this set are in trash.';


--
-- Name: active_ai_suggestions; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.active_ai_suggestions WITH (security_invoker='true') AS
 SELECT id,
    user_id,
    suggestion_type,
    priority,
    title,
    description,
    entity_type,
    entity_id,
    suggested_action,
    context,
    status,
    dismissed_at,
    accepted_at,
    executed_at,
    created_at,
    updated_at,
        CASE
            WHEN (entity_type = 'deal'::text) THEN ( SELECT deals.title
               FROM public.deals
              WHERE (deals.id = s.entity_id))
            WHEN (entity_type = 'mission'::text) THEN ( SELECT missions.title
               FROM public.missions
              WHERE (missions.id = s.entity_id))
            WHEN (entity_type = 'invoice'::text) THEN ( SELECT invoices.numero
               FROM public.invoices
              WHERE (invoices.id = s.entity_id))
            ELSE NULL::text
        END AS entity_title
   FROM public.ai_suggestions s
  WHERE (status = 'pending'::text)
  ORDER BY
        CASE priority
            WHEN 'urgent'::text THEN 1
            WHEN 'high'::text THEN 2
            WHEN 'medium'::text THEN 3
            WHEN 'low'::text THEN 4
            ELSE NULL::integer
        END, created_at DESC;


--
-- Name: activity_logs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.activity_logs (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    action text NOT NULL,
    entity_type text NOT NULL,
    entity_id uuid NOT NULL,
    entity_title text NOT NULL,
    source text DEFAULT 'manual'::text NOT NULL,
    changes jsonb,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT activity_logs_action_check CHECK ((action = ANY (ARRAY['create'::text, 'update'::text, 'delete'::text, 'restore'::text]))),
    CONSTRAINT activity_logs_entity_type_check CHECK ((entity_type = ANY (ARRAY['client'::text, 'contact'::text, 'deal'::text, 'mission'::text, 'quote'::text, 'invoice'::text, 'proposal'::text, 'brief'::text, 'review_request'::text]))),
    CONSTRAINT activity_logs_source_check CHECK ((source = ANY (ARRAY['manual'::text, 'assistant'::text])))
);


--
-- Name: TABLE activity_logs; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.activity_logs IS 'Tracks all CRUD operations on entities for activity history';


--
-- Name: COLUMN activity_logs.entity_title; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.activity_logs.entity_title IS 'Snapshot of entity title at time of action for display';


--
-- Name: COLUMN activity_logs.source; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.activity_logs.source IS 'manual = user action, assistant = AI-triggered action';


--
-- Name: ai_action_logs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ai_action_logs (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    suggestion_id uuid,
    action_type text NOT NULL,
    action_name text NOT NULL,
    entity_type text,
    entity_id uuid,
    status text NOT NULL,
    user_confirmed boolean DEFAULT false NOT NULL,
    error_message text,
    input_data jsonb,
    output_data jsonb,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT ai_action_logs_status_check CHECK ((status = ANY (ARRAY['success'::text, 'failed'::text, 'cancelled'::text])))
);


--
-- Name: TABLE ai_action_logs; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.ai_action_logs IS 'Traçabilité de toutes les actions déclenchées par l''IA';


--
-- Name: ai_rules; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ai_rules (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    rule_type text NOT NULL,
    action_category text NOT NULL,
    action_name text NOT NULL,
    description text NOT NULL,
    requires_user_confirmation boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT ai_rules_rule_type_check CHECK ((rule_type = ANY (ARRAY['allowed'::text, 'forbidden'::text, 'requires_confirmation'::text])))
);


--
-- Name: TABLE ai_rules; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.ai_rules IS 'Définit les règles et limites de ce que l''IA peut et ne peut pas faire';


--
-- Name: badge_definitions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.badge_definitions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    code text NOT NULL,
    label text NOT NULL,
    variant text DEFAULT 'gray'::text NOT NULL,
    description text,
    auto_trigger text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: badge_types; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.badge_types (
    id text NOT NULL,
    label text NOT NULL,
    variant text DEFAULT 'gray'::text NOT NULL,
    is_automatic boolean DEFAULT false NOT NULL,
    description text,
    CONSTRAINT badge_types_variant_check CHECK ((variant = ANY (ARRAY['gray'::text, 'blue'::text, 'green'::text, 'yellow'::text, 'red'::text])))
);


--
-- Name: brief_questions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.brief_questions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    brief_id uuid NOT NULL,
    type text NOT NULL,
    label text NOT NULL,
    "position" integer DEFAULT 0 NOT NULL,
    is_required boolean DEFAULT false,
    config jsonb DEFAULT '{}'::jsonb,
    created_at timestamp with time zone DEFAULT now(),
    CONSTRAINT brief_questions_type_check CHECK ((type = ANY (ARRAY['title'::text, 'description'::text, 'separator'::text, 'media'::text, 'text_short'::text, 'text_long'::text, 'number'::text, 'address'::text, 'time'::text, 'date'::text, 'selection'::text, 'rating'::text])))
);


--
-- Name: TABLE brief_questions; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.brief_questions IS 'Instance copies of template questions for a specific brief';


--
-- Name: COLUMN brief_questions.type; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.brief_questions.type IS 'Question type copied from template';


--
-- Name: COLUMN brief_questions.config; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.brief_questions.config IS 'Type-specific configuration (date modes, selection options, etc.)';


--
-- Name: brief_responses; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.brief_responses (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    question_id uuid NOT NULL,
    value text,
    structured_value jsonb,
    responded_at timestamp with time zone DEFAULT now()
);


--
-- Name: TABLE brief_responses; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.brief_responses IS 'Client responses to brief questions';


--
-- Name: COLUMN brief_responses.structured_value; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.brief_responses.structured_value IS 'Complex response data (address fields, multiple dates, etc.)';


--
-- Name: brief_template_questions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.brief_template_questions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    template_id uuid NOT NULL,
    type text NOT NULL,
    label text NOT NULL,
    "position" integer DEFAULT 0 NOT NULL,
    is_required boolean DEFAULT false,
    config jsonb DEFAULT '{}'::jsonb,
    created_at timestamp with time zone DEFAULT now(),
    CONSTRAINT brief_template_questions_type_check CHECK ((type = ANY (ARRAY['title'::text, 'description'::text, 'separator'::text, 'media'::text, 'text_short'::text, 'text_long'::text, 'number'::text, 'address'::text, 'time'::text, 'date'::text, 'selection'::text, 'rating'::text])))
);


--
-- Name: TABLE brief_template_questions; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.brief_template_questions IS 'Questions/blocks within a brief template';


--
-- Name: COLUMN brief_template_questions.type; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.brief_template_questions.type IS 'Question type: structure (title, description, separator, media) or data collection (text_short, text_long, number, address, time, date, selection, rating)';


--
-- Name: brief_templates; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.brief_templates (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    name text NOT NULL,
    description text,
    is_default boolean DEFAULT false,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now(),
    theme_color text DEFAULT 'blue'::text,
    show_logo boolean DEFAULT true,
    CONSTRAINT brief_templates_theme_color_check CHECK ((theme_color = ANY (ARRAY['blue'::text, 'indigo'::text, 'purple'::text, 'pink'::text, 'red'::text, 'orange'::text, 'yellow'::text, 'lime'::text, 'green'::text, 'teal'::text, 'cyan'::text, 'gray'::text])))
);


--
-- Name: TABLE brief_templates; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.brief_templates IS 'User-defined brief templates with reusable question structures';


--
-- Name: briefs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.briefs (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    deal_id uuid NOT NULL,
    client_id uuid NOT NULL,
    template_id uuid,
    title text NOT NULL,
    status text DEFAULT 'DRAFT'::text NOT NULL,
    public_token text,
    created_at timestamp with time zone DEFAULT now(),
    sent_at timestamp with time zone,
    responded_at timestamp with time zone,
    deleted_at timestamp with time zone,
    updated_at timestamp with time zone DEFAULT now(),
    description text,
    theme_color text DEFAULT 'blue'::text,
    show_logo boolean DEFAULT true,
    CONSTRAINT briefs_status_check CHECK ((status = ANY (ARRAY['DRAFT'::text, 'SENT'::text, 'RESPONDED'::text]))),
    CONSTRAINT briefs_theme_color_check CHECK ((theme_color = ANY (ARRAY['blue'::text, 'indigo'::text, 'purple'::text, 'pink'::text, 'red'::text, 'orange'::text, 'yellow'::text, 'lime'::text, 'green'::text, 'teal'::text, 'cyan'::text, 'gray'::text])))
);


--
-- Name: TABLE briefs; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.briefs IS 'Brief instances created from templates, linked to deals';


--
-- Name: COLUMN briefs.status; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.briefs.status IS 'DRAFT: editing, SENT: awaiting response, RESPONDED: client submitted';


--
-- Name: COLUMN briefs.public_token; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.briefs.public_token IS 'Unique token for public access (e.g., /b/{token})';


--
-- Name: COLUMN briefs.description; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.briefs.description IS 'Optional description providing additional context for the brief';


--
-- Name: calendar_event_links; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.calendar_event_links (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    google_event_id text NOT NULL,
    google_calendar_id text DEFAULT 'primary'::text NOT NULL,
    event_title text,
    event_start timestamp with time zone,
    event_end timestamp with time zone,
    mission_id uuid,
    deal_id uuid,
    client_id uuid,
    supplier_id uuid,
    contact_id uuid,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now()
);


--
-- Name: TABLE calendar_event_links; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.calendar_event_links IS 'Links Google Calendar events to Verifolio entities';


--
-- Name: COLUMN calendar_event_links.google_event_id; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.calendar_event_links.google_event_id IS 'Event ID from Google Calendar API';


--
-- Name: COLUMN calendar_event_links.event_title; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.calendar_event_links.event_title IS 'Cached title for quick display';


--
-- Name: COLUMN calendar_event_links.supplier_id; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.calendar_event_links.supplier_id IS 'References clients table (suppliers are also in clients)';


--
-- Name: clients; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.clients (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid,
    type text NOT NULL,
    nom text NOT NULL,
    email text,
    telephone text,
    adresse text,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now(),
    country text DEFAULT 'FR'::text,
    phone text,
    address text,
    notes text,
    deleted_at timestamp with time zone,
    is_supplier boolean DEFAULT false NOT NULL,
    vat_enabled boolean DEFAULT true NOT NULL,
    siret text,
    tva_intracom text,
    is_client boolean DEFAULT true NOT NULL,
    logo_url text,
    logo_source text,
    logo_updated_at timestamp with time zone,
    CONSTRAINT clients_logo_source_check CHECK ((logo_source = ANY (ARRAY['upload'::text, 'logodev'::text]))),
    CONSTRAINT clients_type_check CHECK ((type = ANY (ARRAY['particulier'::text, 'entreprise'::text])))
);


--
-- Name: COLUMN clients.notes; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.clients.notes IS 'Free-form notes about the client';


--
-- Name: COLUMN clients.deleted_at; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.clients.deleted_at IS 'Soft delete timestamp. Items with this set are in trash.';


--
-- Name: COLUMN clients.is_supplier; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.clients.is_supplier IS 'True if this entity is a supplier (can receive quotes/invoices from user)';


--
-- Name: COLUMN clients.vat_enabled; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.clients.vat_enabled IS 'Default VAT behavior for documents. true = VAT applied by default';


--
-- Name: COLUMN clients.siret; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.clients.siret IS 'SIRET number for French companies';


--
-- Name: COLUMN clients.tva_intracom; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.clients.tva_intracom IS 'Intra-community VAT number for EU B2B';


--
-- Name: COLUMN clients.is_client; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.clients.is_client IS 'True if this entity is a client (can receive quotes/invoices from user)';


--
-- Name: COLUMN clients.logo_url; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.clients.logo_url IS 'URL of the client logo (either internal storage or external from logo.dev)';


--
-- Name: COLUMN clients.logo_source; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.clients.logo_source IS 'Source of the logo: upload (manual upload) or logodev (logo.dev API)';


--
-- Name: COLUMN clients.logo_updated_at; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.clients.logo_updated_at IS 'Timestamp when the logo was last updated';


--
-- Name: client_balances; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.client_balances WITH (security_invoker='true') AS
 SELECT c.id AS client_id,
    c.user_id,
    c.nom,
    COALESCE(sum(i.total_ttc), (0)::numeric) AS total_facture,
    COALESCE(sum(
        CASE
            WHEN (i.status = 'payee'::text) THEN i.total_ttc
            ELSE (0)::numeric
        END), (0)::numeric) AS total_paye,
    COALESCE(sum(
        CASE
            WHEN (i.status <> 'payee'::text) THEN i.total_ttc
            ELSE (0)::numeric
        END), (0)::numeric) AS total_restant
   FROM (public.clients c
     LEFT JOIN public.invoices i ON ((i.client_id = c.id)))
  GROUP BY c.id, c.user_id, c.nom;


--
-- Name: client_contacts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.client_contacts (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    client_id uuid NOT NULL,
    contact_id uuid NOT NULL,
    role text,
    handles_billing boolean DEFAULT false NOT NULL,
    handles_ops boolean DEFAULT false NOT NULL,
    handles_management boolean DEFAULT false NOT NULL,
    is_primary boolean DEFAULT false NOT NULL,
    preferred_channel text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    handles_commercial boolean DEFAULT false NOT NULL,
    CONSTRAINT client_contacts_preferred_channel_check CHECK ((preferred_channel = ANY (ARRAY['email'::text, 'phone'::text])))
);


--
-- Name: contacts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.contacts (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    nom text NOT NULL,
    email text,
    telephone text,
    notes text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    prenom text,
    civilite text,
    birthday date,
    deleted_at timestamp with time zone,
    CONSTRAINT contacts_civilite_check CHECK (((civilite = ANY (ARRAY['M.'::text, 'Mme'::text, 'Mlle'::text])) OR (civilite IS NULL)))
);


--
-- Name: COLUMN contacts.nom; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.contacts.nom IS 'Nom de famille';


--
-- Name: COLUMN contacts.prenom; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.contacts.prenom IS 'Prenom';


--
-- Name: COLUMN contacts.civilite; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.contacts.civilite IS 'Civilite: M. (Monsieur), Mme (Madame), Mlle (Mademoiselle)';


--
-- Name: COLUMN contacts.birthday; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.contacts.birthday IS 'Contact birthday date';


--
-- Name: COLUMN contacts.deleted_at; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.contacts.deleted_at IS 'Soft delete timestamp. Items with this set are in trash.';


--
-- Name: client_contacts_view; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.client_contacts_view WITH (security_invoker='true') AS
 SELECT cc.id,
    cc.client_id,
    cc.contact_id,
    c.nom AS contact_nom,
    c.email AS contact_email,
    c.telephone AS contact_telephone,
    cc.role,
    cc.handles_billing,
    cc.handles_ops,
    cc.handles_management,
    cc.is_primary,
    cc.preferred_channel,
    cl.nom AS client_nom
   FROM ((public.client_contacts cc
     JOIN public.contacts c ON ((c.id = cc.contact_id)))
     JOIN public.clients cl ON ((cl.id = cc.client_id)));


--
-- Name: payments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.payments (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    client_id uuid,
    invoice_id uuid,
    mission_id uuid,
    amount numeric(12,2) NOT NULL,
    payment_date date DEFAULT CURRENT_DATE NOT NULL,
    payment_method text DEFAULT 'virement'::text NOT NULL,
    payment_type text DEFAULT 'payment'::text NOT NULL,
    reference text,
    notes text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    supplier_invoice_id uuid,
    supplier_id uuid,
    subscription_id uuid,
    payment_status text DEFAULT 'completed'::text,
    deal_id uuid,
    CONSTRAINT payment_has_target CHECK (((client_id IS NOT NULL) OR (invoice_id IS NOT NULL) OR (supplier_id IS NOT NULL) OR (supplier_invoice_id IS NOT NULL) OR (subscription_id IS NOT NULL))),
    CONSTRAINT payments_amount_check CHECK ((amount <> (0)::numeric)),
    CONSTRAINT payments_payment_method_check CHECK ((payment_method = ANY (ARRAY['virement'::text, 'cheque'::text, 'especes'::text, 'cb'::text, 'prelevement'::text, 'autre'::text]))),
    CONSTRAINT payments_payment_status_check CHECK ((payment_status = ANY (ARRAY['pending'::text, 'scheduled'::text, 'completed'::text]))),
    CONSTRAINT payments_payment_type_check CHECK ((payment_type = ANY (ARRAY['payment'::text, 'advance'::text, 'refund'::text, 'supplier_payment'::text, 'supplier_advance'::text, 'supplier_refund'::text, 'subscription'::text])))
);


--
-- Name: client_payment_balance; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.client_payment_balance WITH (security_invoker='true') AS
 SELECT c.id AS client_id,
    c.user_id,
    c.nom,
    COALESCE(sum(i.total_ttc) FILTER (WHERE (i.status <> 'annulee'::text)), (0)::numeric) AS total_invoiced,
    COALESCE(( SELECT sum(p.amount) AS sum
           FROM public.payments p
          WHERE ((p.client_id = c.id) AND (p.invoice_id IS NOT NULL) AND (p.payment_type = 'payment'::text))), (0)::numeric) AS total_paid_invoices,
    COALESCE(( SELECT sum(p.amount) AS sum
           FROM public.payments p
          WHERE ((p.client_id = c.id) AND (p.invoice_id IS NULL) AND (p.payment_type = 'advance'::text))), (0)::numeric) AS total_advances,
    COALESCE(( SELECT sum(abs(p.amount)) AS sum
           FROM public.payments p
          WHERE ((p.client_id = c.id) AND (p.payment_type = 'refund'::text))), (0)::numeric) AS total_refunds,
    (((COALESCE(sum(i.total_ttc) FILTER (WHERE (i.status <> 'annulee'::text)), (0)::numeric) - COALESCE(( SELECT sum(p.amount) AS sum
           FROM public.payments p
          WHERE ((p.client_id = c.id) AND (p.invoice_id IS NOT NULL) AND (p.payment_type = 'payment'::text))), (0)::numeric)) - COALESCE(( SELECT sum(p.amount) AS sum
           FROM public.payments p
          WHERE ((p.client_id = c.id) AND (p.invoice_id IS NULL) AND (p.payment_type = 'advance'::text))), (0)::numeric)) + COALESCE(( SELECT sum(abs(p.amount)) AS sum
           FROM public.payments p
          WHERE ((p.client_id = c.id) AND (p.payment_type = 'refund'::text))), (0)::numeric)) AS balance
   FROM (public.clients c
     LEFT JOIN public.invoices i ON ((i.client_id = c.id)))
  GROUP BY c.id, c.user_id, c.nom;


--
-- Name: companies; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.companies (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid,
    email text,
    telephone text,
    adresse text,
    siret text,
    footer text,
    default_tax_rate numeric(5,2) DEFAULT 20.00,
    quote_prefix text DEFAULT 'DEV-'::text,
    invoice_prefix text DEFAULT 'FAC-'::text,
    next_quote_number integer DEFAULT 1,
    next_invoice_number integer DEFAULT 1,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now(),
    display_name text,
    logo_url text,
    address text,
    phone text,
    default_currency text DEFAULT 'EUR'::text NOT NULL,
    invoice_number_pattern text DEFAULT 'FA-{SEQ:3}-{YY}'::text NOT NULL,
    quote_number_pattern text DEFAULT 'DEV-{SEQ:3}-{YY}'::text NOT NULL,
    template_primary_color text DEFAULT '#1e40af'::text,
    template_accent_color text DEFAULT '#3b82f6'::text,
    template_font_family text DEFAULT 'system'::text,
    template_logo_position text DEFAULT 'left'::text,
    template_show_bank_details boolean DEFAULT true,
    template_show_notes boolean DEFAULT true,
    template_show_payment_conditions boolean DEFAULT true,
    template_client_block_style text DEFAULT 'bordered'::text,
    template_show_client_address boolean DEFAULT true,
    template_show_client_email boolean DEFAULT true,
    template_show_client_phone boolean DEFAULT true,
    template_hidden_client_fields jsonb DEFAULT '[]'::jsonb,
    date_format text DEFAULT 'dd/mm/yyyy'::text NOT NULL,
    template_client_block_label text DEFAULT 'DESTINATAIRE'::text,
    template_doc_info_date_label text DEFAULT 'Date d''émission'::text,
    template_doc_info_due_date_label text DEFAULT 'Date d''échéance'::text,
    template_show_doc_info_date boolean DEFAULT true,
    template_show_doc_info_due_date boolean DEFAULT true,
    template_items_col_description_label text DEFAULT 'DÉSIGNATION'::text,
    template_items_col_qty_label text DEFAULT 'QTÉ'::text,
    template_items_col_price_label text DEFAULT 'PRIX UNITAIRE'::text,
    template_items_col_tva_label text DEFAULT 'TVA'::text,
    template_items_col_total_label text DEFAULT 'TOTAL'::text,
    template_show_items_col_qty boolean DEFAULT true,
    template_show_items_col_price boolean DEFAULT true,
    template_show_items_col_tva boolean DEFAULT true,
    template_show_items_col_total boolean DEFAULT true,
    template_totals_ht_label text DEFAULT 'Total HT'::text,
    template_totals_discount_label text DEFAULT 'Remise'::text,
    template_totals_tva_label text DEFAULT 'TVA'::text,
    template_totals_ttc_label text DEFAULT 'Total TTC'::text,
    template_totals_due_label text DEFAULT 'MONTANT TOTAL DÛ'::text,
    template_show_totals_discount boolean DEFAULT false,
    template_show_totals_tva boolean DEFAULT true,
    template_show_totals_in_words boolean DEFAULT true,
    template_payment_bank_label text DEFAULT 'Coordonnées bancaires'::text,
    template_payment_bank_text text,
    template_payment_conditions_label text DEFAULT 'Conditions de paiement'::text,
    template_payment_notes_label text DEFAULT 'Notes'::text,
    template_payment_conditions_text text DEFAULT 'Paiement à 30 jours par virement bancaire'::text,
    template_payment_notes_text text,
    template_show_footer_identity boolean DEFAULT true,
    template_show_footer_legal boolean DEFAULT true,
    template_show_footer_contact boolean DEFAULT true,
    template_footer_custom_text text,
    template_show_signature_block boolean DEFAULT true,
    template_signature_label text DEFAULT 'Cachet et signature'::text,
    template_preset_id text DEFAULT 'classic'::text NOT NULL,
    email_sender_name text,
    email_reply_to text,
    CONSTRAINT companies_template_client_block_style_check CHECK ((template_client_block_style = ANY (ARRAY['minimal'::text, 'bordered'::text, 'filled'::text]))),
    CONSTRAINT companies_template_preset_id_check CHECK ((template_preset_id = ANY (ARRAY['classic'::text, 'modern'::text, 'minimal'::text, 'elegant'::text, 'professional'::text, 'creative'::text])))
);


--
-- Name: TABLE companies; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.companies IS 'Company settings and branding info (1 per user)';


--
-- Name: COLUMN companies.template_primary_color; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.companies.template_primary_color IS 'Couleur principale du template (hex, ex: #1e40af)';


--
-- Name: COLUMN companies.template_accent_color; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.companies.template_accent_color IS 'Couleur accent du template (hex, ex: #3b82f6)';


--
-- Name: COLUMN companies.template_font_family; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.companies.template_font_family IS 'Police du template: system, serif, mono';


--
-- Name: COLUMN companies.template_logo_position; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.companies.template_logo_position IS 'Position du logo: left, center, right';


--
-- Name: COLUMN companies.template_show_bank_details; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.companies.template_show_bank_details IS 'Afficher les coordonnées bancaires';


--
-- Name: COLUMN companies.template_show_notes; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.companies.template_show_notes IS 'Afficher les notes du document';


--
-- Name: COLUMN companies.template_show_payment_conditions; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.companies.template_show_payment_conditions IS 'Afficher les conditions de paiement';


--
-- Name: COLUMN companies.date_format; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.companies.date_format IS 'Date format preference: dd/mm/yyyy or mm/dd/yyyy';


--
-- Name: COLUMN companies.template_preset_id; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.companies.template_preset_id IS 'Selected document template layout preset';


--
-- Name: COLUMN companies.email_sender_name; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.companies.email_sender_name IS 'Custom display name for email sender (e.g., "John Doe" instead of company name)';


--
-- Name: COLUMN companies.email_reply_to; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.companies.email_reply_to IS 'Email address where replies should be sent (defaults to company email)';


--
-- Name: custom_field_values; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.custom_field_values (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid,
    field_id uuid NOT NULL,
    entity_type public.entity_type NOT NULL,
    entity_id uuid NOT NULL,
    value_text text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: TABLE custom_field_values; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.custom_field_values IS 'Values for custom fields, linked to specific entities';


--
-- Name: custom_fields; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.custom_fields (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid,
    scope public.custom_field_scope NOT NULL,
    key text NOT NULL,
    label text NOT NULL,
    field_type public.custom_field_type DEFAULT 'text'::public.custom_field_type NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    is_visible_default boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: TABLE custom_fields; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.custom_fields IS 'User-defined custom fields for company, client, or document';


--
-- Name: deal_badges; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.deal_badges (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    deal_id uuid NOT NULL,
    badge text NOT NULL,
    variant text DEFAULT 'default'::text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: TABLE deal_badges; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.deal_badges IS 'Badges de statut/contexte';


--
-- Name: deal_contacts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.deal_contacts (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    deal_id uuid NOT NULL,
    contact_id uuid NOT NULL,
    role text,
    is_primary boolean DEFAULT false,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: TABLE deal_contacts; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.deal_contacts IS 'Contacts liés à un deal';


--
-- Name: deal_documents; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.deal_documents (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    deal_id uuid NOT NULL,
    document_type text NOT NULL,
    quote_id uuid,
    proposal_id uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT check_document_reference CHECK ((((document_type = 'quote'::text) AND (quote_id IS NOT NULL) AND (proposal_id IS NULL)) OR ((document_type = 'proposal'::text) AND (proposal_id IS NOT NULL) AND (quote_id IS NULL)))),
    CONSTRAINT deal_documents_document_type_check CHECK ((document_type = ANY (ARRAY['quote'::text, 'proposal'::text])))
);


--
-- Name: TABLE deal_documents; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.deal_documents IS 'Documents (devis/propositions) liés à un deal';


--
-- Name: deal_tags; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.deal_tags (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    deal_id uuid NOT NULL,
    tag text NOT NULL,
    color text DEFAULT 'gray'::text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: TABLE deal_tags; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.deal_tags IS 'Tags personnalisés pour contexte';


--
-- Name: delivery_note_line_items; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.delivery_note_line_items (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    delivery_note_id uuid NOT NULL,
    description text NOT NULL,
    quantite numeric(10,2) DEFAULT 1 NOT NULL,
    unite text DEFAULT 'unité'::text,
    ordre integer DEFAULT 0,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: delivery_notes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.delivery_notes (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    mission_id uuid NOT NULL,
    client_id uuid NOT NULL,
    numero text NOT NULL,
    date_emission date DEFAULT CURRENT_DATE NOT NULL,
    status text DEFAULT 'brouillon'::text NOT NULL,
    notes text,
    pdf_url text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    version_number integer DEFAULT 1,
    parent_delivery_note_id uuid,
    deleted_at timestamp with time zone,
    CONSTRAINT delivery_notes_status_check CHECK ((status = ANY (ARRAY['brouillon'::text, 'envoye'::text, 'signe'::text])))
);


--
-- Name: documents; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.documents (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    entity_type text NOT NULL,
    entity_id uuid NOT NULL,
    doc_kind text NOT NULL,
    file_name text NOT NULL,
    storage_path text NOT NULL,
    mime_type text NOT NULL,
    created_at timestamp with time zone DEFAULT now(),
    CONSTRAINT documents_doc_kind_check CHECK ((doc_kind = ANY (ARRAY['PO'::text, 'DELIVERY_NOTE'::text]))),
    CONSTRAINT documents_entity_type_check CHECK ((entity_type = ANY (ARRAY['DEAL'::text, 'MISSION'::text])))
);


--
-- Name: TABLE documents; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.documents IS 'Attached documents (PO, delivery notes) linked to deals or missions';


--
-- Name: COLUMN documents.entity_type; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.documents.entity_type IS 'Type of parent entity: DEAL or MISSION';


--
-- Name: COLUMN documents.entity_id; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.documents.entity_id IS 'UUID of the parent deal or mission';


--
-- Name: COLUMN documents.doc_kind; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.documents.doc_kind IS 'Document type: PO (Purchase Order), DELIVERY_NOTE';


--
-- Name: COLUMN documents.storage_path; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.documents.storage_path IS 'Path in Supabase storage bucket (source of truth)';


--
-- Name: mission_badges; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.mission_badges (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    mission_id uuid NOT NULL,
    badge text NOT NULL,
    variant text DEFAULT 'gray'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: entity_badges; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.entity_badges WITH (security_invoker='true') AS
 SELECT 'deal'::text AS entity_type,
    db.deal_id AS entity_id,
    db.badge,
    db.variant,
    bd.code AS badge_code,
    bd.auto_trigger
   FROM (public.deal_badges db
     LEFT JOIN public.badge_definitions bd ON ((bd.label = db.badge)))
UNION ALL
 SELECT 'mission'::text AS entity_type,
    mb.mission_id AS entity_id,
    mb.badge,
    mb.variant,
    bd.code AS badge_code,
    bd.auto_trigger
   FROM (public.mission_badges mb
     LEFT JOIN public.badge_definitions bd ON ((bd.label = mb.badge)));


--
-- Name: mission_tags; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.mission_tags (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    mission_id uuid NOT NULL,
    tag text NOT NULL,
    color text DEFAULT 'gray'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: entity_tags; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.entity_tags WITH (security_invoker='true') AS
 SELECT 'deal'::text AS entity_type,
    dt.deal_id AS entity_id,
    dt.tag,
    dt.color,
    dt.created_at
   FROM public.deal_tags dt
UNION ALL
 SELECT 'mission'::text AS entity_type,
    mt.mission_id AS entity_id,
    mt.tag,
    mt.color,
    mt.created_at
   FROM public.mission_tags mt;


--
-- Name: entity_task_progress; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.entity_task_progress WITH (security_invoker='true') AS
 SELECT user_id,
    entity_type,
    entity_id,
    count(*) AS total_tasks,
    count(*) FILTER (WHERE (status = 'done'::text)) AS completed_tasks,
    count(*) FILTER (WHERE (status <> 'done'::text)) AS pending_tasks,
        CASE
            WHEN (count(*) = 0) THEN (0)::numeric
            ELSE round((((count(*) FILTER (WHERE (status = 'done'::text)))::numeric / (count(*))::numeric) * (100)::numeric))
        END AS progress_percent
   FROM public.tasks t
  WHERE ((entity_type IS NOT NULL) AND (entity_id IS NOT NULL))
  GROUP BY user_id, entity_type, entity_id;


--
-- Name: expense_categories; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.expense_categories (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    name text NOT NULL,
    color text DEFAULT '#6B7280'::text,
    icon text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: TABLE expense_categories; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.expense_categories IS 'User-defined expense categories';


--
-- Name: expenses; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.expenses (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    supplier_invoice_id uuid,
    supplier_id uuid,
    category_id uuid,
    description text NOT NULL,
    date_expense date NOT NULL,
    amount_ht numeric(12,2),
    amount_tva numeric(12,2),
    amount_ttc numeric(12,2) NOT NULL,
    vat_enabled boolean DEFAULT true NOT NULL,
    payment_method text,
    receipt_url text,
    notes text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone
);


--
-- Name: TABLE expenses; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.expenses IS 'User expenses, optionally linked to supplier invoices';


--
-- Name: google_calendar_tokens; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.google_calendar_tokens (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    access_token text NOT NULL,
    refresh_token text,
    token_type text DEFAULT 'Bearer'::text,
    scope text,
    expires_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now()
);


--
-- Name: TABLE google_calendar_tokens; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.google_calendar_tokens IS 'OAuth tokens for Google Calendar API';


--
-- Name: invoice_line_items; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.invoice_line_items (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    invoice_id uuid NOT NULL,
    description text NOT NULL,
    quantite numeric(10,2) DEFAULT 1 NOT NULL,
    prix_unitaire numeric(12,2) NOT NULL,
    tva_rate numeric(5,2) DEFAULT 20.00,
    montant_ht numeric(12,2) NOT NULL,
    montant_tva numeric(12,2) NOT NULL,
    montant_ttc numeric(12,2) NOT NULL,
    ordre integer DEFAULT 0
);


--
-- Name: invoice_payment_summary; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.invoice_payment_summary AS
SELECT
    NULL::uuid AS id,
    NULL::uuid AS user_id,
    NULL::text AS numero,
    NULL::uuid AS client_id,
    NULL::numeric(12,2) AS total_ttc,
    NULL::text AS status,
    NULL::date AS date_emission,
    NULL::date AS date_echeance,
    NULL::numeric AS total_paid,
    NULL::numeric AS total_refunded,
    NULL::numeric AS remaining,
    NULL::text AS payment_status,
    NULL::bigint AS payment_count;


--
-- Name: job_profile_variables; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.job_profile_variables (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    profile_id text NOT NULL,
    key text NOT NULL,
    label text NOT NULL,
    type public.job_variable_type DEFAULT 'text'::public.job_variable_type NOT NULL,
    options jsonb,
    required_suggestion boolean DEFAULT false NOT NULL,
    examples text[],
    help text,
    "position" integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: TABLE job_profile_variables; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.job_profile_variables IS 'Variables suggérées par profil métier (max 5 par profil)';


--
-- Name: COLUMN job_profile_variables.options; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.job_profile_variables.options IS 'Options disponibles pour le type select (JSON array)';


--
-- Name: COLUMN job_profile_variables.required_suggestion; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.job_profile_variables.required_suggestion IS 'Indique si cette variable est particulièrement importante pour ce métier';


--
-- Name: job_profiles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.job_profiles (
    id text NOT NULL,
    label text NOT NULL,
    category public.job_profile_category DEFAULT 'other'::public.job_profile_category NOT NULL,
    "position" integer DEFAULT 0 NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: TABLE job_profiles; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.job_profiles IS 'Profils métiers avec variables suggérées pour les propositions';


--
-- Name: mission_contacts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.mission_contacts (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    mission_id uuid NOT NULL,
    contact_id uuid NOT NULL,
    role text,
    is_primary boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: mission_invoices; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.mission_invoices (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    mission_id uuid NOT NULL,
    invoice_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: mission_payment_summary; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.mission_payment_summary WITH (security_invoker='true') AS
 SELECT m.id AS mission_id,
    m.user_id,
    m.title,
    m.client_id,
    m.status AS mission_status,
    COALESCE(sum(i.total_ttc), (0)::numeric) AS total_invoiced,
    COALESCE(sum(ips.total_paid), (0)::numeric) AS total_paid,
    COALESCE(( SELECT sum(p.amount) AS sum
           FROM public.payments p
          WHERE ((p.mission_id = m.id) AND (p.invoice_id IS NULL) AND (p.payment_type = 'advance'::text))), (0)::numeric) AS total_advances,
    (COALESCE(sum(i.total_ttc), (0)::numeric) - COALESCE(sum(ips.total_paid), (0)::numeric)) AS remaining
   FROM (((public.missions m
     LEFT JOIN public.mission_invoices mi ON ((mi.mission_id = m.id)))
     LEFT JOIN public.invoices i ON (((i.id = mi.invoice_id) AND (i.status <> 'annulee'::text))))
     LEFT JOIN public.invoice_payment_summary ips ON ((ips.id = i.id)))
  GROUP BY m.id, m.user_id, m.title, m.client_id, m.status;


--
-- Name: mission_suppliers; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.mission_suppliers (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    mission_id uuid NOT NULL,
    supplier_id uuid NOT NULL,
    notes text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: TABLE mission_suppliers; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.mission_suppliers IS 'Fournisseurs impliqués dans une mission (indépendamment des factures)';


--
-- Name: note_links; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.note_links (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    note_id uuid NOT NULL,
    entity_type text NOT NULL,
    entity_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now(),
    CONSTRAINT note_links_entity_type_check CHECK ((entity_type = ANY (ARRAY['deal'::text, 'mission'::text, 'proposal'::text, 'brief'::text, 'client'::text, 'contact'::text, 'invoice'::text, 'quote'::text, 'review'::text, 'task'::text, 'supplier'::text])))
);


--
-- Name: TABLE note_links; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.note_links IS 'Polymorphic linking of notes to entities';


--
-- Name: COLUMN note_links.entity_type; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.note_links.entity_type IS 'Type: deal, mission, client, etc.';


--
-- Name: notes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.notes (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    title text DEFAULT 'Sans titre'::text NOT NULL,
    content text DEFAULT ''::text NOT NULL,
    content_json jsonb DEFAULT '{"type": "doc", "content": [{"type": "paragraph"}]}'::jsonb,
    color text DEFAULT 'gray'::text,
    pinned boolean DEFAULT false,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now(),
    deleted_at timestamp with time zone
);


--
-- Name: TABLE notes; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.notes IS 'User notes with TipTap rich text editor';


--
-- Name: number_sequences; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.number_sequences (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    doc_type text NOT NULL,
    period_key text NOT NULL,
    prefix_key text DEFAULT ''::text NOT NULL,
    last_value integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT number_sequences_doc_type_check CHECK ((doc_type = ANY (ARRAY['invoice'::text, 'quote'::text])))
);


--
-- Name: TABLE number_sequences; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.number_sequences IS 'Compteurs de séquence pour la numérotation automatique des documents';


--
-- Name: COLUMN number_sequences.period_key; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.number_sequences.period_key IS 'Clé de période: global, YYYY, ou YYYY-MM selon les tokens du pattern';


--
-- Name: COLUMN number_sequences.prefix_key; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.number_sequences.prefix_key IS 'Préfixe optionnel pour différencier les séquences (ex: par client)';


--
-- Name: outbound_messages; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.outbound_messages (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    entity_type text NOT NULL,
    entity_id uuid NOT NULL,
    doc_type text NOT NULL,
    document_id uuid,
    recipient_contact_ids uuid[] DEFAULT '{}'::uuid[] NOT NULL,
    recipient_emails text[] DEFAULT '{}'::text[] NOT NULL,
    status text DEFAULT 'pending'::text NOT NULL,
    error_message text,
    subject text,
    message text,
    sent_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT outbound_messages_doc_type_check CHECK ((doc_type = ANY (ARRAY['quote'::text, 'invoice'::text, 'proposal'::text, 'review_request'::text]))),
    CONSTRAINT outbound_messages_entity_type_check CHECK ((entity_type = ANY (ARRAY['deal'::text, 'mission'::text, 'client'::text]))),
    CONSTRAINT outbound_messages_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'sent'::text, 'failed'::text])))
);


--
-- Name: TABLE outbound_messages; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.outbound_messages IS 'Log des envois de documents aux contacts';


--
-- Name: COLUMN outbound_messages.entity_type; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.outbound_messages.entity_type IS 'Contexte: deal, mission, ou client direct';


--
-- Name: COLUMN outbound_messages.doc_type; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.outbound_messages.doc_type IS 'Type: quote, invoice, proposal, review_request';


--
-- Name: COLUMN outbound_messages.recipient_contact_ids; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.outbound_messages.recipient_contact_ids IS 'IDs des contacts destinataires';


--
-- Name: COLUMN outbound_messages.recipient_emails; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.outbound_messages.recipient_emails IS 'Emails des destinataires au moment de l envoi';


--
-- Name: pending_client_invoices; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.pending_client_invoices AS
SELECT
    NULL::uuid AS id,
    NULL::uuid AS user_id,
    NULL::text AS numero,
    NULL::uuid AS client_id,
    NULL::text AS client_name,
    NULL::date AS date_emission,
    NULL::date AS date_echeance,
    NULL::numeric(12,2) AS total_ttc,
    NULL::numeric AS total_paid,
    NULL::numeric AS remaining,
    NULL::text AS status;


--
-- Name: pending_supplier_invoices; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.pending_supplier_invoices AS
SELECT
    NULL::uuid AS id,
    NULL::uuid AS user_id,
    NULL::text AS numero,
    NULL::uuid AS supplier_id,
    NULL::text AS supplier_name,
    NULL::date AS date_facture,
    NULL::date AS date_echeance,
    NULL::numeric(12,2) AS total_ttc,
    NULL::numeric AS total_paid,
    NULL::numeric AS remaining,
    NULL::text AS status;


--
-- Name: proposal_blocks; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.proposal_blocks (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    section_id uuid NOT NULL,
    type public.proposal_block_type NOT NULL,
    content jsonb DEFAULT '{}'::jsonb NOT NULL,
    sort_order integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: TABLE proposal_blocks; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.proposal_blocks IS 'Blocs de contenu d''une section';


--
-- Name: COLUMN proposal_blocks.type; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.proposal_blocks.type IS 'Type de bloc: text, image, video, table, etc.';


--
-- Name: COLUMN proposal_blocks.content; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.proposal_blocks.content IS 'Contenu du bloc en JSON (structure dépend du type)';


--
-- Name: proposal_comments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.proposal_comments (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    proposal_id uuid NOT NULL,
    section_id uuid,
    author_type text NOT NULL,
    author_name text,
    body text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT proposal_comments_author_type_check CHECK ((author_type = ANY (ARRAY['client'::text, 'user'::text])))
);


--
-- Name: TABLE proposal_comments; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.proposal_comments IS 'Commentaires sur les propositions';


--
-- Name: COLUMN proposal_comments.section_id; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.proposal_comments.section_id IS 'Section commentee (null = commentaire general)';


--
-- Name: COLUMN proposal_comments.author_type; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.proposal_comments.author_type IS 'Type auteur: client (externe) ou user (interne)';


--
-- Name: COLUMN proposal_comments.author_name; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.proposal_comments.author_name IS 'Nom affiche pour les commentaires client';


--
-- Name: proposal_page_sections; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.proposal_page_sections (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    page_id uuid NOT NULL,
    title text DEFAULT 'Section'::text NOT NULL,
    is_highlighted boolean DEFAULT false NOT NULL,
    sort_order integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: TABLE proposal_page_sections; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.proposal_page_sections IS 'Sections d''une page de proposition';


--
-- Name: COLUMN proposal_page_sections.is_highlighted; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.proposal_page_sections.is_highlighted IS 'Section mise en avant visuellement';


--
-- Name: proposal_pages; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.proposal_pages (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    proposal_id uuid NOT NULL,
    title text DEFAULT 'Page sans titre'::text NOT NULL,
    sort_order integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    content jsonb DEFAULT '{"type": "doc", "content": [{"type": "paragraph"}]}'::jsonb NOT NULL,
    is_visible boolean DEFAULT true NOT NULL,
    is_cover boolean DEFAULT false NOT NULL
);


--
-- Name: TABLE proposal_pages; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.proposal_pages IS 'Pages d''une proposition';


--
-- Name: COLUMN proposal_pages.sort_order; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.proposal_pages.sort_order IS 'Ordre d''affichage de la page';


--
-- Name: COLUMN proposal_pages.content; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.proposal_pages.content IS 'TipTap JSON content for the page';


--
-- Name: COLUMN proposal_pages.is_visible; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.proposal_pages.is_visible IS 'Whether the page is visible in the proposal';


--
-- Name: COLUMN proposal_pages.is_cover; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.proposal_pages.is_cover IS 'Whether this is the cover page (special rendering)';


--
-- Name: proposal_recipients; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.proposal_recipients (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    proposal_id uuid NOT NULL,
    contact_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: TABLE proposal_recipients; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.proposal_recipients IS 'Contacts destinataires dune proposition';


--
-- Name: proposal_sections; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.proposal_sections (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    proposal_id uuid NOT NULL,
    title text NOT NULL,
    body text NOT NULL,
    "position" integer DEFAULT 0 NOT NULL,
    is_enabled boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: TABLE proposal_sections; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.proposal_sections IS 'Sections d une proposition (copies du template)';


--
-- Name: COLUMN proposal_sections.body; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.proposal_sections.body IS 'Contenu avec variables resolues ou non';


--
-- Name: COLUMN proposal_sections."position"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.proposal_sections."position" IS 'Ordre d affichage';


--
-- Name: COLUMN proposal_sections.is_enabled; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.proposal_sections.is_enabled IS 'Section visible ou masquee';


--
-- Name: proposal_template_sections; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.proposal_template_sections (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    template_id uuid NOT NULL,
    "position" integer NOT NULL,
    title text NOT NULL,
    body text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    is_enabled boolean DEFAULT true NOT NULL
);


--
-- Name: TABLE proposal_template_sections; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.proposal_template_sections IS 'Sections des templates de propositions';


--
-- Name: COLUMN proposal_template_sections."position"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.proposal_template_sections."position" IS 'Ordre d affichage de la section';


--
-- Name: COLUMN proposal_template_sections.body; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.proposal_template_sections.body IS 'Texte avec variables type {{client_name}}';


--
-- Name: COLUMN proposal_template_sections.is_enabled; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.proposal_template_sections.is_enabled IS 'Section active ou masquee';


--
-- Name: proposal_templates; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.proposal_templates (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    owner_user_id uuid,
    name text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    theme jsonb DEFAULT '{"font": "Inter", "accentColor": "#3B82F6", "primaryColor": "#111111"}'::jsonb NOT NULL,
    is_default boolean DEFAULT false NOT NULL,
    description text,
    is_system boolean DEFAULT false,
    preset_id text DEFAULT 'classic'::text NOT NULL,
    show_logo boolean DEFAULT true NOT NULL,
    cover_image_url text,
    show_table_of_contents boolean DEFAULT false NOT NULL,
    show_section_numbers boolean DEFAULT true NOT NULL,
    show_page_numbers boolean DEFAULT true NOT NULL,
    footer_text text,
    CONSTRAINT proposal_templates_preset_id_check CHECK ((preset_id = ANY (ARRAY['classic'::text, 'modern'::text, 'minimal'::text, 'elegant'::text, 'professional'::text, 'creative'::text])))
);


--
-- Name: TABLE proposal_templates; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.proposal_templates IS 'Templates de propositions commerciales';


--
-- Name: COLUMN proposal_templates.theme; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.proposal_templates.theme IS 'Theme visuel: {primaryColor, accentColor, font}';


--
-- Name: COLUMN proposal_templates.is_default; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.proposal_templates.is_default IS 'Template par defaut pour les nouvelles propositions';


--
-- Name: COLUMN proposal_templates.description; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.proposal_templates.description IS 'Description du template';


--
-- Name: COLUMN proposal_templates.is_system; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.proposal_templates.is_system IS 'Templates système disponibles pour tous les utilisateurs (lecture seule)';


--
-- Name: COLUMN proposal_templates.preset_id; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.proposal_templates.preset_id IS 'Selected layout preset (classic, modern, minimal, elegant, professional, creative)';


--
-- Name: COLUMN proposal_templates.show_logo; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.proposal_templates.show_logo IS 'Display company logo in header';


--
-- Name: COLUMN proposal_templates.cover_image_url; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.proposal_templates.cover_image_url IS 'Optional cover image URL';


--
-- Name: COLUMN proposal_templates.show_table_of_contents; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.proposal_templates.show_table_of_contents IS 'Auto-generate table of contents';


--
-- Name: COLUMN proposal_templates.show_section_numbers; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.proposal_templates.show_section_numbers IS 'Number sections (1. 2. 3.)';


--
-- Name: COLUMN proposal_templates.show_page_numbers; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.proposal_templates.show_page_numbers IS 'Display page numbers in footer';


--
-- Name: COLUMN proposal_templates.footer_text; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.proposal_templates.footer_text IS 'Custom footer text';


--
-- Name: proposal_variables; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.proposal_variables (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    proposal_id uuid NOT NULL,
    key text NOT NULL,
    value text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: TABLE proposal_variables; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.proposal_variables IS 'Variables personnalisees par proposition';


--
-- Name: COLUMN proposal_variables.key; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.proposal_variables.key IS 'Nom de la variable (sans {{}})';


--
-- Name: COLUMN proposal_variables.value; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.proposal_variables.value IS 'Valeur de la variable';


--
-- Name: proposals; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.proposals (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    owner_user_id uuid NOT NULL,
    client_id uuid,
    template_id uuid,
    status text DEFAULT 'draft'::text NOT NULL,
    public_token text NOT NULL,
    sent_at timestamp with time zone,
    accepted_at timestamp with time zone,
    refused_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deal_id uuid,
    theme_override jsonb,
    title text DEFAULT 'Nouvelle proposition'::text NOT NULL,
    deleted_at timestamp with time zone,
    preset_id text,
    visual_options_override jsonb,
    CONSTRAINT proposals_preset_id_check CHECK (((preset_id IS NULL) OR (preset_id = ANY (ARRAY['classic'::text, 'modern'::text, 'minimal'::text, 'elegant'::text, 'professional'::text, 'creative'::text])))),
    CONSTRAINT proposals_status_check CHECK ((status = ANY (ARRAY['DRAFT'::text, 'SENT'::text, 'ACCEPTED'::text, 'REFUSED'::text])))
);


--
-- Name: TABLE proposals; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.proposals IS 'Propositions commerciales envoyees aux clients';


--
-- Name: COLUMN proposals.client_id; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.proposals.client_id IS 'Client associé (NULL pour les brouillons de templates)';


--
-- Name: COLUMN proposals.template_id; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.proposals.template_id IS 'Template utilisé (NULL pour page blanche)';


--
-- Name: COLUMN proposals.status; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.proposals.status IS 'Statut: DRAFT, SENT, ACCEPTED, REFUSED';


--
-- Name: COLUMN proposals.public_token; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.proposals.public_token IS 'Token unique pour acces public (lien client)';


--
-- Name: COLUMN proposals.deal_id; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.proposals.deal_id IS 'Deal associé (NULL pour les brouillons de templates)';


--
-- Name: COLUMN proposals.theme_override; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.proposals.theme_override IS 'Surcharge du theme du template';


--
-- Name: COLUMN proposals.title; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.proposals.title IS 'Titre de la proposition';


--
-- Name: COLUMN proposals.deleted_at; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.proposals.deleted_at IS 'Soft delete timestamp. Items with this set are in trash.';


--
-- Name: COLUMN proposals.preset_id; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.proposals.preset_id IS 'Override preset for this specific proposal';


--
-- Name: COLUMN proposals.visual_options_override; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.proposals.visual_options_override IS 'JSON override for visual options';


--
-- Name: public_links; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.public_links (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    resource_type text NOT NULL,
    resource_id uuid NOT NULL,
    token text NOT NULL,
    is_revoked boolean DEFAULT false NOT NULL,
    expires_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    created_by uuid,
    CONSTRAINT public_links_resource_type_check CHECK ((resource_type = ANY (ARRAY['brief'::text, 'proposal'::text, 'quote'::text, 'invoice'::text, 'review_request'::text])))
);


--
-- Name: TABLE public_links; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.public_links IS 'Liens publics centralises pour tous les types de documents';


--
-- Name: COLUMN public_links.is_revoked; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.public_links.is_revoked IS 'Si true, le lien n''est plus valide';


--
-- Name: COLUMN public_links.expires_at; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.public_links.expires_at IS 'Date d''expiration optionnelle du lien';


--
-- Name: purchase_order_line_items; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.purchase_order_line_items (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    purchase_order_id uuid NOT NULL,
    description text NOT NULL,
    quantite numeric(10,2) DEFAULT 1 NOT NULL,
    unite text DEFAULT 'unité'::text,
    prix_unitaire_ht numeric(12,2),
    taux_tva numeric(5,2) DEFAULT 20.00,
    ordre integer DEFAULT 0,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: purchase_orders; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.purchase_orders (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    supplier_id uuid NOT NULL,
    supplier_quote_id uuid,
    numero text NOT NULL,
    date_emission date DEFAULT CURRENT_DATE NOT NULL,
    date_livraison_prevue date,
    total_ht numeric(12,2),
    total_tva numeric(12,2),
    total_ttc numeric(12,2),
    vat_enabled boolean DEFAULT true NOT NULL,
    status text DEFAULT 'brouillon'::text NOT NULL,
    notes text,
    pdf_url text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    CONSTRAINT purchase_orders_status_check CHECK ((status = ANY (ARRAY['brouillon'::text, 'envoye'::text, 'confirme'::text, 'livre'::text, 'annule'::text])))
);


--
-- Name: TABLE purchase_orders; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.purchase_orders IS 'Purchase orders sent to suppliers';


--
-- Name: COLUMN purchase_orders.status; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.purchase_orders.status IS 'brouillon=draft, envoye=sent, confirme=confirmed by supplier, livre=delivered, annule=cancelled';


--
-- Name: quote_line_items; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.quote_line_items (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    quote_id uuid NOT NULL,
    description text NOT NULL,
    quantite numeric(10,2) DEFAULT 1 NOT NULL,
    prix_unitaire numeric(12,2) NOT NULL,
    tva_rate numeric(5,2) DEFAULT 20.00,
    montant_ht numeric(12,2) NOT NULL,
    montant_tva numeric(12,2) NOT NULL,
    montant_ttc numeric(12,2) NOT NULL,
    ordre integer DEFAULT 0
);


--
-- Name: quotes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.quotes (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid,
    client_id uuid NOT NULL,
    numero text NOT NULL,
    date_emission date DEFAULT CURRENT_DATE NOT NULL,
    date_validite date,
    status text DEFAULT 'brouillon'::text NOT NULL,
    devise text DEFAULT 'EUR'::text,
    total_ht numeric(12,2) DEFAULT 0,
    total_tva numeric(12,2) DEFAULT 0,
    total_ttc numeric(12,2) DEFAULT 0,
    notes text,
    pdf_url text,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now(),
    deal_id uuid,
    mission_id uuid,
    version_number integer DEFAULT 1,
    parent_quote_id uuid,
    deleted_at timestamp with time zone,
    vat_enabled boolean DEFAULT true NOT NULL,
    CONSTRAINT quotes_status_check CHECK ((status = ANY (ARRAY['brouillon'::text, 'envoye'::text])))
);


--
-- Name: COLUMN quotes.deal_id; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.quotes.deal_id IS 'Deal auquel ce devis est lié (obligatoire)';


--
-- Name: COLUMN quotes.deleted_at; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.quotes.deleted_at IS 'Soft delete timestamp. Items with this set are in trash.';


--
-- Name: COLUMN quotes.vat_enabled; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.quotes.vat_enabled IS 'Override: true = show VAT, false = hide VAT. Copied from client on creation.';


--
-- Name: review_collection_items; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.review_collection_items (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    collection_id uuid NOT NULL,
    review_id uuid NOT NULL,
    sort_order integer DEFAULT 0 NOT NULL
);


--
-- Name: TABLE review_collection_items; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.review_collection_items IS 'Items (reviews) dans une collection';


--
-- Name: review_collections; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.review_collections (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    name text NOT NULL,
    description text,
    public_token text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: TABLE review_collections; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.review_collections IS 'Collections/sélections de témoignages pour propositions';


--
-- Name: review_display_preferences; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.review_display_preferences (
    user_id uuid NOT NULL,
    show_ratings_mode text DEFAULT 'all'::text NOT NULL,
    show_comment boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT review_display_preferences_show_ratings_mode_check CHECK ((show_ratings_mode = ANY (ARRAY['all'::text, 'overall_only'::text, 'none'::text])))
);


--
-- Name: TABLE review_display_preferences; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.review_display_preferences IS 'Préférences d''affichage des avis sur page publique';


--
-- Name: review_mission_media; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.review_mission_media (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    invoice_id uuid NOT NULL,
    media_type text NOT NULL,
    media_url text NOT NULL,
    sort_order integer DEFAULT 0 NOT NULL,
    is_public boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    mission_id uuid,
    CONSTRAINT review_mission_media_media_type_check CHECK ((media_type = ANY (ARRAY['image'::text, 'video'::text])))
);


--
-- Name: TABLE review_mission_media; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.review_mission_media IS 'Médias (photos/vidéos) de contexte mission liés à une facture';


--
-- Name: review_request_recipients; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.review_request_recipients (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    review_request_id uuid NOT NULL,
    email text NOT NULL,
    contact_id uuid,
    status text DEFAULT 'sent'::text NOT NULL,
    sent_at timestamp with time zone DEFAULT now() NOT NULL,
    responded_at timestamp with time zone,
    CONSTRAINT review_request_recipients_status_check CHECK ((status = ANY (ARRAY['sent'::text, 'opened'::text, 'responded'::text])))
);


--
-- Name: TABLE review_request_recipients; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.review_request_recipients IS 'Destinataires des demandes d''avis';


--
-- Name: review_requests; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.review_requests (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    invoice_id uuid,
    client_id uuid NOT NULL,
    title text NOT NULL,
    context_text text,
    status text DEFAULT 'sent'::text NOT NULL,
    sent_at timestamp with time zone DEFAULT now() NOT NULL,
    last_reminded_at timestamp with time zone,
    public_token text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    suggested_tags jsonb DEFAULT '[]'::jsonb,
    mission_id uuid,
    template_id uuid,
    CONSTRAINT review_requests_status_check CHECK ((status = ANY (ARRAY['sent'::text, 'pending'::text, 'responded'::text])))
);


--
-- Name: TABLE review_requests; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.review_requests IS 'Demandes d''avis envoyées aux clients';


--
-- Name: COLUMN review_requests.invoice_id; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.review_requests.invoice_id IS 'Facture associée (optionnel). Si NULL, la review request est liée directement à une mission.';


--
-- Name: COLUMN review_requests.mission_id; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.review_requests.mission_id IS 'Mission associée (recommandé). Peut être rempli automatiquement depuis invoice_id.';


--
-- Name: review_templates; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.review_templates (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    name text NOT NULL,
    description text,
    rating_criteria jsonb DEFAULT '[]'::jsonb NOT NULL,
    text_placeholder text DEFAULT 'En quelques mots, comment s''est passée la collaboration ?'::text NOT NULL,
    low_rating_placeholder text DEFAULT 'Pouvez-vous nous dire ce qui pourrait être amélioré ?'::text NOT NULL,
    show_text_field boolean DEFAULT true NOT NULL,
    show_low_rating_field boolean DEFAULT true NOT NULL,
    is_default boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    checkboxes jsonb DEFAULT '[{"id": "confirm_collaboration", "label": "Je confirme avoir collaboré avec {entity}", "order": 0, "is_visible": true}, {"id": "consent_display", "label": "J''autorise l''affichage de mon nom et de ma fonction", "order": 1, "is_visible": true}]'::jsonb NOT NULL,
    collaboration_entity_name text DEFAULT ''::text NOT NULL
);


--
-- Name: TABLE review_templates; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.review_templates IS 'Templates configurables pour les demandes d''avis clients';


--
-- Name: COLUMN review_templates.rating_criteria; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.review_templates.rating_criteria IS 'Critères d''évaluation par étoiles (3-4 max). Format JSON: [{"id": "uuid", "label": "string", "order": number}]';


--
-- Name: COLUMN review_templates.text_placeholder; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.review_templates.text_placeholder IS 'Placeholder du champ de texte libre pour l''avis global';


--
-- Name: COLUMN review_templates.low_rating_placeholder; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.review_templates.low_rating_placeholder IS 'Placeholder affiché quand une note est 1 ou 2 étoiles';


--
-- Name: COLUMN review_templates.show_text_field; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.review_templates.show_text_field IS 'Afficher le champ de texte libre';


--
-- Name: COLUMN review_templates.show_low_rating_field; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.review_templates.show_low_rating_field IS 'Afficher le champ conditionnel pour notes basses';


--
-- Name: COLUMN review_templates.checkboxes; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.review_templates.checkboxes IS 'Cases à cocher configurables (max 4). Format JSON: [{"id": "uuid", "label": "string", "order": number, "is_visible": boolean}]';


--
-- Name: COLUMN review_templates.collaboration_entity_name; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.review_templates.collaboration_entity_name IS 'Nom ou entreprise qui remplace {entity} dans les labels de checkbox';


--
-- Name: reviews; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.reviews (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    review_request_id uuid NOT NULL,
    invoice_id uuid,
    client_id uuid NOT NULL,
    reviewer_name text,
    reviewer_role text,
    reviewer_email text NOT NULL,
    reviewer_company text,
    confirm_collaboration boolean DEFAULT false NOT NULL,
    consent_display_identity boolean DEFAULT false NOT NULL,
    rating_overall integer,
    rating_responsiveness integer,
    rating_quality integer,
    rating_requirements integer,
    rating_communication integer,
    rating_recommendation integer,
    comment text NOT NULL,
    reliability_score integer DEFAULT 0 NOT NULL,
    reliability_level text DEFAULT 'low'::text NOT NULL,
    is_published boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    mission_id uuid,
    reviewer_company_logo_url text,
    is_professional_email boolean,
    publication_notified_at timestamp with time zone,
    CONSTRAINT reviews_rating_communication_check CHECK (((rating_communication IS NULL) OR ((rating_communication >= 1) AND (rating_communication <= 5)))),
    CONSTRAINT reviews_rating_overall_check CHECK (((rating_overall IS NULL) OR ((rating_overall >= 1) AND (rating_overall <= 5)))),
    CONSTRAINT reviews_rating_quality_check CHECK (((rating_quality IS NULL) OR ((rating_quality >= 1) AND (rating_quality <= 5)))),
    CONSTRAINT reviews_rating_recommendation_check CHECK (((rating_recommendation IS NULL) OR ((rating_recommendation >= 1) AND (rating_recommendation <= 5)))),
    CONSTRAINT reviews_rating_requirements_check CHECK (((rating_requirements IS NULL) OR ((rating_requirements >= 1) AND (rating_requirements <= 5)))),
    CONSTRAINT reviews_rating_responsiveness_check CHECK (((rating_responsiveness IS NULL) OR ((rating_responsiveness >= 1) AND (rating_responsiveness <= 5)))),
    CONSTRAINT reviews_reliability_level_check CHECK ((reliability_level = ANY (ARRAY['low'::text, 'medium'::text, 'high'::text]))),
    CONSTRAINT reviews_reliability_score_check CHECK (((reliability_score >= 0) AND (reliability_score <= 100)))
);


--
-- Name: TABLE reviews; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.reviews IS 'Avis clients collectés';


--
-- Name: structure_template_pages; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.structure_template_pages (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    template_id uuid NOT NULL,
    title text NOT NULL,
    sort_order integer DEFAULT 0 NOT NULL,
    is_cover boolean DEFAULT false NOT NULL,
    content jsonb DEFAULT '{"type": "doc", "content": [{"type": "paragraph"}]}'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: structure_templates; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.structure_templates (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    owner_user_id uuid,
    name text NOT NULL,
    description text,
    category text DEFAULT 'general'::text NOT NULL,
    thumbnail_svg text,
    is_system boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: subscriptions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.subscriptions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    supplier_id uuid NOT NULL,
    name text NOT NULL,
    amount numeric(12,2) NOT NULL,
    currency text DEFAULT 'MAD'::text NOT NULL,
    frequency text DEFAULT 'monthly'::text NOT NULL,
    frequency_days integer,
    start_date date NOT NULL,
    next_due_date date NOT NULL,
    auto_debit boolean DEFAULT false NOT NULL,
    status text DEFAULT 'active'::text NOT NULL,
    cancelled_at timestamp with time zone,
    notes text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT subscription_custom_frequency CHECK (((frequency <> 'custom'::text) OR (frequency_days IS NOT NULL))),
    CONSTRAINT subscriptions_amount_check CHECK ((amount > (0)::numeric)),
    CONSTRAINT subscriptions_frequency_check CHECK ((frequency = ANY (ARRAY['monthly'::text, 'quarterly'::text, 'yearly'::text, 'custom'::text]))),
    CONSTRAINT subscriptions_status_check CHECK ((status = ANY (ARRAY['active'::text, 'suspended'::text, 'cancelled'::text])))
);


--
-- Name: subscription_payments; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.subscription_payments WITH (security_invoker='true') AS
 SELECT p.id AS payment_id,
    p.user_id,
    p.subscription_id,
    p.amount,
    p.payment_date,
    p.payment_method,
    p.payment_status,
    p.notes,
    s.name AS subscription_name,
    s.auto_debit,
    c.id AS supplier_id,
    c.nom AS supplier_name,
        CASE
            WHEN (p.payment_status = 'completed'::text) THEN 'completed'::text
            WHEN (p.payment_date < CURRENT_DATE) THEN 'overdue'::text
            WHEN (p.payment_date = CURRENT_DATE) THEN 'due_today'::text
            ELSE 'scheduled'::text
        END AS effective_status
   FROM ((public.payments p
     JOIN public.subscriptions s ON ((s.id = p.subscription_id)))
     JOIN public.clients c ON ((c.id = s.supplier_id)));


--
-- Name: subscriptions_with_supplier; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.subscriptions_with_supplier WITH (security_invoker='true') AS
 SELECT s.id,
    s.user_id,
    s.supplier_id,
    s.name,
    s.amount,
    s.currency,
    s.frequency,
    s.frequency_days,
    s.start_date,
    s.next_due_date,
    s.auto_debit,
    s.status,
    s.cancelled_at,
    s.notes,
    s.created_at,
    s.updated_at,
    c.nom AS supplier_name,
    c.email AS supplier_email,
        CASE
            WHEN (s.status <> 'active'::text) THEN NULL::text
            WHEN (s.next_due_date < CURRENT_DATE) THEN 'overdue'::text
            WHEN (s.next_due_date = CURRENT_DATE) THEN 'due_today'::text
            WHEN (s.next_due_date <= (CURRENT_DATE + '7 days'::interval)) THEN 'due_soon'::text
            ELSE 'upcoming'::text
        END AS due_status
   FROM (public.subscriptions s
     JOIN public.clients c ON ((c.id = s.supplier_id)));


--
-- Name: supplier_consultations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.supplier_consultations (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    title text NOT NULL,
    description text,
    status text DEFAULT 'open'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    CONSTRAINT supplier_consultations_status_check CHECK ((status = ANY (ARRAY['open'::text, 'closed'::text, 'cancelled'::text])))
);


--
-- Name: TABLE supplier_consultations; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.supplier_consultations IS 'Groups supplier quotes for comparison';


--
-- Name: supplier_delivery_notes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.supplier_delivery_notes (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    supplier_id uuid NOT NULL,
    supplier_quote_id uuid,
    purchase_order_id uuid,
    reference text,
    date_reception date DEFAULT CURRENT_DATE NOT NULL,
    notes text,
    document_url text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone
);


--
-- Name: TABLE supplier_delivery_notes; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.supplier_delivery_notes IS 'Delivery notes received from suppliers (attachments)';


--
-- Name: COLUMN supplier_delivery_notes.document_url; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.supplier_delivery_notes.document_url IS 'URL of uploaded document (PDF/image)';


--
-- Name: supplier_invoice_payment_summary; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.supplier_invoice_payment_summary AS
SELECT
    NULL::uuid AS id,
    NULL::uuid AS user_id,
    NULL::text AS numero,
    NULL::uuid AS supplier_id,
    NULL::text AS supplier_name,
    NULL::numeric(12,2) AS total_ttc,
    NULL::text AS status,
    NULL::date AS date_facture,
    NULL::date AS date_echeance,
    NULL::numeric AS total_paid,
    NULL::numeric AS total_refunded,
    NULL::numeric AS remaining,
    NULL::text AS payment_status,
    NULL::bigint AS payment_count;


--
-- Name: VIEW supplier_invoice_payment_summary; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON VIEW public.supplier_invoice_payment_summary IS 'Resume des paiements par facture fournisseur';


--
-- Name: supplier_invoices; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.supplier_invoices (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    supplier_id uuid NOT NULL,
    supplier_quote_id uuid,
    numero text,
    date_facture date,
    date_echeance date,
    total_ht numeric(12,2),
    total_tva numeric(12,2),
    total_ttc numeric(12,2),
    status text DEFAULT 'pending'::text NOT NULL,
    paid_at timestamp with time zone,
    vat_enabled boolean DEFAULT true NOT NULL,
    notes text,
    document_url text,
    ocr_data jsonb,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    CONSTRAINT supplier_invoices_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'paid'::text, 'overdue'::text, 'cancelled'::text])))
);


--
-- Name: TABLE supplier_invoices; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.supplier_invoices IS 'Invoices received from suppliers';


--
-- Name: supplier_quotes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.supplier_quotes (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    consultation_id uuid,
    supplier_id uuid NOT NULL,
    reference text,
    date_devis date,
    date_validite date,
    total_ht numeric(12,2),
    total_tva numeric(12,2),
    total_ttc numeric(12,2),
    status text DEFAULT 'pending'::text NOT NULL,
    is_selected boolean DEFAULT false NOT NULL,
    vat_enabled boolean DEFAULT true NOT NULL,
    notes text,
    document_url text,
    ocr_data jsonb,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    CONSTRAINT supplier_quotes_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'accepted'::text, 'rejected'::text])))
);


--
-- Name: TABLE supplier_quotes; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.supplier_quotes IS 'Quotes received from suppliers';


--
-- Name: tag_colors; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.tag_colors (
    id text NOT NULL,
    label text NOT NULL,
    hex_value text NOT NULL,
    tailwind_class text NOT NULL
);


--
-- Name: task_badges; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.task_badges (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    task_id uuid NOT NULL,
    badge text NOT NULL,
    variant text DEFAULT 'gray'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: task_template_items; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.task_template_items (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    template_id uuid NOT NULL,
    title text NOT NULL,
    description text,
    day_offset integer DEFAULT 0,
    sort_order integer DEFAULT 0 NOT NULL,
    owner_scope text DEFAULT 'me'::text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    category text DEFAULT 'Général'::text NOT NULL,
    subgroup text,
    CONSTRAINT task_template_items_owner_scope_check CHECK ((owner_scope = ANY (ARRAY['me'::text, 'client'::text, 'supplier'::text])))
);


--
-- Name: COLUMN task_template_items.category; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.task_template_items.category IS 'Catégorie pour regroupement visuel (ex: Administratif, Numéros, Logistique)';


--
-- Name: COLUMN task_template_items.subgroup; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.task_template_items.subgroup IS 'Sous-groupe optionnel au sein de la catégorie (ex: Book Test, Prédiction)';


--
-- Name: task_templates; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.task_templates (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    name text NOT NULL,
    description text,
    target_entity_type text,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT task_templates_target_entity_type_check CHECK ((target_entity_type = ANY (ARRAY['deal'::text, 'mission'::text, 'client'::text])))
);


--
-- Name: task_template_items_by_category; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.task_template_items_by_category WITH (security_invoker='true') AS
 SELECT tti.id,
    tti.template_id,
    tti.title,
    tti.description,
    tti.day_offset,
    tti.sort_order,
    tti.owner_scope,
    tti.created_at,
    tti.category,
    tti.subgroup,
    tt.user_id,
    tt.name AS template_name,
    tt.target_entity_type
   FROM (public.task_template_items tti
     JOIN public.task_templates tt ON ((tt.id = tti.template_id)))
  WHERE (tt.is_active = true)
  ORDER BY tti.category, tti.subgroup NULLS FIRST, tti.sort_order;


--
-- Name: task_templates_with_counts; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.task_templates_with_counts AS
SELECT
    NULL::uuid AS id,
    NULL::uuid AS user_id,
    NULL::text AS name,
    NULL::text AS description,
    NULL::text AS target_entity_type,
    NULL::boolean AS is_active,
    NULL::timestamp with time zone AS created_at,
    NULL::timestamp with time zone AS updated_at,
    NULL::bigint AS item_count,
    NULL::integer AS max_day_offset;


--
-- Name: tasks_with_owner; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.tasks_with_owner WITH (security_invoker='true') AS
 SELECT t.id,
    t.user_id,
    t.title,
    t.description,
    t.due_date,
    t.status,
    t.entity_type,
    t.entity_id,
    t.is_system,
    t.completed_at,
    t.created_at,
    t.updated_at,
    t.wait_reason,
    t.owner_scope,
    t.owner_entity_id,
        CASE
            WHEN (t.owner_scope = ANY (ARRAY['client'::text, 'supplier'::text])) THEN owner_ref.nom
            ELSE NULL::text
        END AS owner_name,
    t.owner_scope AS owner_type_label
   FROM (public.tasks t
     LEFT JOIN public.clients owner_ref ON (((t.owner_scope = ANY (ARRAY['client'::text, 'supplier'::text])) AND (t.owner_entity_id = owner_ref.id))));


--
-- Name: template_blocks; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.template_blocks (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    template_id uuid NOT NULL,
    zone public.template_zone NOT NULL,
    block_type public.template_block_type NOT NULL,
    field_id uuid,
    label_override text,
    is_visible boolean DEFAULT true NOT NULL,
    sort_order integer DEFAULT 0 NOT NULL,
    config jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT template_blocks_field_required CHECK (((block_type <> ALL (ARRAY['company_field'::public.template_block_type, 'client_field'::public.template_block_type, 'document_field'::public.template_block_type])) OR (field_id IS NOT NULL)))
);


--
-- Name: TABLE template_blocks; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.template_blocks IS 'Individual blocks within a template, defining layout and content';


--
-- Name: templates; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.templates (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid,
    doc_type public.doc_type NOT NULL,
    name text NOT NULL,
    is_default boolean DEFAULT false NOT NULL,
    version integer DEFAULT 1 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: TABLE templates; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.templates IS 'Document layout templates for quotes and invoices';


--
-- Name: tracking_events; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.tracking_events (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    resource_type text NOT NULL,
    resource_id uuid NOT NULL,
    public_link_id uuid,
    event_type text NOT NULL,
    metadata jsonb DEFAULT '{}'::jsonb,
    ip_address inet,
    user_agent text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT tracking_events_event_type_check CHECK ((event_type = ANY (ARRAY['email_sent'::text, 'link_clicked'::text, 'viewer_opened'::text, 'pdf_downloaded'::text, 'submitted'::text, 'accepted'::text, 'refused'::text]))),
    CONSTRAINT tracking_events_resource_type_check CHECK ((resource_type = ANY (ARRAY['brief'::text, 'proposal'::text, 'quote'::text, 'invoice'::text, 'review_request'::text])))
);


--
-- Name: TABLE tracking_events; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.tracking_events IS 'Evenements de tracking pour analytics (premiere visite uniquement)';


--
-- Name: COLUMN tracking_events.event_type; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.tracking_events.event_type IS 'Type: email_sent, viewer_opened, pdf_downloaded, submitted, accepted, refused';


--
-- Name: COLUMN tracking_events.metadata; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.tracking_events.metadata IS 'Donnees additionnelles (recipient_count, token, etc.)';


--
-- Name: treasury_movements; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.treasury_movements WITH (security_invoker='true') AS
 SELECT p.id,
    p.user_id,
    p.payment_date AS date,
    p.amount,
    p.payment_method,
    p.payment_type,
    p.reference,
    p.notes,
    'in'::text AS direction,
    'client_payment'::text AS movement_type,
    p.invoice_id,
    NULL::uuid AS supplier_invoice_id,
    NULL::uuid AS subscription_id,
    p.client_id,
    NULL::uuid AS supplier_id,
    c.nom AS entity_name,
    i.numero AS document_number,
    COALESCE(p.payment_status, 'completed'::text) AS payment_status,
    p.created_at
   FROM ((public.payments p
     LEFT JOIN public.clients c ON ((c.id = p.client_id)))
     LEFT JOIN public.invoices i ON ((i.id = p.invoice_id)))
  WHERE ((p.payment_type = ANY (ARRAY['payment'::text, 'advance'::text, 'supplier_refund'::text])) AND (p.subscription_id IS NULL))
UNION ALL
 SELECT p.id,
    p.user_id,
    p.payment_date AS date,
    p.amount,
    p.payment_method,
    p.payment_type,
    p.reference,
    p.notes,
    'out'::text AS direction,
    'supplier_payment'::text AS movement_type,
    NULL::uuid AS invoice_id,
    p.supplier_invoice_id,
    NULL::uuid AS subscription_id,
    NULL::uuid AS client_id,
    p.supplier_id,
    c.nom AS entity_name,
    si.numero AS document_number,
    COALESCE(p.payment_status, 'completed'::text) AS payment_status,
    p.created_at
   FROM ((public.payments p
     LEFT JOIN public.clients c ON ((c.id = p.supplier_id)))
     LEFT JOIN public.supplier_invoices si ON ((si.id = p.supplier_invoice_id)))
  WHERE ((p.payment_type = ANY (ARRAY['supplier_payment'::text, 'supplier_advance'::text, 'refund'::text])) AND (p.subscription_id IS NULL))
UNION ALL
 SELECT p.id,
    p.user_id,
    p.payment_date AS date,
    p.amount,
    p.payment_method,
    p.payment_type,
    p.reference,
    p.notes,
    'out'::text AS direction,
    'subscription'::text AS movement_type,
    NULL::uuid AS invoice_id,
    NULL::uuid AS supplier_invoice_id,
    p.subscription_id,
    NULL::uuid AS client_id,
    s.supplier_id,
    s.name AS entity_name,
    NULL::text AS document_number,
    COALESCE(p.payment_status, 'completed'::text) AS payment_status,
    p.created_at
   FROM (public.payments p
     JOIN public.subscriptions s ON ((s.id = p.subscription_id)))
  WHERE (p.payment_type = 'subscription'::text);


--
-- Name: unassociated_client_payments; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.unassociated_client_payments WITH (security_invoker='true') AS
 SELECT p.id,
    p.user_id,
    p.client_id,
    c.nom AS client_name,
    p.mission_id,
    m.title AS mission_title,
    p.amount,
    p.payment_date,
    p.payment_method,
    p.payment_type,
    p.reference,
    p.notes,
    p.created_at,
    (0)::numeric AS allocated_amount,
    p.amount AS available_amount
   FROM ((public.payments p
     LEFT JOIN public.clients c ON ((c.id = p.client_id)))
     LEFT JOIN public.missions m ON ((m.id = p.mission_id)))
  WHERE ((p.invoice_id IS NULL) AND (p.supplier_id IS NULL) AND (p.supplier_invoice_id IS NULL) AND (p.subscription_id IS NULL) AND (p.payment_type = ANY (ARRAY['payment'::text, 'advance'::text])) AND (p.amount > (0)::numeric));


--
-- Name: unassociated_supplier_payments; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.unassociated_supplier_payments WITH (security_invoker='true') AS
 SELECT p.id,
    p.user_id,
    p.supplier_id,
    c.nom AS supplier_name,
    p.mission_id,
    m.title AS mission_title,
    p.deal_id,
    d.title AS deal_name,
    p.amount,
    p.payment_date,
    p.payment_method,
    p.payment_type,
    p.reference,
    p.notes,
    p.created_at,
    (0)::numeric AS allocated_amount,
    p.amount AS available_amount
   FROM (((public.payments p
     LEFT JOIN public.clients c ON ((c.id = p.supplier_id)))
     LEFT JOIN public.missions m ON ((m.id = p.mission_id)))
     LEFT JOIN public.deals d ON ((d.id = p.deal_id)))
  WHERE ((p.supplier_invoice_id IS NULL) AND (p.invoice_id IS NULL) AND (p.subscription_id IS NULL) AND (p.payment_type = ANY (ARRAY['supplier_payment'::text, 'supplier_advance'::text])) AND (p.amount > (0)::numeric));


--
-- Name: user_activities; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.user_activities (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    job_profile_id text NOT NULL,
    label_override text,
    is_default boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: TABLE user_activities; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.user_activities IS 'Activités/casquettes du freelance (max 10)';


--
-- Name: COLUMN user_activities.label_override; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.user_activities.label_override IS 'Permet de personnaliser le nom de l''activité';


--
-- Name: COLUMN user_activities.is_default; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.user_activities.is_default IS 'Activité par défaut pour les nouvelles propositions';


--
-- Name: user_activity_variables; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.user_activity_variables (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    activity_id uuid NOT NULL,
    key text NOT NULL,
    label text NOT NULL,
    type public.user_variable_type DEFAULT 'text'::public.user_variable_type NOT NULL,
    source public.variable_source DEFAULT 'custom'::public.variable_source NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    sort_order integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: TABLE user_activity_variables; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.user_activity_variables IS 'Variables personnalisées par activité du freelance';


--
-- Name: COLUMN user_activity_variables.key; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.user_activity_variables.key IS 'Identifiant snake_case unique par activité';


--
-- Name: COLUMN user_activity_variables.source; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.user_activity_variables.source IS 'seed = copié depuis job_profile_variables, custom = créé manuellement';


--
-- Name: COLUMN user_activity_variables.is_active; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.user_activity_variables.is_active IS 'Variable active ou désactivée';


--
-- Name: user_navigation_preferences; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.user_navigation_preferences (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    tab_key text NOT NULL,
    display_order integer DEFAULT 0 NOT NULL,
    is_visible boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: TABLE user_navigation_preferences; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.user_navigation_preferences IS 'Préférences de navigation personnalisées par utilisateur (ordre et visibilité des onglets)';


--
-- Name: user_navigation_view; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.user_navigation_view WITH (security_invoker='true') AS
 SELECT user_id,
    tab_key,
    display_order,
    is_visible,
        CASE tab_key
            WHEN 'deals'::text THEN 'Deals'::text
            WHEN 'missions'::text THEN 'Missions'::text
            WHEN 'clients'::text THEN 'Clients'::text
            WHEN 'contacts'::text THEN 'Contacts'::text
            WHEN 'invoices'::text THEN 'Factures'::text
            WHEN 'quotes'::text THEN 'Devis'::text
            WHEN 'proposals'::text THEN 'Propositions'::text
            WHEN 'reviews'::text THEN 'Avis'::text
            WHEN 'documents'::text THEN 'Documents'::text
            WHEN 'todos'::text THEN 'Tâches'::text
            ELSE tab_key
        END AS label,
        CASE tab_key
            WHEN 'deals'::text THEN '/deals'::text
            WHEN 'missions'::text THEN '/missions'::text
            WHEN 'clients'::text THEN '/clients'::text
            WHEN 'contacts'::text THEN '/contacts'::text
            WHEN 'invoices'::text THEN '/invoices'::text
            WHEN 'quotes'::text THEN '/quotes'::text
            WHEN 'proposals'::text THEN '/proposals/templates'::text
            WHEN 'reviews'::text THEN '/reviews'::text
            WHEN 'documents'::text THEN '/documents'::text
            WHEN 'todos'::text THEN '/todos'::text
            ELSE '/'::text
        END AS path
   FROM public.user_navigation_preferences unp
  ORDER BY display_order;


--
-- Name: user_profiles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.user_profiles (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    prenom text,
    nom text,
    fonction text,
    telephone text,
    date_anniversaire date,
    photo_url text,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now()
);


--
-- Name: user_tag_library; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.user_tag_library (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    tag text NOT NULL,
    color text DEFAULT 'gray'::text NOT NULL,
    usage_count integer DEFAULT 1,
    last_used_at timestamp with time zone DEFAULT now() NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: user_task_template_categories; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.user_task_template_categories WITH (security_invoker='true') AS
 SELECT DISTINCT tt.user_id,
    tti.category,
    count(DISTINCT tti.id) AS item_count
   FROM (public.task_templates tt
     JOIN public.task_template_items tti ON ((tti.template_id = tt.id)))
  WHERE (tt.is_active = true)
  GROUP BY tt.user_id, tti.category
  ORDER BY tti.category;


--
-- Name: VIEW user_task_template_categories; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON VIEW public.user_task_template_categories IS 'Liste des catégories distinctes de templates de tâches par utilisateur';


--
-- Name: verifolio_activities; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.verifolio_activities (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    profile_id uuid NOT NULL,
    user_activity_id uuid,
    title text NOT NULL,
    description text,
    image_url text,
    sort_order integer DEFAULT 0 NOT NULL,
    is_visible boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    details_text text,
    details_enabled boolean DEFAULT false
);


--
-- Name: TABLE verifolio_activities; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.verifolio_activities IS 'Activités affichées sur la page publique Verifolio';


--
-- Name: COLUMN verifolio_activities.user_activity_id; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.verifolio_activities.user_activity_id IS 'Lien optionnel vers user_activities pour cohérence';


--
-- Name: COLUMN verifolio_activities.image_url; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.verifolio_activities.image_url IS 'URL image ou icône illustrant l''activité';


--
-- Name: verifolio_activity_medias; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.verifolio_activity_medias (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    activity_id uuid NOT NULL,
    media_type text NOT NULL,
    url text NOT NULL,
    caption text,
    sort_order integer DEFAULT 0,
    created_at timestamp with time zone DEFAULT now(),
    CONSTRAINT verifolio_activity_medias_type_check CHECK ((media_type = ANY (ARRAY['image'::text, 'video'::text])))
);


--
-- Name: verifolio_ctas; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.verifolio_ctas (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    profile_id uuid NOT NULL,
    label text NOT NULL,
    url text NOT NULL,
    icon text,
    variant text DEFAULT 'secondary'::text,
    sort_order integer DEFAULT 0,
    created_at timestamp with time zone DEFAULT now(),
    CONSTRAINT verifolio_ctas_variant_check CHECK ((variant = ANY (ARRAY['primary'::text, 'secondary'::text])))
);


--
-- Name: verifolio_missions; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.verifolio_missions AS
SELECT
    NULL::uuid AS id,
    NULL::uuid AS user_id,
    NULL::uuid AS deal_id,
    NULL::uuid AS client_id,
    NULL::text AS title,
    NULL::text AS description,
    NULL::text AS status,
    NULL::timestamp with time zone AS started_at,
    NULL::timestamp with time zone AS delivered_at,
    NULL::timestamp with time zone AS to_invoice_at,
    NULL::timestamp with time zone AS invoiced_at,
    NULL::timestamp with time zone AS paid_at,
    NULL::timestamp with time zone AS closed_at,
    NULL::timestamp with time zone AS cancelled_at,
    NULL::boolean AS visible_on_verifolio,
    NULL::numeric(10,2) AS estimated_amount,
    NULL::numeric(10,2) AS final_amount,
    NULL::timestamp with time zone AS created_at,
    NULL::timestamp with time zone AS updated_at,
    NULL::text AS mission_context,
    NULL::text AS client_nom,
    NULL::bigint AS published_reviews_count;


--
-- Name: verifolio_profiles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.verifolio_profiles (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    slug text NOT NULL,
    is_published boolean DEFAULT false NOT NULL,
    photo_url text,
    display_name text NOT NULL,
    title text,
    bio text,
    cta1_label text,
    cta1_url text,
    cta2_label text,
    cta2_url text,
    show_activities boolean DEFAULT true NOT NULL,
    show_reviews boolean DEFAULT true NOT NULL,
    reviews_min_rating integer,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    theme_color text DEFAULT 'blue'::text,
    show_company_logo boolean DEFAULT true,
    CONSTRAINT verifolio_profiles_reviews_min_rating_check CHECK (((reviews_min_rating IS NULL) OR ((reviews_min_rating >= 1) AND (reviews_min_rating <= 5)))),
    CONSTRAINT verifolio_profiles_theme_color_check CHECK ((theme_color = ANY (ARRAY['blue'::text, 'indigo'::text, 'purple'::text, 'pink'::text, 'red'::text, 'orange'::text, 'yellow'::text, 'lime'::text, 'green'::text, 'teal'::text, 'cyan'::text, 'gray'::text])))
);


--
-- Name: TABLE verifolio_profiles; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.verifolio_profiles IS 'Profils publics Verifolio des freelances';


--
-- Name: COLUMN verifolio_profiles.slug; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.verifolio_profiles.slug IS 'URL publique unique (ex: jean-dupont)';


--
-- Name: COLUMN verifolio_profiles.cta1_label; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.verifolio_profiles.cta1_label IS 'Label du premier CTA (ex: Me contacter)';


--
-- Name: COLUMN verifolio_profiles.cta1_url; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.verifolio_profiles.cta1_url IS 'URL du premier CTA (ex: mailto:, https://)';


--
-- Name: COLUMN verifolio_profiles.reviews_min_rating; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.verifolio_profiles.reviews_min_rating IS 'Note minimum pour afficher un avis (1-5)';


--
-- Name: verifolio_review_selections; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.verifolio_review_selections (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    profile_id uuid NOT NULL,
    review_id uuid NOT NULL,
    activity_id uuid,
    sort_order integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: TABLE verifolio_review_selections; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.verifolio_review_selections IS 'Sélection des avis à afficher sur Verifolio';


--
-- Name: activity_logs activity_logs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.activity_logs
    ADD CONSTRAINT activity_logs_pkey PRIMARY KEY (id);


--
-- Name: ai_action_logs ai_action_logs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ai_action_logs
    ADD CONSTRAINT ai_action_logs_pkey PRIMARY KEY (id);


--
-- Name: ai_rules ai_rules_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ai_rules
    ADD CONSTRAINT ai_rules_pkey PRIMARY KEY (id);


--
-- Name: ai_suggestions ai_suggestions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ai_suggestions
    ADD CONSTRAINT ai_suggestions_pkey PRIMARY KEY (id);


--
-- Name: badge_definitions badge_definitions_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.badge_definitions
    ADD CONSTRAINT badge_definitions_code_key UNIQUE (code);


--
-- Name: badge_definitions badge_definitions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.badge_definitions
    ADD CONSTRAINT badge_definitions_pkey PRIMARY KEY (id);


--
-- Name: badge_types badge_types_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.badge_types
    ADD CONSTRAINT badge_types_pkey PRIMARY KEY (id);


--
-- Name: brief_questions brief_questions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.brief_questions
    ADD CONSTRAINT brief_questions_pkey PRIMARY KEY (id);


--
-- Name: brief_responses brief_responses_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.brief_responses
    ADD CONSTRAINT brief_responses_pkey PRIMARY KEY (id);


--
-- Name: brief_template_questions brief_template_questions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.brief_template_questions
    ADD CONSTRAINT brief_template_questions_pkey PRIMARY KEY (id);


--
-- Name: brief_templates brief_templates_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.brief_templates
    ADD CONSTRAINT brief_templates_pkey PRIMARY KEY (id);


--
-- Name: briefs briefs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.briefs
    ADD CONSTRAINT briefs_pkey PRIMARY KEY (id);


--
-- Name: briefs briefs_public_token_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.briefs
    ADD CONSTRAINT briefs_public_token_key UNIQUE (public_token);


--
-- Name: calendar_event_links calendar_event_links_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.calendar_event_links
    ADD CONSTRAINT calendar_event_links_pkey PRIMARY KEY (id);


--
-- Name: client_contacts client_contacts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.client_contacts
    ADD CONSTRAINT client_contacts_pkey PRIMARY KEY (id);


--
-- Name: client_contacts client_contacts_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.client_contacts
    ADD CONSTRAINT client_contacts_unique UNIQUE (client_id, contact_id);


--
-- Name: clients clients_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.clients
    ADD CONSTRAINT clients_pkey PRIMARY KEY (id);


--
-- Name: companies companies_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.companies
    ADD CONSTRAINT companies_pkey PRIMARY KEY (id);


--
-- Name: companies companies_user_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.companies
    ADD CONSTRAINT companies_user_id_key UNIQUE (user_id);


--
-- Name: contacts contacts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.contacts
    ADD CONSTRAINT contacts_pkey PRIMARY KEY (id);


--
-- Name: custom_field_values custom_field_values_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.custom_field_values
    ADD CONSTRAINT custom_field_values_pkey PRIMARY KEY (id);


--
-- Name: custom_field_values custom_field_values_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.custom_field_values
    ADD CONSTRAINT custom_field_values_unique UNIQUE (user_id, field_id, entity_type, entity_id);


--
-- Name: custom_fields custom_fields_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.custom_fields
    ADD CONSTRAINT custom_fields_pkey PRIMARY KEY (id);


--
-- Name: custom_fields custom_fields_user_scope_key_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.custom_fields
    ADD CONSTRAINT custom_fields_user_scope_key_unique UNIQUE (user_id, scope, key);


--
-- Name: deal_badges deal_badges_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.deal_badges
    ADD CONSTRAINT deal_badges_pkey PRIMARY KEY (id);


--
-- Name: deal_contacts deal_contacts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.deal_contacts
    ADD CONSTRAINT deal_contacts_pkey PRIMARY KEY (id);


--
-- Name: deal_documents deal_documents_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.deal_documents
    ADD CONSTRAINT deal_documents_pkey PRIMARY KEY (id);


--
-- Name: deal_tags deal_tags_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.deal_tags
    ADD CONSTRAINT deal_tags_pkey PRIMARY KEY (id);


--
-- Name: deals deals_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.deals
    ADD CONSTRAINT deals_pkey PRIMARY KEY (id);


--
-- Name: delivery_note_line_items delivery_note_line_items_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.delivery_note_line_items
    ADD CONSTRAINT delivery_note_line_items_pkey PRIMARY KEY (id);


--
-- Name: delivery_notes delivery_notes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.delivery_notes
    ADD CONSTRAINT delivery_notes_pkey PRIMARY KEY (id);


--
-- Name: documents documents_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.documents
    ADD CONSTRAINT documents_pkey PRIMARY KEY (id);


--
-- Name: expense_categories expense_categories_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.expense_categories
    ADD CONSTRAINT expense_categories_pkey PRIMARY KEY (id);


--
-- Name: expenses expenses_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.expenses
    ADD CONSTRAINT expenses_pkey PRIMARY KEY (id);


--
-- Name: google_calendar_tokens google_calendar_tokens_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.google_calendar_tokens
    ADD CONSTRAINT google_calendar_tokens_pkey PRIMARY KEY (id);


--
-- Name: invoice_line_items invoice_line_items_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invoice_line_items
    ADD CONSTRAINT invoice_line_items_pkey PRIMARY KEY (id);


--
-- Name: invoices invoices_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invoices
    ADD CONSTRAINT invoices_pkey PRIMARY KEY (id);


--
-- Name: job_profile_variables job_profile_variables_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.job_profile_variables
    ADD CONSTRAINT job_profile_variables_pkey PRIMARY KEY (id);


--
-- Name: job_profile_variables job_profile_variables_profile_id_key_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.job_profile_variables
    ADD CONSTRAINT job_profile_variables_profile_id_key_key UNIQUE (profile_id, key);


--
-- Name: job_profiles job_profiles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.job_profiles
    ADD CONSTRAINT job_profiles_pkey PRIMARY KEY (id);


--
-- Name: mission_badges mission_badges_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.mission_badges
    ADD CONSTRAINT mission_badges_pkey PRIMARY KEY (id);


--
-- Name: mission_contacts mission_contacts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.mission_contacts
    ADD CONSTRAINT mission_contacts_pkey PRIMARY KEY (id);


--
-- Name: mission_invoices mission_invoices_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.mission_invoices
    ADD CONSTRAINT mission_invoices_pkey PRIMARY KEY (id);


--
-- Name: mission_suppliers mission_suppliers_mission_id_supplier_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.mission_suppliers
    ADD CONSTRAINT mission_suppliers_mission_id_supplier_id_key UNIQUE (mission_id, supplier_id);


--
-- Name: mission_suppliers mission_suppliers_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.mission_suppliers
    ADD CONSTRAINT mission_suppliers_pkey PRIMARY KEY (id);


--
-- Name: mission_tags mission_tags_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.mission_tags
    ADD CONSTRAINT mission_tags_pkey PRIMARY KEY (id);


--
-- Name: missions missions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.missions
    ADD CONSTRAINT missions_pkey PRIMARY KEY (id);


--
-- Name: note_links note_links_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.note_links
    ADD CONSTRAINT note_links_pkey PRIMARY KEY (id);


--
-- Name: notes notes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notes
    ADD CONSTRAINT notes_pkey PRIMARY KEY (id);


--
-- Name: number_sequences number_sequences_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.number_sequences
    ADD CONSTRAINT number_sequences_pkey PRIMARY KEY (id);


--
-- Name: number_sequences number_sequences_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.number_sequences
    ADD CONSTRAINT number_sequences_unique UNIQUE (user_id, doc_type, period_key, prefix_key);


--
-- Name: outbound_messages outbound_messages_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.outbound_messages
    ADD CONSTRAINT outbound_messages_pkey PRIMARY KEY (id);


--
-- Name: payments payments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payments
    ADD CONSTRAINT payments_pkey PRIMARY KEY (id);


--
-- Name: proposal_blocks proposal_blocks_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.proposal_blocks
    ADD CONSTRAINT proposal_blocks_pkey PRIMARY KEY (id);


--
-- Name: proposal_comments proposal_comments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.proposal_comments
    ADD CONSTRAINT proposal_comments_pkey PRIMARY KEY (id);


--
-- Name: proposal_page_sections proposal_page_sections_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.proposal_page_sections
    ADD CONSTRAINT proposal_page_sections_pkey PRIMARY KEY (id);


--
-- Name: proposal_pages proposal_pages_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.proposal_pages
    ADD CONSTRAINT proposal_pages_pkey PRIMARY KEY (id);


--
-- Name: proposal_recipients proposal_recipients_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.proposal_recipients
    ADD CONSTRAINT proposal_recipients_pkey PRIMARY KEY (id);


--
-- Name: proposal_sections proposal_sections_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.proposal_sections
    ADD CONSTRAINT proposal_sections_pkey PRIMARY KEY (id);


--
-- Name: proposal_template_sections proposal_template_sections_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.proposal_template_sections
    ADD CONSTRAINT proposal_template_sections_pkey PRIMARY KEY (id);


--
-- Name: proposal_templates proposal_templates_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.proposal_templates
    ADD CONSTRAINT proposal_templates_pkey PRIMARY KEY (id);


--
-- Name: proposal_variables proposal_variables_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.proposal_variables
    ADD CONSTRAINT proposal_variables_pkey PRIMARY KEY (id);


--
-- Name: proposals proposals_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.proposals
    ADD CONSTRAINT proposals_pkey PRIMARY KEY (id);


--
-- Name: proposals proposals_public_token_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.proposals
    ADD CONSTRAINT proposals_public_token_key UNIQUE (public_token);


--
-- Name: public_links public_links_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.public_links
    ADD CONSTRAINT public_links_pkey PRIMARY KEY (id);


--
-- Name: purchase_order_line_items purchase_order_line_items_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchase_order_line_items
    ADD CONSTRAINT purchase_order_line_items_pkey PRIMARY KEY (id);


--
-- Name: purchase_orders purchase_orders_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchase_orders
    ADD CONSTRAINT purchase_orders_pkey PRIMARY KEY (id);


--
-- Name: quote_line_items quote_line_items_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.quote_line_items
    ADD CONSTRAINT quote_line_items_pkey PRIMARY KEY (id);


--
-- Name: quotes quotes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.quotes
    ADD CONSTRAINT quotes_pkey PRIMARY KEY (id);


--
-- Name: review_collection_items review_collection_items_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.review_collection_items
    ADD CONSTRAINT review_collection_items_pkey PRIMARY KEY (id);


--
-- Name: review_collections review_collections_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.review_collections
    ADD CONSTRAINT review_collections_pkey PRIMARY KEY (id);


--
-- Name: review_collections review_collections_public_token_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.review_collections
    ADD CONSTRAINT review_collections_public_token_key UNIQUE (public_token);


--
-- Name: review_display_preferences review_display_preferences_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.review_display_preferences
    ADD CONSTRAINT review_display_preferences_pkey PRIMARY KEY (user_id);


--
-- Name: review_mission_media review_mission_media_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.review_mission_media
    ADD CONSTRAINT review_mission_media_pkey PRIMARY KEY (id);


--
-- Name: review_request_recipients review_request_recipients_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.review_request_recipients
    ADD CONSTRAINT review_request_recipients_pkey PRIMARY KEY (id);


--
-- Name: review_requests review_requests_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.review_requests
    ADD CONSTRAINT review_requests_pkey PRIMARY KEY (id);


--
-- Name: review_requests review_requests_public_token_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.review_requests
    ADD CONSTRAINT review_requests_public_token_key UNIQUE (public_token);


--
-- Name: review_templates review_templates_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.review_templates
    ADD CONSTRAINT review_templates_pkey PRIMARY KEY (id);


--
-- Name: reviews reviews_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reviews
    ADD CONSTRAINT reviews_pkey PRIMARY KEY (id);


--
-- Name: structure_template_pages structure_template_pages_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.structure_template_pages
    ADD CONSTRAINT structure_template_pages_pkey PRIMARY KEY (id);


--
-- Name: structure_templates structure_templates_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.structure_templates
    ADD CONSTRAINT structure_templates_pkey PRIMARY KEY (id);


--
-- Name: subscriptions subscriptions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.subscriptions
    ADD CONSTRAINT subscriptions_pkey PRIMARY KEY (id);


--
-- Name: supplier_consultations supplier_consultations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.supplier_consultations
    ADD CONSTRAINT supplier_consultations_pkey PRIMARY KEY (id);


--
-- Name: supplier_delivery_notes supplier_delivery_notes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.supplier_delivery_notes
    ADD CONSTRAINT supplier_delivery_notes_pkey PRIMARY KEY (id);


--
-- Name: supplier_invoices supplier_invoices_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.supplier_invoices
    ADD CONSTRAINT supplier_invoices_pkey PRIMARY KEY (id);


--
-- Name: supplier_quotes supplier_quotes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.supplier_quotes
    ADD CONSTRAINT supplier_quotes_pkey PRIMARY KEY (id);


--
-- Name: tag_colors tag_colors_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tag_colors
    ADD CONSTRAINT tag_colors_pkey PRIMARY KEY (id);


--
-- Name: task_badges task_badges_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.task_badges
    ADD CONSTRAINT task_badges_pkey PRIMARY KEY (id);


--
-- Name: task_template_items task_template_items_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.task_template_items
    ADD CONSTRAINT task_template_items_pkey PRIMARY KEY (id);


--
-- Name: task_templates task_templates_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.task_templates
    ADD CONSTRAINT task_templates_pkey PRIMARY KEY (id);


--
-- Name: tasks tasks_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tasks
    ADD CONSTRAINT tasks_pkey PRIMARY KEY (id);


--
-- Name: template_blocks template_blocks_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.template_blocks
    ADD CONSTRAINT template_blocks_pkey PRIMARY KEY (id);


--
-- Name: templates templates_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.templates
    ADD CONSTRAINT templates_pkey PRIMARY KEY (id);


--
-- Name: tracking_events tracking_events_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tracking_events
    ADD CONSTRAINT tracking_events_pkey PRIMARY KEY (id);


--
-- Name: deal_badges unique_deal_badge; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.deal_badges
    ADD CONSTRAINT unique_deal_badge UNIQUE (deal_id, badge);


--
-- Name: deal_contacts unique_deal_contact; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.deal_contacts
    ADD CONSTRAINT unique_deal_contact UNIQUE (deal_id, contact_id);


--
-- Name: deal_documents unique_deal_document; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.deal_documents
    ADD CONSTRAINT unique_deal_document UNIQUE (deal_id, document_type, quote_id, proposal_id);


--
-- Name: deal_tags unique_deal_tag; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.deal_tags
    ADD CONSTRAINT unique_deal_tag UNIQUE (deal_id, tag);


--
-- Name: calendar_event_links unique_google_event_link; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.calendar_event_links
    ADD CONSTRAINT unique_google_event_link UNIQUE (user_id, google_event_id);


--
-- Name: mission_badges unique_mission_badge; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.mission_badges
    ADD CONSTRAINT unique_mission_badge UNIQUE (mission_id, badge);


--
-- Name: mission_contacts unique_mission_contact; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.mission_contacts
    ADD CONSTRAINT unique_mission_contact UNIQUE (mission_id, contact_id);


--
-- Name: mission_invoices unique_mission_invoice; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.mission_invoices
    ADD CONSTRAINT unique_mission_invoice UNIQUE (mission_id, invoice_id);


--
-- Name: missions unique_mission_per_deal; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.missions
    ADD CONSTRAINT unique_mission_per_deal UNIQUE (deal_id);


--
-- Name: mission_tags unique_mission_tag; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.mission_tags
    ADD CONSTRAINT unique_mission_tag UNIQUE (mission_id, tag);


--
-- Name: note_links unique_note_entity_link; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.note_links
    ADD CONSTRAINT unique_note_entity_link UNIQUE (note_id, entity_type, entity_id);


--
-- Name: brief_responses unique_question_response; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.brief_responses
    ADD CONSTRAINT unique_question_response UNIQUE (question_id);


--
-- Name: review_request_recipients unique_recipient_email; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.review_request_recipients
    ADD CONSTRAINT unique_recipient_email UNIQUE (review_request_id, email);


--
-- Name: CONSTRAINT unique_recipient_email ON review_request_recipients; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON CONSTRAINT unique_recipient_email ON public.review_request_recipients IS 'Un destinataire unique par email par request';


--
-- Name: review_collection_items unique_review_in_collection; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.review_collection_items
    ADD CONSTRAINT unique_review_in_collection UNIQUE (collection_id, review_id);


--
-- Name: CONSTRAINT unique_review_in_collection ON review_collection_items; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON CONSTRAINT unique_review_in_collection ON public.review_collection_items IS 'Une review unique par collection';


--
-- Name: reviews unique_review_per_email; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reviews
    ADD CONSTRAINT unique_review_per_email UNIQUE (review_request_id, reviewer_email);


--
-- Name: CONSTRAINT unique_review_per_email ON reviews; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON CONSTRAINT unique_review_per_email ON public.reviews IS 'Une seule review par email par request';


--
-- Name: verifolio_review_selections unique_review_per_profile; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.verifolio_review_selections
    ADD CONSTRAINT unique_review_per_profile UNIQUE (profile_id, review_id);


--
-- Name: task_badges unique_task_badge; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.task_badges
    ADD CONSTRAINT unique_task_badge UNIQUE (task_id, badge);


--
-- Name: google_calendar_tokens unique_user_calendar_token; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.google_calendar_tokens
    ADD CONSTRAINT unique_user_calendar_token UNIQUE (user_id);


--
-- Name: user_navigation_preferences unique_user_tab; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_navigation_preferences
    ADD CONSTRAINT unique_user_tab UNIQUE (user_id, tab_key);


--
-- Name: user_tag_library unique_user_tag; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_tag_library
    ADD CONSTRAINT unique_user_tag UNIQUE (user_id, tag);


--
-- Name: proposal_recipients uq_proposal_recipient; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.proposal_recipients
    ADD CONSTRAINT uq_proposal_recipient UNIQUE (proposal_id, contact_id);


--
-- Name: proposal_variables uq_proposal_variable; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.proposal_variables
    ADD CONSTRAINT uq_proposal_variable UNIQUE (proposal_id, key);


--
-- Name: user_activities user_activities_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_activities
    ADD CONSTRAINT user_activities_pkey PRIMARY KEY (id);


--
-- Name: user_activities user_activities_user_id_job_profile_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_activities
    ADD CONSTRAINT user_activities_user_id_job_profile_id_key UNIQUE (user_id, job_profile_id);


--
-- Name: user_activity_variables user_activity_variables_activity_id_key_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_activity_variables
    ADD CONSTRAINT user_activity_variables_activity_id_key_key UNIQUE (activity_id, key);


--
-- Name: user_activity_variables user_activity_variables_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_activity_variables
    ADD CONSTRAINT user_activity_variables_pkey PRIMARY KEY (id);


--
-- Name: user_navigation_preferences user_navigation_preferences_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_navigation_preferences
    ADD CONSTRAINT user_navigation_preferences_pkey PRIMARY KEY (id);


--
-- Name: user_profiles user_profiles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_profiles
    ADD CONSTRAINT user_profiles_pkey PRIMARY KEY (id);


--
-- Name: user_profiles user_profiles_user_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_profiles
    ADD CONSTRAINT user_profiles_user_id_key UNIQUE (user_id);


--
-- Name: user_tag_library user_tag_library_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_tag_library
    ADD CONSTRAINT user_tag_library_pkey PRIMARY KEY (id);


--
-- Name: verifolio_activities verifolio_activities_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.verifolio_activities
    ADD CONSTRAINT verifolio_activities_pkey PRIMARY KEY (id);


--
-- Name: verifolio_activity_medias verifolio_activity_medias_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.verifolio_activity_medias
    ADD CONSTRAINT verifolio_activity_medias_pkey PRIMARY KEY (id);


--
-- Name: verifolio_ctas verifolio_ctas_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.verifolio_ctas
    ADD CONSTRAINT verifolio_ctas_pkey PRIMARY KEY (id);


--
-- Name: verifolio_profiles verifolio_profiles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.verifolio_profiles
    ADD CONSTRAINT verifolio_profiles_pkey PRIMARY KEY (id);


--
-- Name: verifolio_profiles verifolio_profiles_slug_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.verifolio_profiles
    ADD CONSTRAINT verifolio_profiles_slug_key UNIQUE (slug);


--
-- Name: verifolio_profiles verifolio_profiles_user_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.verifolio_profiles
    ADD CONSTRAINT verifolio_profiles_user_id_key UNIQUE (user_id);


--
-- Name: verifolio_review_selections verifolio_review_selections_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.verifolio_review_selections
    ADD CONSTRAINT verifolio_review_selections_pkey PRIMARY KEY (id);


--
-- Name: idx_activity_logs_entity; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_activity_logs_entity ON public.activity_logs USING btree (entity_type, entity_id);


--
-- Name: idx_activity_logs_user_created; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_activity_logs_user_created ON public.activity_logs USING btree (user_id, created_at DESC);


--
-- Name: idx_ai_action_logs_entity; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_ai_action_logs_entity ON public.ai_action_logs USING btree (entity_type, entity_id);


--
-- Name: idx_ai_action_logs_user; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_ai_action_logs_user ON public.ai_action_logs USING btree (user_id, created_at);


--
-- Name: idx_ai_suggestions_entity; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_ai_suggestions_entity ON public.ai_suggestions USING btree (entity_type, entity_id);


--
-- Name: idx_ai_suggestions_priority; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_ai_suggestions_priority ON public.ai_suggestions USING btree (priority, created_at);


--
-- Name: idx_ai_suggestions_user_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_ai_suggestions_user_status ON public.ai_suggestions USING btree (user_id, status);


--
-- Name: idx_brief_questions_brief; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_brief_questions_brief ON public.brief_questions USING btree (brief_id);


--
-- Name: idx_brief_questions_position; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_brief_questions_position ON public.brief_questions USING btree (brief_id, "position");


--
-- Name: idx_brief_responses_question; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_brief_responses_question ON public.brief_responses USING btree (question_id);


--
-- Name: idx_brief_template_questions_position; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_brief_template_questions_position ON public.brief_template_questions USING btree (template_id, "position");


--
-- Name: idx_brief_template_questions_template; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_brief_template_questions_template ON public.brief_template_questions USING btree (template_id);


--
-- Name: idx_brief_templates_default; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_brief_templates_default ON public.brief_templates USING btree (user_id, is_default) WHERE (is_default = true);


--
-- Name: idx_brief_templates_user; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_brief_templates_user ON public.brief_templates USING btree (user_id);


--
-- Name: idx_briefs_client; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_briefs_client ON public.briefs USING btree (client_id);


--
-- Name: idx_briefs_deal; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_briefs_deal ON public.briefs USING btree (deal_id);


--
-- Name: idx_briefs_deleted; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_briefs_deleted ON public.briefs USING btree (deleted_at) WHERE (deleted_at IS NOT NULL);


--
-- Name: idx_briefs_public_token; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_briefs_public_token ON public.briefs USING btree (public_token) WHERE (public_token IS NOT NULL);


--
-- Name: idx_briefs_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_briefs_status ON public.briefs USING btree (status);


--
-- Name: idx_briefs_user; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_briefs_user ON public.briefs USING btree (user_id);


--
-- Name: idx_calendar_links_client; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_calendar_links_client ON public.calendar_event_links USING btree (client_id) WHERE (client_id IS NOT NULL);


--
-- Name: idx_calendar_links_contact; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_calendar_links_contact ON public.calendar_event_links USING btree (contact_id) WHERE (contact_id IS NOT NULL);


--
-- Name: idx_calendar_links_deal; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_calendar_links_deal ON public.calendar_event_links USING btree (deal_id) WHERE (deal_id IS NOT NULL);


--
-- Name: idx_calendar_links_event_start; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_calendar_links_event_start ON public.calendar_event_links USING btree (event_start);


--
-- Name: idx_calendar_links_google_event; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_calendar_links_google_event ON public.calendar_event_links USING btree (google_event_id);


--
-- Name: idx_calendar_links_mission; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_calendar_links_mission ON public.calendar_event_links USING btree (mission_id) WHERE (mission_id IS NOT NULL);


--
-- Name: idx_calendar_links_user; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_calendar_links_user ON public.calendar_event_links USING btree (user_id);


--
-- Name: idx_calendar_tokens_user; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_calendar_tokens_user ON public.google_calendar_tokens USING btree (user_id);


--
-- Name: idx_client_contacts_billing; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_client_contacts_billing ON public.client_contacts USING btree (client_id) WHERE (handles_billing = true);


--
-- Name: idx_client_contacts_client; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_client_contacts_client ON public.client_contacts USING btree (client_id);


--
-- Name: idx_client_contacts_commercial; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_client_contacts_commercial ON public.client_contacts USING btree (client_id) WHERE (handles_commercial = true);


--
-- Name: idx_client_contacts_contact; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_client_contacts_contact ON public.client_contacts USING btree (contact_id);


--
-- Name: idx_client_contacts_contact_client; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_client_contacts_contact_client ON public.client_contacts USING btree (contact_id, client_id);


--
-- Name: idx_client_contacts_management; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_client_contacts_management ON public.client_contacts USING btree (client_id) WHERE (handles_management = true);


--
-- Name: idx_client_contacts_ops; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_client_contacts_ops ON public.client_contacts USING btree (client_id) WHERE (handles_ops = true);


--
-- Name: idx_clients_created_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_clients_created_at ON public.clients USING btree (created_at DESC);


--
-- Name: idx_clients_deleted_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_clients_deleted_at ON public.clients USING btree (deleted_at) WHERE (deleted_at IS NOT NULL);


--
-- Name: idx_clients_is_client; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_clients_is_client ON public.clients USING btree (user_id, is_client) WHERE ((deleted_at IS NULL) AND (is_client = true));


--
-- Name: idx_clients_is_supplier; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_clients_is_supplier ON public.clients USING btree (user_id, is_supplier) WHERE ((deleted_at IS NULL) AND (is_supplier = true));


--
-- Name: idx_clients_logo_url; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_clients_logo_url ON public.clients USING btree (logo_url) WHERE (logo_url IS NOT NULL);


--
-- Name: idx_clients_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_clients_user_id ON public.clients USING btree (user_id);


--
-- Name: idx_collection_items_collection_order; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_collection_items_collection_order ON public.review_collection_items USING btree (collection_id, sort_order);


--
-- Name: idx_companies_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_companies_user_id ON public.companies USING btree (user_id);


--
-- Name: idx_contacts_civilite; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_contacts_civilite ON public.contacts USING btree (civilite);


--
-- Name: idx_contacts_deleted_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_contacts_deleted_at ON public.contacts USING btree (deleted_at) WHERE (deleted_at IS NOT NULL);


--
-- Name: idx_contacts_email; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_contacts_email ON public.contacts USING btree (email);


--
-- Name: idx_contacts_nom; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_contacts_nom ON public.contacts USING btree (user_id, nom);


--
-- Name: idx_contacts_nom_lower; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_contacts_nom_lower ON public.contacts USING btree (user_id, lower(nom));


--
-- Name: idx_contacts_prenom; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_contacts_prenom ON public.contacts USING btree (prenom);


--
-- Name: idx_contacts_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_contacts_user_id ON public.contacts USING btree (user_id);


--
-- Name: idx_custom_field_values_entity; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_custom_field_values_entity ON public.custom_field_values USING btree (user_id, entity_type, entity_id);


--
-- Name: idx_custom_field_values_field; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_custom_field_values_field ON public.custom_field_values USING btree (field_id);


--
-- Name: idx_custom_fields_scope; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_custom_fields_scope ON public.custom_fields USING btree (user_id, scope);


--
-- Name: idx_custom_fields_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_custom_fields_user_id ON public.custom_fields USING btree (user_id);


--
-- Name: idx_deal_badges_deal; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_deal_badges_deal ON public.deal_badges USING btree (deal_id);


--
-- Name: idx_deal_contacts_contact; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_deal_contacts_contact ON public.deal_contacts USING btree (contact_id);


--
-- Name: idx_deal_contacts_deal; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_deal_contacts_deal ON public.deal_contacts USING btree (deal_id);


--
-- Name: idx_deal_documents_deal; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_deal_documents_deal ON public.deal_documents USING btree (deal_id);


--
-- Name: idx_deal_documents_proposal; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_deal_documents_proposal ON public.deal_documents USING btree (proposal_id);


--
-- Name: idx_deal_documents_quote; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_deal_documents_quote ON public.deal_documents USING btree (quote_id);


--
-- Name: idx_deal_tags_deal; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_deal_tags_deal ON public.deal_tags USING btree (deal_id);


--
-- Name: idx_deals_client; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_deals_client ON public.deals USING btree (client_id);


--
-- Name: idx_deals_currency; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_deals_currency ON public.deals USING btree (currency);


--
-- Name: idx_deals_deleted_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_deals_deleted_at ON public.deals USING btree (deleted_at) WHERE (deleted_at IS NOT NULL);


--
-- Name: idx_deals_mission; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_deals_mission ON public.deals USING btree (mission_id);


--
-- Name: idx_deals_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_deals_status ON public.deals USING btree (user_id, status);


--
-- Name: idx_deals_user; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_deals_user ON public.deals USING btree (user_id);


--
-- Name: idx_delivery_note_line_items_delivery_note_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_delivery_note_line_items_delivery_note_id ON public.delivery_note_line_items USING btree (delivery_note_id);


--
-- Name: idx_delivery_notes_client_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_delivery_notes_client_id ON public.delivery_notes USING btree (client_id);


--
-- Name: idx_delivery_notes_mission_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_delivery_notes_mission_id ON public.delivery_notes USING btree (mission_id);


--
-- Name: idx_delivery_notes_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_delivery_notes_user_id ON public.delivery_notes USING btree (user_id);


--
-- Name: idx_documents_doc_kind; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_documents_doc_kind ON public.documents USING btree (doc_kind);


--
-- Name: idx_documents_entity_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_documents_entity_id ON public.documents USING btree (entity_id);


--
-- Name: idx_documents_user_entity; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_documents_user_entity ON public.documents USING btree (user_id, entity_type, entity_id);


--
-- Name: idx_expense_categories_user; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_expense_categories_user ON public.expense_categories USING btree (user_id);


--
-- Name: idx_expenses_category; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_expenses_category ON public.expenses USING btree (category_id) WHERE (category_id IS NOT NULL);


--
-- Name: idx_expenses_supplier; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_expenses_supplier ON public.expenses USING btree (supplier_id) WHERE (supplier_id IS NOT NULL);


--
-- Name: idx_expenses_supplier_invoice; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_expenses_supplier_invoice ON public.expenses USING btree (supplier_invoice_id) WHERE (supplier_invoice_id IS NOT NULL);


--
-- Name: idx_expenses_user; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_expenses_user ON public.expenses USING btree (user_id, date_expense DESC);


--
-- Name: idx_invoice_line_items_invoice_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_invoice_line_items_invoice_id ON public.invoice_line_items USING btree (invoice_id);


--
-- Name: idx_invoices_balance_lookup; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_invoices_balance_lookup ON public.invoices USING btree (client_id, status, total_ttc) WHERE (client_id IS NOT NULL);


--
-- Name: idx_invoices_client_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_invoices_client_id ON public.invoices USING btree (client_id);


--
-- Name: idx_invoices_deleted_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_invoices_deleted_at ON public.invoices USING btree (deleted_at) WHERE (deleted_at IS NOT NULL);


--
-- Name: idx_invoices_mission_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_invoices_mission_id ON public.invoices USING btree (mission_id);


--
-- Name: idx_invoices_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_invoices_status ON public.invoices USING btree (status);


--
-- Name: idx_invoices_status_cancelled; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_invoices_status_cancelled ON public.invoices USING btree (status) WHERE (status = 'annulee'::text);


--
-- Name: idx_invoices_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_invoices_user_id ON public.invoices USING btree (user_id);


--
-- Name: idx_job_profile_variables_position; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_job_profile_variables_position ON public.job_profile_variables USING btree (profile_id, "position");


--
-- Name: idx_job_profile_variables_profile; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_job_profile_variables_profile ON public.job_profile_variables USING btree (profile_id);


--
-- Name: idx_job_profiles_active; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_job_profiles_active ON public.job_profiles USING btree (is_active) WHERE (is_active = true);


--
-- Name: idx_job_profiles_category; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_job_profiles_category ON public.job_profiles USING btree (category);


--
-- Name: idx_job_profiles_position; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_job_profiles_position ON public.job_profiles USING btree ("position");


--
-- Name: idx_mission_badges_mission_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_mission_badges_mission_id ON public.mission_badges USING btree (mission_id);


--
-- Name: idx_mission_contacts_contact_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_mission_contacts_contact_id ON public.mission_contacts USING btree (contact_id);


--
-- Name: idx_mission_contacts_mission_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_mission_contacts_mission_id ON public.mission_contacts USING btree (mission_id);


--
-- Name: idx_mission_invoices_invoice_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_mission_invoices_invoice_id ON public.mission_invoices USING btree (invoice_id);


--
-- Name: idx_mission_invoices_mission_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_mission_invoices_mission_id ON public.mission_invoices USING btree (mission_id);


--
-- Name: idx_mission_media_invoice_order; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_mission_media_invoice_order ON public.review_mission_media USING btree (invoice_id, sort_order);


--
-- Name: idx_mission_suppliers_mission; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_mission_suppliers_mission ON public.mission_suppliers USING btree (mission_id);


--
-- Name: idx_mission_suppliers_supplier; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_mission_suppliers_supplier ON public.mission_suppliers USING btree (supplier_id);


--
-- Name: idx_mission_suppliers_user; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_mission_suppliers_user ON public.mission_suppliers USING btree (user_id);


--
-- Name: idx_mission_tags_mission_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_mission_tags_mission_id ON public.mission_tags USING btree (mission_id);


--
-- Name: idx_missions_client_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_missions_client_id ON public.missions USING btree (client_id);


--
-- Name: idx_missions_deal_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_missions_deal_id ON public.missions USING btree (deal_id);


--
-- Name: idx_missions_deleted_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_missions_deleted_at ON public.missions USING btree (deleted_at) WHERE (deleted_at IS NOT NULL);


--
-- Name: idx_missions_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_missions_status ON public.missions USING btree (status);


--
-- Name: idx_missions_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_missions_user_id ON public.missions USING btree (user_id);


--
-- Name: idx_note_links_entity; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_note_links_entity ON public.note_links USING btree (entity_type, entity_id);


--
-- Name: idx_note_links_note; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_note_links_note ON public.note_links USING btree (note_id);


--
-- Name: idx_notes_deleted; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_notes_deleted ON public.notes USING btree (deleted_at) WHERE (deleted_at IS NULL);


--
-- Name: idx_notes_pinned; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_notes_pinned ON public.notes USING btree (pinned) WHERE (pinned = true);


--
-- Name: idx_notes_updated; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_notes_updated ON public.notes USING btree (updated_at DESC);


--
-- Name: idx_notes_user; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_notes_user ON public.notes USING btree (user_id);


--
-- Name: idx_number_sequences_lookup; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_number_sequences_lookup ON public.number_sequences USING btree (user_id, doc_type, period_key);


--
-- Name: idx_outbound_messages_created; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_outbound_messages_created ON public.outbound_messages USING btree (created_at DESC);


--
-- Name: idx_outbound_messages_document; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_outbound_messages_document ON public.outbound_messages USING btree (doc_type, document_id);


--
-- Name: idx_outbound_messages_entity; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_outbound_messages_entity ON public.outbound_messages USING btree (entity_type, entity_id);


--
-- Name: idx_outbound_messages_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_outbound_messages_status ON public.outbound_messages USING btree (status);


--
-- Name: idx_outbound_messages_user; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_outbound_messages_user ON public.outbound_messages USING btree (user_id);


--
-- Name: idx_payments_client_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_payments_client_id ON public.payments USING btree (client_id);


--
-- Name: idx_payments_date; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_payments_date ON public.payments USING btree (payment_date DESC);


--
-- Name: idx_payments_deal_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_payments_deal_id ON public.payments USING btree (deal_id);


--
-- Name: idx_payments_invoice_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_payments_invoice_id ON public.payments USING btree (invoice_id);


--
-- Name: idx_payments_mission_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_payments_mission_id ON public.payments USING btree (mission_id);


--
-- Name: idx_payments_payment_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_payments_payment_status ON public.payments USING btree (payment_status);


--
-- Name: idx_payments_subscription_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_payments_subscription_id ON public.payments USING btree (subscription_id);


--
-- Name: idx_payments_supplier_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_payments_supplier_id ON public.payments USING btree (supplier_id);


--
-- Name: idx_payments_supplier_invoice_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_payments_supplier_invoice_id ON public.payments USING btree (supplier_invoice_id);


--
-- Name: idx_payments_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_payments_user_id ON public.payments USING btree (user_id);


--
-- Name: idx_proposal_blocks_section; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_proposal_blocks_section ON public.proposal_blocks USING btree (section_id);


--
-- Name: idx_proposal_blocks_sort; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_proposal_blocks_sort ON public.proposal_blocks USING btree (section_id, sort_order);


--
-- Name: idx_proposal_comments_proposal; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_proposal_comments_proposal ON public.proposal_comments USING btree (proposal_id);


--
-- Name: idx_proposal_comments_proposal_section; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_proposal_comments_proposal_section ON public.proposal_comments USING btree (proposal_id, section_id);


--
-- Name: idx_proposal_page_sections_page; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_proposal_page_sections_page ON public.proposal_page_sections USING btree (page_id);


--
-- Name: idx_proposal_page_sections_sort; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_proposal_page_sections_sort ON public.proposal_page_sections USING btree (page_id, sort_order);


--
-- Name: idx_proposal_pages_proposal; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_proposal_pages_proposal ON public.proposal_pages USING btree (proposal_id);


--
-- Name: idx_proposal_pages_sort; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_proposal_pages_sort ON public.proposal_pages USING btree (proposal_id, sort_order);


--
-- Name: idx_proposal_recipients_contact; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_proposal_recipients_contact ON public.proposal_recipients USING btree (contact_id);


--
-- Name: idx_proposal_recipients_proposal; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_proposal_recipients_proposal ON public.proposal_recipients USING btree (proposal_id);


--
-- Name: idx_proposal_sections_proposal_position; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_proposal_sections_proposal_position ON public.proposal_sections USING btree (proposal_id, "position");


--
-- Name: idx_proposal_template_sections_template_position; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_proposal_template_sections_template_position ON public.proposal_template_sections USING btree (template_id, "position");


--
-- Name: idx_proposal_templates_is_system; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_proposal_templates_is_system ON public.proposal_templates USING btree (is_system) WHERE (is_system = true);


--
-- Name: idx_proposal_templates_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_proposal_templates_user_id ON public.proposal_templates USING btree (owner_user_id);


--
-- Name: idx_proposal_variables_proposal; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_proposal_variables_proposal ON public.proposal_variables USING btree (proposal_id);


--
-- Name: idx_proposals_deal; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_proposals_deal ON public.proposals USING btree (deal_id);


--
-- Name: idx_proposals_deal_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_proposals_deal_id ON public.proposals USING btree (deal_id);


--
-- Name: idx_proposals_deleted_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_proposals_deleted_at ON public.proposals USING btree (deleted_at) WHERE (deleted_at IS NOT NULL);


--
-- Name: idx_proposals_public_token; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_proposals_public_token ON public.proposals USING btree (public_token);


--
-- Name: idx_proposals_user_client; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_proposals_user_client ON public.proposals USING btree (owner_user_id, client_id);


--
-- Name: idx_proposals_user_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_proposals_user_status ON public.proposals USING btree (owner_user_id, status);


--
-- Name: idx_public_links_resource; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_public_links_resource ON public.public_links USING btree (resource_type, resource_id);


--
-- Name: idx_public_links_resource_active; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX idx_public_links_resource_active ON public.public_links USING btree (resource_type, resource_id) WHERE (NOT is_revoked);


--
-- Name: idx_public_links_token_active; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX idx_public_links_token_active ON public.public_links USING btree (token) WHERE (NOT is_revoked);


--
-- Name: idx_public_links_user; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_public_links_user ON public.public_links USING btree (user_id);


--
-- Name: idx_purchase_order_line_items_po; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_purchase_order_line_items_po ON public.purchase_order_line_items USING btree (purchase_order_id);


--
-- Name: idx_purchase_orders_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_purchase_orders_status ON public.purchase_orders USING btree (user_id, status) WHERE (deleted_at IS NULL);


--
-- Name: idx_purchase_orders_supplier; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_purchase_orders_supplier ON public.purchase_orders USING btree (supplier_id);


--
-- Name: idx_purchase_orders_user; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_purchase_orders_user ON public.purchase_orders USING btree (user_id, created_at DESC);


--
-- Name: idx_quote_line_items_quote_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_quote_line_items_quote_id ON public.quote_line_items USING btree (quote_id);


--
-- Name: idx_quotes_client_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_quotes_client_id ON public.quotes USING btree (client_id);


--
-- Name: idx_quotes_deal_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_quotes_deal_id ON public.quotes USING btree (deal_id);


--
-- Name: idx_quotes_deleted_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_quotes_deleted_at ON public.quotes USING btree (deleted_at) WHERE (deleted_at IS NOT NULL);


--
-- Name: idx_quotes_mission_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_quotes_mission_id ON public.quotes USING btree (mission_id);


--
-- Name: idx_quotes_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_quotes_status ON public.quotes USING btree (status);


--
-- Name: idx_quotes_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_quotes_user_id ON public.quotes USING btree (user_id);


--
-- Name: idx_review_collections_user; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_review_collections_user ON public.review_collections USING btree (user_id);


--
-- Name: idx_review_mission_media_mission_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_review_mission_media_mission_id ON public.review_mission_media USING btree (mission_id);


--
-- Name: idx_review_recipients_request; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_review_recipients_request ON public.review_request_recipients USING btree (review_request_id);


--
-- Name: idx_review_requests_invoice; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_review_requests_invoice ON public.review_requests USING btree (invoice_id);


--
-- Name: idx_review_requests_mission_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_review_requests_mission_id ON public.review_requests USING btree (mission_id);


--
-- Name: idx_review_requests_user_client; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_review_requests_user_client ON public.review_requests USING btree (user_id, client_id);


--
-- Name: idx_review_requests_user_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_review_requests_user_status ON public.review_requests USING btree (user_id, status);


--
-- Name: idx_review_templates_default; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_review_templates_default ON public.review_templates USING btree (user_id, is_default) WHERE (is_default = true);


--
-- Name: idx_review_templates_user; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_review_templates_user ON public.review_templates USING btree (user_id);


--
-- Name: idx_reviews_client; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_reviews_client ON public.reviews USING btree (client_id);


--
-- Name: idx_reviews_invoice; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_reviews_invoice ON public.reviews USING btree (invoice_id);


--
-- Name: idx_reviews_mission_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_reviews_mission_id ON public.reviews USING btree (mission_id);


--
-- Name: idx_reviews_published; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_reviews_published ON public.reviews USING btree (user_id, is_published);


--
-- Name: idx_reviews_request; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_reviews_request ON public.reviews USING btree (review_request_id);


--
-- Name: idx_reviews_user; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_reviews_user ON public.reviews USING btree (user_id);


--
-- Name: idx_structure_template_pages_sort; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_structure_template_pages_sort ON public.structure_template_pages USING btree (template_id, sort_order);


--
-- Name: idx_structure_template_pages_template; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_structure_template_pages_template ON public.structure_template_pages USING btree (template_id);


--
-- Name: idx_structure_templates_category; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_structure_templates_category ON public.structure_templates USING btree (category);


--
-- Name: idx_structure_templates_owner; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_structure_templates_owner ON public.structure_templates USING btree (owner_user_id);


--
-- Name: idx_structure_templates_system; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_structure_templates_system ON public.structure_templates USING btree (is_system);


--
-- Name: idx_subscriptions_next_due_date; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_subscriptions_next_due_date ON public.subscriptions USING btree (next_due_date);


--
-- Name: idx_subscriptions_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_subscriptions_status ON public.subscriptions USING btree (status);


--
-- Name: idx_subscriptions_supplier_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_subscriptions_supplier_id ON public.subscriptions USING btree (supplier_id);


--
-- Name: idx_subscriptions_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_subscriptions_user_id ON public.subscriptions USING btree (user_id);


--
-- Name: idx_supplier_consultations_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_supplier_consultations_status ON public.supplier_consultations USING btree (user_id, status) WHERE (deleted_at IS NULL);


--
-- Name: idx_supplier_consultations_user; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_supplier_consultations_user ON public.supplier_consultations USING btree (user_id, created_at DESC);


--
-- Name: idx_supplier_delivery_notes_supplier; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_supplier_delivery_notes_supplier ON public.supplier_delivery_notes USING btree (supplier_id);


--
-- Name: idx_supplier_delivery_notes_user; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_supplier_delivery_notes_user ON public.supplier_delivery_notes USING btree (user_id, created_at DESC);


--
-- Name: idx_supplier_invoices_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_supplier_invoices_status ON public.supplier_invoices USING btree (user_id, status) WHERE (deleted_at IS NULL);


--
-- Name: idx_supplier_invoices_supplier; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_supplier_invoices_supplier ON public.supplier_invoices USING btree (supplier_id);


--
-- Name: idx_supplier_invoices_user; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_supplier_invoices_user ON public.supplier_invoices USING btree (user_id, created_at DESC);


--
-- Name: idx_supplier_quotes_consultation; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_supplier_quotes_consultation ON public.supplier_quotes USING btree (consultation_id) WHERE (consultation_id IS NOT NULL);


--
-- Name: idx_supplier_quotes_supplier; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_supplier_quotes_supplier ON public.supplier_quotes USING btree (supplier_id);


--
-- Name: idx_supplier_quotes_user; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_supplier_quotes_user ON public.supplier_quotes USING btree (user_id, created_at DESC);


--
-- Name: idx_task_badges_task_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_task_badges_task_id ON public.task_badges USING btree (task_id);


--
-- Name: idx_task_template_items_category; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_task_template_items_category ON public.task_template_items USING btree (category);


--
-- Name: idx_task_template_items_sort; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_task_template_items_sort ON public.task_template_items USING btree (template_id, sort_order);


--
-- Name: idx_task_template_items_template_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_task_template_items_template_id ON public.task_template_items USING btree (template_id);


--
-- Name: idx_task_templates_active; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_task_templates_active ON public.task_templates USING btree (is_active);


--
-- Name: idx_task_templates_target_entity; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_task_templates_target_entity ON public.task_templates USING btree (target_entity_type);


--
-- Name: idx_task_templates_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_task_templates_user_id ON public.task_templates USING btree (user_id);


--
-- Name: idx_tasks_category; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_tasks_category ON public.tasks USING btree (category);


--
-- Name: idx_tasks_due_date; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_tasks_due_date ON public.tasks USING btree (due_date);


--
-- Name: idx_tasks_entity; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_tasks_entity ON public.tasks USING btree (entity_type, entity_id);


--
-- Name: idx_tasks_entity_category; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_tasks_entity_category ON public.tasks USING btree (entity_type, entity_id, category);


--
-- Name: idx_tasks_is_system; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_tasks_is_system ON public.tasks USING btree (is_system);


--
-- Name: idx_tasks_owner_entity; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_tasks_owner_entity ON public.tasks USING btree (owner_entity_id);


--
-- Name: idx_tasks_owner_scope; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_tasks_owner_scope ON public.tasks USING btree (owner_scope);


--
-- Name: idx_tasks_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_tasks_status ON public.tasks USING btree (status);


--
-- Name: idx_tasks_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_tasks_user_id ON public.tasks USING btree (user_id);


--
-- Name: idx_template_blocks_sort; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_template_blocks_sort ON public.template_blocks USING btree (template_id, zone, sort_order);


--
-- Name: idx_template_blocks_template; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_template_blocks_template ON public.template_blocks USING btree (template_id);


--
-- Name: idx_template_blocks_zone; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_template_blocks_zone ON public.template_blocks USING btree (template_id, zone);


--
-- Name: idx_templates_default_unique; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX idx_templates_default_unique ON public.templates USING btree (user_id, doc_type) WHERE (is_default = true);


--
-- Name: idx_templates_doc_type; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_templates_doc_type ON public.templates USING btree (user_id, doc_type);


--
-- Name: idx_templates_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_templates_user_id ON public.templates USING btree (user_id);


--
-- Name: idx_tracking_events_created; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_tracking_events_created ON public.tracking_events USING btree (created_at DESC);


--
-- Name: idx_tracking_events_first_view; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_tracking_events_first_view ON public.tracking_events USING btree (resource_type, resource_id, event_type);


--
-- Name: idx_tracking_events_link; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_tracking_events_link ON public.tracking_events USING btree (public_link_id);


--
-- Name: idx_tracking_events_resource; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_tracking_events_resource ON public.tracking_events USING btree (resource_type, resource_id);


--
-- Name: idx_tracking_events_type; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_tracking_events_type ON public.tracking_events USING btree (event_type);


--
-- Name: idx_tracking_events_user; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_tracking_events_user ON public.tracking_events USING btree (user_id);


--
-- Name: idx_unique_request_per_invoice; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX idx_unique_request_per_invoice ON public.review_requests USING btree (user_id, invoice_id) WHERE (invoice_id IS NOT NULL);


--
-- Name: idx_user_activities_default; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX idx_user_activities_default ON public.user_activities USING btree (user_id) WHERE (is_default = true);


--
-- Name: idx_user_activities_profile; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_user_activities_profile ON public.user_activities USING btree (job_profile_id);


--
-- Name: idx_user_activities_user; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_user_activities_user ON public.user_activities USING btree (user_id);


--
-- Name: idx_user_activity_variables_activity; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_user_activity_variables_activity ON public.user_activity_variables USING btree (activity_id);


--
-- Name: idx_user_activity_variables_sort; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_user_activity_variables_sort ON public.user_activity_variables USING btree (activity_id, sort_order);


--
-- Name: idx_user_activity_variables_user; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_user_activity_variables_user ON public.user_activity_variables USING btree (user_id);


--
-- Name: idx_user_navigation_order; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_user_navigation_order ON public.user_navigation_preferences USING btree (user_id, display_order);


--
-- Name: idx_user_navigation_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_user_navigation_user_id ON public.user_navigation_preferences USING btree (user_id);


--
-- Name: idx_user_profiles_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_user_profiles_user_id ON public.user_profiles USING btree (user_id);


--
-- Name: idx_user_tag_library_tag; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_user_tag_library_tag ON public.user_tag_library USING btree (tag);


--
-- Name: idx_user_tag_library_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_user_tag_library_user_id ON public.user_tag_library USING btree (user_id);


--
-- Name: idx_verifolio_activities_order; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_verifolio_activities_order ON public.verifolio_activities USING btree (profile_id, sort_order);


--
-- Name: idx_verifolio_activities_profile; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_verifolio_activities_profile ON public.verifolio_activities USING btree (profile_id);


--
-- Name: idx_verifolio_activity_medias_activity_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_verifolio_activity_medias_activity_id ON public.verifolio_activity_medias USING btree (activity_id);


--
-- Name: idx_verifolio_ctas_profile_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_verifolio_ctas_profile_id ON public.verifolio_ctas USING btree (profile_id);


--
-- Name: idx_verifolio_profiles_published; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_verifolio_profiles_published ON public.verifolio_profiles USING btree (is_published) WHERE (is_published = true);


--
-- Name: idx_verifolio_profiles_slug; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_verifolio_profiles_slug ON public.verifolio_profiles USING btree (slug);


--
-- Name: idx_verifolio_review_selections_activity; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_verifolio_review_selections_activity ON public.verifolio_review_selections USING btree (activity_id);


--
-- Name: idx_verifolio_review_selections_profile; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_verifolio_review_selections_profile ON public.verifolio_review_selections USING btree (profile_id, sort_order);


--
-- Name: invoice_payment_summary _RETURN; Type: RULE; Schema: public; Owner: -
--

CREATE OR REPLACE VIEW public.invoice_payment_summary WITH (security_invoker='true') AS
 SELECT i.id,
    i.user_id,
    i.numero,
    i.client_id,
    i.total_ttc,
    i.status,
    i.date_emission,
    i.date_echeance,
    COALESCE(sum(p.amount) FILTER (WHERE (p.payment_type <> 'refund'::text)), (0)::numeric) AS total_paid,
    COALESCE(sum(p.amount) FILTER (WHERE (p.payment_type = 'refund'::text)), (0)::numeric) AS total_refunded,
    (i.total_ttc - COALESCE(sum(p.amount), (0)::numeric)) AS remaining,
        CASE
            WHEN (COALESCE(sum(p.amount), (0)::numeric) <= (0)::numeric) THEN 'non_paye'::text
            WHEN (COALESCE(sum(p.amount), (0)::numeric) >= i.total_ttc) THEN 'paye'::text
            ELSE 'partiel'::text
        END AS payment_status,
    count(p.id) AS payment_count
   FROM (public.invoices i
     LEFT JOIN public.payments p ON ((p.invoice_id = i.id)))
  GROUP BY i.id;


--
-- Name: pending_client_invoices _RETURN; Type: RULE; Schema: public; Owner: -
--

CREATE OR REPLACE VIEW public.pending_client_invoices WITH (security_invoker='true') AS
 SELECT i.id,
    i.user_id,
    i.numero,
    i.client_id,
    c.nom AS client_name,
    i.date_emission,
    i.date_echeance,
    i.total_ttc,
    COALESCE(sum(p.amount) FILTER (WHERE (p.payment_type = 'payment'::text)), (0)::numeric) AS total_paid,
    (i.total_ttc - COALESCE(sum(p.amount) FILTER (WHERE (p.payment_type = 'payment'::text)), (0)::numeric)) AS remaining,
    i.status
   FROM ((public.invoices i
     LEFT JOIN public.clients c ON ((c.id = i.client_id)))
     LEFT JOIN public.payments p ON ((p.invoice_id = i.id)))
  WHERE ((i.status <> ALL (ARRAY['annulee'::text, 'payee'::text])) AND (i.deleted_at IS NULL))
  GROUP BY i.id, c.nom
 HAVING ((i.total_ttc - COALESCE(sum(p.amount) FILTER (WHERE (p.payment_type = 'payment'::text)), (0)::numeric)) > (0)::numeric);


--
-- Name: pending_supplier_invoices _RETURN; Type: RULE; Schema: public; Owner: -
--

CREATE OR REPLACE VIEW public.pending_supplier_invoices WITH (security_invoker='true') AS
 SELECT si.id,
    si.user_id,
    si.numero,
    si.supplier_id,
    c.nom AS supplier_name,
    si.date_facture,
    si.date_echeance,
    si.total_ttc,
    COALESCE(sum(p.amount) FILTER (WHERE (p.payment_type = 'supplier_payment'::text)), (0)::numeric) AS total_paid,
    (si.total_ttc - COALESCE(sum(p.amount) FILTER (WHERE (p.payment_type = 'supplier_payment'::text)), (0)::numeric)) AS remaining,
    si.status
   FROM ((public.supplier_invoices si
     LEFT JOIN public.clients c ON ((c.id = si.supplier_id)))
     LEFT JOIN public.payments p ON ((p.supplier_invoice_id = si.id)))
  WHERE ((si.status <> ALL (ARRAY['paid'::text, 'cancelled'::text])) AND (si.deleted_at IS NULL))
  GROUP BY si.id, c.nom
 HAVING ((si.total_ttc - COALESCE(sum(p.amount) FILTER (WHERE (p.payment_type = 'supplier_payment'::text)), (0)::numeric)) > (0)::numeric);


--
-- Name: supplier_invoice_payment_summary _RETURN; Type: RULE; Schema: public; Owner: -
--

CREATE OR REPLACE VIEW public.supplier_invoice_payment_summary WITH (security_invoker='true') AS
 SELECT si.id,
    si.user_id,
    si.numero,
    si.supplier_id,
    c.nom AS supplier_name,
    si.total_ttc,
    si.status,
    si.date_facture,
    si.date_echeance,
    COALESCE(sum(p.amount) FILTER (WHERE (p.payment_type = ANY (ARRAY['supplier_payment'::text, 'supplier_advance'::text]))), (0)::numeric) AS total_paid,
    COALESCE(sum(p.amount) FILTER (WHERE (p.payment_type = 'supplier_refund'::text)), (0)::numeric) AS total_refunded,
    ((COALESCE(si.total_ttc, (0)::numeric) - COALESCE(sum(p.amount) FILTER (WHERE (p.payment_type = ANY (ARRAY['supplier_payment'::text, 'supplier_advance'::text]))), (0)::numeric)) + COALESCE(sum(p.amount) FILTER (WHERE (p.payment_type = 'supplier_refund'::text)), (0)::numeric)) AS remaining,
        CASE
            WHEN (COALESCE(sum(p.amount) FILTER (WHERE (p.payment_type = ANY (ARRAY['supplier_payment'::text, 'supplier_advance'::text]))), (0)::numeric) <= (0)::numeric) THEN 'non_paye'::text
            WHEN (COALESCE(sum(p.amount) FILTER (WHERE (p.payment_type = ANY (ARRAY['supplier_payment'::text, 'supplier_advance'::text]))), (0)::numeric) >= COALESCE(si.total_ttc, (0)::numeric)) THEN 'paye'::text
            ELSE 'partiel'::text
        END AS payment_status,
    count(p.id) AS payment_count
   FROM ((public.supplier_invoices si
     LEFT JOIN public.clients c ON ((c.id = si.supplier_id)))
     LEFT JOIN public.payments p ON ((p.supplier_invoice_id = si.id)))
  WHERE (si.deleted_at IS NULL)
  GROUP BY si.id, c.nom;


--
-- Name: task_templates_with_counts _RETURN; Type: RULE; Schema: public; Owner: -
--

CREATE OR REPLACE VIEW public.task_templates_with_counts WITH (security_invoker='true') AS
 SELECT t.id,
    t.user_id,
    t.name,
    t.description,
    t.target_entity_type,
    t.is_active,
    t.created_at,
    t.updated_at,
    count(i.id) AS item_count,
    COALESCE(max(i.day_offset), 0) AS max_day_offset
   FROM (public.task_templates t
     LEFT JOIN public.task_template_items i ON ((i.template_id = t.id)))
  GROUP BY t.id;


--
-- Name: verifolio_missions _RETURN; Type: RULE; Schema: public; Owner: -
--

CREATE OR REPLACE VIEW public.verifolio_missions WITH (security_invoker='true') AS
 SELECT m.id,
    m.user_id,
    m.deal_id,
    m.client_id,
    m.title,
    m.description,
    m.status,
    m.started_at,
    m.delivered_at,
    m.to_invoice_at,
    m.invoiced_at,
    m.paid_at,
    m.closed_at,
    m.cancelled_at,
    m.visible_on_verifolio,
    m.estimated_amount,
    m.final_amount,
    m.created_at,
    m.updated_at,
    m.mission_context,
    c.nom AS client_nom,
    count(r.id) AS published_reviews_count
   FROM ((public.missions m
     JOIN public.clients c ON ((c.id = m.client_id)))
     LEFT JOIN public.reviews r ON (((r.mission_id = m.id) AND (r.is_published = true))))
  WHERE ((m.visible_on_verifolio = true) AND (m.mission_context IS NOT NULL) AND (length(TRIM(BOTH FROM m.mission_context)) >= 50))
  GROUP BY m.id, c.nom
 HAVING (count(r.id) > 0)
  ORDER BY m.created_at DESC;


--
-- Name: user_activities auto_default_first_activity; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER auto_default_first_activity BEFORE INSERT ON public.user_activities FOR EACH ROW EXECUTE FUNCTION public.auto_set_default_activity();


--
-- Name: client_contacts client_contacts_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER client_contacts_updated_at BEFORE UPDATE ON public.client_contacts FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


--
-- Name: companies companies_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER companies_updated_at BEFORE UPDATE ON public.companies FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


--
-- Name: contacts contacts_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER contacts_updated_at BEFORE UPDATE ON public.contacts FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


--
-- Name: user_activities copy_variables_on_activity_create; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER copy_variables_on_activity_create AFTER INSERT ON public.user_activities FOR EACH ROW EXECUTE FUNCTION public.copy_seed_variables_to_activity();


--
-- Name: proposals create_default_page_on_proposal_create; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER create_default_page_on_proposal_create AFTER INSERT ON public.proposals FOR EACH ROW EXECUTE FUNCTION public.create_default_proposal_page();


--
-- Name: custom_field_values custom_field_values_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER custom_field_values_updated_at BEFORE UPDATE ON public.custom_field_values FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


--
-- Name: custom_fields custom_fields_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER custom_fields_updated_at BEFORE UPDATE ON public.custom_fields FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


--
-- Name: deal_tags deal_tags_update_library; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER deal_tags_update_library AFTER INSERT ON public.deal_tags FOR EACH ROW EXECUTE FUNCTION public.update_user_tag_library();


--
-- Name: deals deals_status_dates; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER deals_status_dates BEFORE UPDATE ON public.deals FOR EACH ROW EXECUTE FUNCTION public.update_deal_status_dates();


--
-- Name: delivery_notes delivery_notes_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER delivery_notes_updated_at BEFORE UPDATE ON public.delivery_notes FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();


--
-- Name: user_activity_variables enforce_max_activity_variables; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER enforce_max_activity_variables BEFORE INSERT ON public.user_activity_variables FOR EACH ROW EXECUTE FUNCTION public.check_max_activity_variables();


--
-- Name: user_activities enforce_max_user_activities; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER enforce_max_user_activities BEFORE INSERT ON public.user_activities FOR EACH ROW EXECUTE FUNCTION public.check_max_user_activities();


--
-- Name: job_profile_variables enforce_max_variables; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER enforce_max_variables BEFORE INSERT ON public.job_profile_variables FOR EACH ROW EXECUTE FUNCTION public.check_max_variables_per_profile();


--
-- Name: missions mission_delivered_task_trigger; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER mission_delivered_task_trigger AFTER INSERT OR UPDATE ON public.missions FOR EACH ROW EXECUTE FUNCTION public.trigger_task_mission_delivered();


--
-- Name: mission_invoices mission_invoice_status_trigger; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER mission_invoice_status_trigger AFTER INSERT OR DELETE OR UPDATE ON public.mission_invoices FOR EACH ROW EXECUTE FUNCTION public.update_mission_invoice_status();


--
-- Name: missions mission_invoiced_auto_complete_trigger; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER mission_invoiced_auto_complete_trigger AFTER UPDATE ON public.missions FOR EACH ROW EXECUTE FUNCTION public.auto_complete_task_mission_invoiced();


--
-- Name: mission_invoices mission_invoiced_task_trigger; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER mission_invoiced_task_trigger AFTER INSERT ON public.mission_invoices FOR EACH ROW EXECUTE FUNCTION public.trigger_task_mission_invoiced();


--
-- Name: missions mission_status_dates_trigger; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER mission_status_dates_trigger BEFORE UPDATE ON public.missions FOR EACH ROW WHEN ((old.status IS DISTINCT FROM new.status)) EXECUTE FUNCTION public.update_mission_status_dates();


--
-- Name: mission_tags mission_tags_update_library; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER mission_tags_update_library AFTER INSERT ON public.mission_tags FOR EACH ROW EXECUTE FUNCTION public.update_user_tag_library();


--
-- Name: missions missions_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER missions_updated_at BEFORE UPDATE ON public.missions FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();


--
-- Name: payments payment_check_mission_status_trigger; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER payment_check_mission_status_trigger AFTER INSERT OR DELETE OR UPDATE ON public.payments FOR EACH ROW EXECUTE FUNCTION public.check_mission_payment_status();


--
-- Name: payments payment_set_client_trigger; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER payment_set_client_trigger BEFORE INSERT ON public.payments FOR EACH ROW EXECUTE FUNCTION public.set_payment_client_from_invoice();


--
-- Name: payments payment_set_supplier_trigger; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER payment_set_supplier_trigger BEFORE INSERT ON public.payments FOR EACH ROW EXECUTE FUNCTION public.set_payment_supplier_from_invoice();


--
-- Name: payments payment_update_supplier_invoice_status_trigger; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER payment_update_supplier_invoice_status_trigger AFTER INSERT OR DELETE OR UPDATE ON public.payments FOR EACH ROW EXECUTE FUNCTION public.update_supplier_invoice_payment_status();


--
-- Name: deal_badges prevent_manual_automatic_badge_deal; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER prevent_manual_automatic_badge_deal BEFORE INSERT ON public.deal_badges FOR EACH ROW EXECUTE FUNCTION public.prevent_manual_automatic_badge();


--
-- Name: mission_badges prevent_manual_automatic_badge_mission; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER prevent_manual_automatic_badge_mission BEFORE INSERT ON public.mission_badges FOR EACH ROW EXECUTE FUNCTION public.prevent_manual_automatic_badge();


--
-- Name: proposals proposal_auto_link_deal; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER proposal_auto_link_deal AFTER INSERT ON public.proposals FOR EACH ROW EXECUTE FUNCTION public.auto_link_proposal_to_deal();


--
-- Name: quotes quote_auto_link_deal; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER quote_auto_link_deal AFTER INSERT ON public.quotes FOR EACH ROW EXECUTE FUNCTION public.auto_link_quote_to_deal();


--
-- Name: user_activities reassign_default_after_delete; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER reassign_default_after_delete AFTER DELETE ON public.user_activities FOR EACH ROW EXECUTE FUNCTION public.reassign_default_on_delete();


--
-- Name: reviews review_auto_fill_mission; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER review_auto_fill_mission BEFORE INSERT ON public.reviews FOR EACH ROW EXECUTE FUNCTION public.auto_fill_mission_id_review();


--
-- Name: review_requests review_request_auto_fill_mission; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER review_request_auto_fill_mission BEFORE INSERT ON public.review_requests FOR EACH ROW EXECUTE FUNCTION public.auto_fill_mission_id_review_request();


--
-- Name: review_templates review_templates_single_default; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER review_templates_single_default AFTER INSERT OR UPDATE OF is_default ON public.review_templates FOR EACH ROW WHEN ((new.is_default = true)) EXECUTE FUNCTION public.ensure_single_default_review_template();


--
-- Name: review_templates review_templates_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER review_templates_updated_at BEFORE UPDATE ON public.review_templates FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


--
-- Name: calendar_event_links set_calendar_links_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER set_calendar_links_updated_at BEFORE UPDATE ON public.calendar_event_links FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


--
-- Name: google_calendar_tokens set_calendar_tokens_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER set_calendar_tokens_updated_at BEFORE UPDATE ON public.google_calendar_tokens FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


--
-- Name: notes set_notes_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER set_notes_updated_at BEFORE UPDATE ON public.notes FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


--
-- Name: proposal_blocks set_proposal_blocks_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER set_proposal_blocks_updated_at BEFORE UPDATE ON public.proposal_blocks FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


--
-- Name: proposal_page_sections set_proposal_page_sections_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER set_proposal_page_sections_updated_at BEFORE UPDATE ON public.proposal_page_sections FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


--
-- Name: proposal_pages set_proposal_pages_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER set_proposal_pages_updated_at BEFORE UPDATE ON public.proposal_pages FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


--
-- Name: proposal_sections set_proposal_sections_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER set_proposal_sections_updated_at BEFORE UPDATE ON public.proposal_sections FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


--
-- Name: proposal_template_sections set_proposal_template_sections_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER set_proposal_template_sections_updated_at BEFORE UPDATE ON public.proposal_template_sections FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


--
-- Name: proposal_templates set_proposal_templates_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER set_proposal_templates_updated_at BEFORE UPDATE ON public.proposal_templates FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


--
-- Name: proposals set_proposals_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER set_proposals_updated_at BEFORE UPDATE ON public.proposals FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


--
-- Name: subscriptions subscription_auto_complete_trigger; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER subscription_auto_complete_trigger AFTER UPDATE ON public.subscriptions FOR EACH ROW EXECUTE FUNCTION public.auto_complete_subscription_payments();


--
-- Name: invoices sync_deal_late_badge_on_invoice; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER sync_deal_late_badge_on_invoice AFTER INSERT OR DELETE OR UPDATE ON public.invoices FOR EACH ROW EXECUTE FUNCTION public.trigger_sync_deal_late_badge_from_invoice();


--
-- Name: missions sync_deal_late_badge_on_mission; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER sync_deal_late_badge_on_mission AFTER INSERT OR DELETE OR UPDATE ON public.missions FOR EACH ROW EXECUTE FUNCTION public.trigger_sync_deal_late_badge_from_mission();


--
-- Name: tasks sync_deal_late_badge_on_task; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER sync_deal_late_badge_on_task AFTER INSERT OR DELETE OR UPDATE ON public.tasks FOR EACH ROW EXECUTE FUNCTION public.trigger_sync_deal_late_badge_from_task();


--
-- Name: tasks sync_task_overdue_badge_trigger; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER sync_task_overdue_badge_trigger AFTER INSERT OR UPDATE ON public.tasks FOR EACH ROW EXECUTE FUNCTION public.trigger_sync_task_overdue_badge();


--
-- Name: tasks task_completed_at_trigger; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER task_completed_at_trigger BEFORE UPDATE ON public.tasks FOR EACH ROW WHEN ((old.status IS DISTINCT FROM new.status)) EXECUTE FUNCTION public.update_task_completed_at();


--
-- Name: tasks task_validate_owner_trigger; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER task_validate_owner_trigger BEFORE INSERT OR UPDATE ON public.tasks FOR EACH ROW EXECUTE FUNCTION public.validate_task_owner();


--
-- Name: tasks tasks_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER tasks_updated_at BEFORE UPDATE ON public.tasks FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();


--
-- Name: template_blocks template_blocks_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER template_blocks_updated_at BEFORE UPDATE ON public.template_blocks FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


--
-- Name: templates templates_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER templates_updated_at BEFORE UPDATE ON public.templates FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


--
-- Name: ai_suggestions trigger_ai_suggestions_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trigger_ai_suggestions_updated_at BEFORE UPDATE ON public.ai_suggestions FOR EACH ROW EXECUTE FUNCTION public.update_ai_suggestions_updated_at();


--
-- Name: number_sequences trigger_number_sequences_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trigger_number_sequences_updated_at BEFORE UPDATE ON public.number_sequences FOR EACH ROW EXECUTE FUNCTION public.update_number_sequences_updated_at();


--
-- Name: user_profiles trigger_user_profiles_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trigger_user_profiles_updated_at BEFORE UPDATE ON public.user_profiles FOR EACH ROW EXECUTE FUNCTION public.update_user_profiles_updated_at();


--
-- Name: brief_templates update_brief_templates_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER update_brief_templates_updated_at BEFORE UPDATE ON public.brief_templates FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


--
-- Name: briefs update_briefs_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER update_briefs_updated_at BEFORE UPDATE ON public.briefs FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


--
-- Name: clients update_clients_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER update_clients_updated_at BEFORE UPDATE ON public.clients FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


--
-- Name: companies update_companies_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER update_companies_updated_at BEFORE UPDATE ON public.companies FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


--
-- Name: deals update_deals_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER update_deals_updated_at BEFORE UPDATE ON public.deals FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


--
-- Name: expenses update_expenses_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER update_expenses_updated_at BEFORE UPDATE ON public.expenses FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


--
-- Name: invoices update_invoices_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER update_invoices_updated_at BEFORE UPDATE ON public.invoices FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


--
-- Name: job_profile_variables update_job_profile_variables_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER update_job_profile_variables_updated_at BEFORE UPDATE ON public.job_profile_variables FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


--
-- Name: job_profiles update_job_profiles_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER update_job_profiles_updated_at BEFORE UPDATE ON public.job_profiles FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


--
-- Name: payments update_payments_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER update_payments_updated_at BEFORE UPDATE ON public.payments FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


--
-- Name: purchase_orders update_purchase_orders_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER update_purchase_orders_updated_at BEFORE UPDATE ON public.purchase_orders FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


--
-- Name: quotes update_quotes_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER update_quotes_updated_at BEFORE UPDATE ON public.quotes FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


--
-- Name: review_collections update_review_collections_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER update_review_collections_updated_at BEFORE UPDATE ON public.review_collections FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


--
-- Name: review_display_preferences update_review_display_preferences_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER update_review_display_preferences_updated_at BEFORE UPDATE ON public.review_display_preferences FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


--
-- Name: review_requests update_review_requests_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER update_review_requests_updated_at BEFORE UPDATE ON public.review_requests FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


--
-- Name: structure_templates update_structure_templates_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER update_structure_templates_updated_at BEFORE UPDATE ON public.structure_templates FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


--
-- Name: subscriptions update_subscriptions_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER update_subscriptions_updated_at BEFORE UPDATE ON public.subscriptions FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


--
-- Name: supplier_consultations update_supplier_consultations_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER update_supplier_consultations_updated_at BEFORE UPDATE ON public.supplier_consultations FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


--
-- Name: supplier_delivery_notes update_supplier_delivery_notes_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER update_supplier_delivery_notes_updated_at BEFORE UPDATE ON public.supplier_delivery_notes FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


--
-- Name: supplier_invoices update_supplier_invoices_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER update_supplier_invoices_updated_at BEFORE UPDATE ON public.supplier_invoices FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


--
-- Name: supplier_quotes update_supplier_quotes_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER update_supplier_quotes_updated_at BEFORE UPDATE ON public.supplier_quotes FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


--
-- Name: task_templates update_task_templates_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER update_task_templates_updated_at BEFORE UPDATE ON public.task_templates FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


--
-- Name: verifolio_activities update_verifolio_activities_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER update_verifolio_activities_updated_at BEFORE UPDATE ON public.verifolio_activities FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


--
-- Name: verifolio_profiles update_verifolio_profiles_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER update_verifolio_profiles_updated_at BEFORE UPDATE ON public.verifolio_profiles FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


--
-- Name: user_navigation_preferences user_navigation_preferences_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER user_navigation_preferences_updated_at BEFORE UPDATE ON public.user_navigation_preferences FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();


--
-- Name: activity_logs activity_logs_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.activity_logs
    ADD CONSTRAINT activity_logs_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: ai_action_logs ai_action_logs_suggestion_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ai_action_logs
    ADD CONSTRAINT ai_action_logs_suggestion_id_fkey FOREIGN KEY (suggestion_id) REFERENCES public.ai_suggestions(id) ON DELETE SET NULL;


--
-- Name: ai_action_logs ai_action_logs_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ai_action_logs
    ADD CONSTRAINT ai_action_logs_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: ai_suggestions ai_suggestions_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ai_suggestions
    ADD CONSTRAINT ai_suggestions_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: brief_questions brief_questions_brief_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.brief_questions
    ADD CONSTRAINT brief_questions_brief_id_fkey FOREIGN KEY (brief_id) REFERENCES public.briefs(id) ON DELETE CASCADE;


--
-- Name: brief_responses brief_responses_question_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.brief_responses
    ADD CONSTRAINT brief_responses_question_id_fkey FOREIGN KEY (question_id) REFERENCES public.brief_questions(id) ON DELETE CASCADE;


--
-- Name: brief_template_questions brief_template_questions_template_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.brief_template_questions
    ADD CONSTRAINT brief_template_questions_template_id_fkey FOREIGN KEY (template_id) REFERENCES public.brief_templates(id) ON DELETE CASCADE;


--
-- Name: brief_templates brief_templates_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.brief_templates
    ADD CONSTRAINT brief_templates_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: briefs briefs_client_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.briefs
    ADD CONSTRAINT briefs_client_id_fkey FOREIGN KEY (client_id) REFERENCES public.clients(id) ON DELETE RESTRICT;


--
-- Name: briefs briefs_deal_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.briefs
    ADD CONSTRAINT briefs_deal_id_fkey FOREIGN KEY (deal_id) REFERENCES public.deals(id) ON DELETE CASCADE;


--
-- Name: briefs briefs_template_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.briefs
    ADD CONSTRAINT briefs_template_id_fkey FOREIGN KEY (template_id) REFERENCES public.brief_templates(id) ON DELETE SET NULL;


--
-- Name: briefs briefs_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.briefs
    ADD CONSTRAINT briefs_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: calendar_event_links calendar_event_links_client_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.calendar_event_links
    ADD CONSTRAINT calendar_event_links_client_id_fkey FOREIGN KEY (client_id) REFERENCES public.clients(id) ON DELETE SET NULL;


--
-- Name: calendar_event_links calendar_event_links_contact_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.calendar_event_links
    ADD CONSTRAINT calendar_event_links_contact_id_fkey FOREIGN KEY (contact_id) REFERENCES public.client_contacts(id) ON DELETE SET NULL;


--
-- Name: calendar_event_links calendar_event_links_deal_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.calendar_event_links
    ADD CONSTRAINT calendar_event_links_deal_id_fkey FOREIGN KEY (deal_id) REFERENCES public.deals(id) ON DELETE SET NULL;


--
-- Name: calendar_event_links calendar_event_links_mission_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.calendar_event_links
    ADD CONSTRAINT calendar_event_links_mission_id_fkey FOREIGN KEY (mission_id) REFERENCES public.missions(id) ON DELETE SET NULL;


--
-- Name: calendar_event_links calendar_event_links_supplier_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.calendar_event_links
    ADD CONSTRAINT calendar_event_links_supplier_id_fkey FOREIGN KEY (supplier_id) REFERENCES public.clients(id) ON DELETE SET NULL;


--
-- Name: calendar_event_links calendar_event_links_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.calendar_event_links
    ADD CONSTRAINT calendar_event_links_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: client_contacts client_contacts_client_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.client_contacts
    ADD CONSTRAINT client_contacts_client_id_fkey FOREIGN KEY (client_id) REFERENCES public.clients(id) ON DELETE CASCADE;


--
-- Name: client_contacts client_contacts_contact_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.client_contacts
    ADD CONSTRAINT client_contacts_contact_id_fkey FOREIGN KEY (contact_id) REFERENCES public.contacts(id) ON DELETE CASCADE;


--
-- Name: custom_field_values custom_field_values_field_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.custom_field_values
    ADD CONSTRAINT custom_field_values_field_id_fkey FOREIGN KEY (field_id) REFERENCES public.custom_fields(id) ON DELETE CASCADE;


--
-- Name: deal_badges deal_badges_deal_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.deal_badges
    ADD CONSTRAINT deal_badges_deal_id_fkey FOREIGN KEY (deal_id) REFERENCES public.deals(id) ON DELETE CASCADE;


--
-- Name: deal_contacts deal_contacts_contact_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.deal_contacts
    ADD CONSTRAINT deal_contacts_contact_id_fkey FOREIGN KEY (contact_id) REFERENCES public.contacts(id) ON DELETE CASCADE;


--
-- Name: deal_contacts deal_contacts_deal_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.deal_contacts
    ADD CONSTRAINT deal_contacts_deal_id_fkey FOREIGN KEY (deal_id) REFERENCES public.deals(id) ON DELETE CASCADE;


--
-- Name: deal_documents deal_documents_deal_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.deal_documents
    ADD CONSTRAINT deal_documents_deal_id_fkey FOREIGN KEY (deal_id) REFERENCES public.deals(id) ON DELETE CASCADE;


--
-- Name: deal_documents deal_documents_proposal_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.deal_documents
    ADD CONSTRAINT deal_documents_proposal_id_fkey FOREIGN KEY (proposal_id) REFERENCES public.proposals(id) ON DELETE CASCADE;


--
-- Name: deal_documents deal_documents_quote_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.deal_documents
    ADD CONSTRAINT deal_documents_quote_id_fkey FOREIGN KEY (quote_id) REFERENCES public.quotes(id) ON DELETE CASCADE;


--
-- Name: deal_tags deal_tags_deal_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.deal_tags
    ADD CONSTRAINT deal_tags_deal_id_fkey FOREIGN KEY (deal_id) REFERENCES public.deals(id) ON DELETE CASCADE;


--
-- Name: deals deals_client_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.deals
    ADD CONSTRAINT deals_client_id_fkey FOREIGN KEY (client_id) REFERENCES public.clients(id) ON DELETE CASCADE;


--
-- Name: deals deals_mission_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.deals
    ADD CONSTRAINT deals_mission_id_fkey FOREIGN KEY (mission_id) REFERENCES public.missions(id) ON DELETE SET NULL;


--
-- Name: deals deals_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.deals
    ADD CONSTRAINT deals_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: delivery_note_line_items delivery_note_line_items_delivery_note_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.delivery_note_line_items
    ADD CONSTRAINT delivery_note_line_items_delivery_note_id_fkey FOREIGN KEY (delivery_note_id) REFERENCES public.delivery_notes(id) ON DELETE CASCADE;


--
-- Name: delivery_notes delivery_notes_client_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.delivery_notes
    ADD CONSTRAINT delivery_notes_client_id_fkey FOREIGN KEY (client_id) REFERENCES public.clients(id) ON DELETE RESTRICT;


--
-- Name: delivery_notes delivery_notes_mission_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.delivery_notes
    ADD CONSTRAINT delivery_notes_mission_id_fkey FOREIGN KEY (mission_id) REFERENCES public.missions(id) ON DELETE CASCADE;


--
-- Name: delivery_notes delivery_notes_parent_delivery_note_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.delivery_notes
    ADD CONSTRAINT delivery_notes_parent_delivery_note_id_fkey FOREIGN KEY (parent_delivery_note_id) REFERENCES public.delivery_notes(id) ON DELETE SET NULL;


--
-- Name: delivery_notes delivery_notes_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.delivery_notes
    ADD CONSTRAINT delivery_notes_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: documents documents_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.documents
    ADD CONSTRAINT documents_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: expense_categories expense_categories_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.expense_categories
    ADD CONSTRAINT expense_categories_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: expenses expenses_category_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.expenses
    ADD CONSTRAINT expenses_category_id_fkey FOREIGN KEY (category_id) REFERENCES public.expense_categories(id) ON DELETE SET NULL;


--
-- Name: expenses expenses_supplier_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.expenses
    ADD CONSTRAINT expenses_supplier_id_fkey FOREIGN KEY (supplier_id) REFERENCES public.clients(id) ON DELETE SET NULL;


--
-- Name: expenses expenses_supplier_invoice_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.expenses
    ADD CONSTRAINT expenses_supplier_invoice_id_fkey FOREIGN KEY (supplier_invoice_id) REFERENCES public.supplier_invoices(id) ON DELETE SET NULL;


--
-- Name: expenses expenses_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.expenses
    ADD CONSTRAINT expenses_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: google_calendar_tokens google_calendar_tokens_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.google_calendar_tokens
    ADD CONSTRAINT google_calendar_tokens_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: invoice_line_items invoice_line_items_invoice_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invoice_line_items
    ADD CONSTRAINT invoice_line_items_invoice_id_fkey FOREIGN KEY (invoice_id) REFERENCES public.invoices(id) ON DELETE CASCADE;


--
-- Name: invoices invoices_client_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invoices
    ADD CONSTRAINT invoices_client_id_fkey FOREIGN KEY (client_id) REFERENCES public.clients(id) ON DELETE RESTRICT;


--
-- Name: invoices invoices_mission_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invoices
    ADD CONSTRAINT invoices_mission_id_fkey FOREIGN KEY (mission_id) REFERENCES public.missions(id) ON DELETE SET NULL;


--
-- Name: invoices invoices_parent_invoice_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invoices
    ADD CONSTRAINT invoices_parent_invoice_id_fkey FOREIGN KEY (parent_invoice_id) REFERENCES public.invoices(id) ON DELETE SET NULL;


--
-- Name: invoices invoices_quote_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invoices
    ADD CONSTRAINT invoices_quote_id_fkey FOREIGN KEY (quote_id) REFERENCES public.quotes(id) ON DELETE SET NULL;


--
-- Name: job_profile_variables job_profile_variables_profile_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.job_profile_variables
    ADD CONSTRAINT job_profile_variables_profile_id_fkey FOREIGN KEY (profile_id) REFERENCES public.job_profiles(id) ON DELETE CASCADE;


--
-- Name: mission_badges mission_badges_mission_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.mission_badges
    ADD CONSTRAINT mission_badges_mission_id_fkey FOREIGN KEY (mission_id) REFERENCES public.missions(id) ON DELETE CASCADE;


--
-- Name: mission_contacts mission_contacts_contact_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.mission_contacts
    ADD CONSTRAINT mission_contacts_contact_id_fkey FOREIGN KEY (contact_id) REFERENCES public.contacts(id) ON DELETE CASCADE;


--
-- Name: mission_contacts mission_contacts_mission_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.mission_contacts
    ADD CONSTRAINT mission_contacts_mission_id_fkey FOREIGN KEY (mission_id) REFERENCES public.missions(id) ON DELETE CASCADE;


--
-- Name: mission_invoices mission_invoices_invoice_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.mission_invoices
    ADD CONSTRAINT mission_invoices_invoice_id_fkey FOREIGN KEY (invoice_id) REFERENCES public.invoices(id) ON DELETE CASCADE;


--
-- Name: mission_invoices mission_invoices_mission_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.mission_invoices
    ADD CONSTRAINT mission_invoices_mission_id_fkey FOREIGN KEY (mission_id) REFERENCES public.missions(id) ON DELETE CASCADE;


--
-- Name: mission_suppliers mission_suppliers_mission_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.mission_suppliers
    ADD CONSTRAINT mission_suppliers_mission_id_fkey FOREIGN KEY (mission_id) REFERENCES public.missions(id) ON DELETE CASCADE;


--
-- Name: mission_suppliers mission_suppliers_supplier_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.mission_suppliers
    ADD CONSTRAINT mission_suppliers_supplier_id_fkey FOREIGN KEY (supplier_id) REFERENCES public.clients(id) ON DELETE CASCADE;


--
-- Name: mission_suppliers mission_suppliers_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.mission_suppliers
    ADD CONSTRAINT mission_suppliers_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: mission_tags mission_tags_mission_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.mission_tags
    ADD CONSTRAINT mission_tags_mission_id_fkey FOREIGN KEY (mission_id) REFERENCES public.missions(id) ON DELETE CASCADE;


--
-- Name: missions missions_client_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.missions
    ADD CONSTRAINT missions_client_id_fkey FOREIGN KEY (client_id) REFERENCES public.clients(id) ON DELETE CASCADE;


--
-- Name: missions missions_deal_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.missions
    ADD CONSTRAINT missions_deal_id_fkey FOREIGN KEY (deal_id) REFERENCES public.deals(id) ON DELETE CASCADE;


--
-- Name: missions missions_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.missions
    ADD CONSTRAINT missions_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: note_links note_links_note_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.note_links
    ADD CONSTRAINT note_links_note_id_fkey FOREIGN KEY (note_id) REFERENCES public.notes(id) ON DELETE CASCADE;


--
-- Name: notes notes_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notes
    ADD CONSTRAINT notes_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: outbound_messages outbound_messages_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.outbound_messages
    ADD CONSTRAINT outbound_messages_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: payments payments_client_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payments
    ADD CONSTRAINT payments_client_id_fkey FOREIGN KEY (client_id) REFERENCES public.clients(id) ON DELETE SET NULL;


--
-- Name: payments payments_deal_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payments
    ADD CONSTRAINT payments_deal_id_fkey FOREIGN KEY (deal_id) REFERENCES public.deals(id) ON DELETE SET NULL;


--
-- Name: payments payments_invoice_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payments
    ADD CONSTRAINT payments_invoice_id_fkey FOREIGN KEY (invoice_id) REFERENCES public.invoices(id) ON DELETE SET NULL;


--
-- Name: payments payments_mission_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payments
    ADD CONSTRAINT payments_mission_id_fkey FOREIGN KEY (mission_id) REFERENCES public.missions(id) ON DELETE SET NULL;


--
-- Name: payments payments_subscription_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payments
    ADD CONSTRAINT payments_subscription_id_fkey FOREIGN KEY (subscription_id) REFERENCES public.subscriptions(id) ON DELETE SET NULL;


--
-- Name: payments payments_supplier_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payments
    ADD CONSTRAINT payments_supplier_id_fkey FOREIGN KEY (supplier_id) REFERENCES public.clients(id) ON DELETE SET NULL;


--
-- Name: payments payments_supplier_invoice_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payments
    ADD CONSTRAINT payments_supplier_invoice_id_fkey FOREIGN KEY (supplier_invoice_id) REFERENCES public.supplier_invoices(id) ON DELETE SET NULL;


--
-- Name: payments payments_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payments
    ADD CONSTRAINT payments_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: proposal_blocks proposal_blocks_section_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.proposal_blocks
    ADD CONSTRAINT proposal_blocks_section_id_fkey FOREIGN KEY (section_id) REFERENCES public.proposal_page_sections(id) ON DELETE CASCADE;


--
-- Name: proposal_comments proposal_comments_proposal_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.proposal_comments
    ADD CONSTRAINT proposal_comments_proposal_id_fkey FOREIGN KEY (proposal_id) REFERENCES public.proposals(id) ON DELETE CASCADE;


--
-- Name: proposal_comments proposal_comments_section_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.proposal_comments
    ADD CONSTRAINT proposal_comments_section_id_fkey FOREIGN KEY (section_id) REFERENCES public.proposal_sections(id) ON DELETE CASCADE;


--
-- Name: proposal_page_sections proposal_page_sections_page_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.proposal_page_sections
    ADD CONSTRAINT proposal_page_sections_page_id_fkey FOREIGN KEY (page_id) REFERENCES public.proposal_pages(id) ON DELETE CASCADE;


--
-- Name: proposal_pages proposal_pages_proposal_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.proposal_pages
    ADD CONSTRAINT proposal_pages_proposal_id_fkey FOREIGN KEY (proposal_id) REFERENCES public.proposals(id) ON DELETE CASCADE;


--
-- Name: proposal_recipients proposal_recipients_contact_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.proposal_recipients
    ADD CONSTRAINT proposal_recipients_contact_id_fkey FOREIGN KEY (contact_id) REFERENCES public.contacts(id) ON DELETE CASCADE;


--
-- Name: proposal_recipients proposal_recipients_proposal_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.proposal_recipients
    ADD CONSTRAINT proposal_recipients_proposal_id_fkey FOREIGN KEY (proposal_id) REFERENCES public.proposals(id) ON DELETE CASCADE;


--
-- Name: proposal_sections proposal_sections_proposal_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.proposal_sections
    ADD CONSTRAINT proposal_sections_proposal_id_fkey FOREIGN KEY (proposal_id) REFERENCES public.proposals(id) ON DELETE CASCADE;


--
-- Name: proposal_template_sections proposal_template_sections_template_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.proposal_template_sections
    ADD CONSTRAINT proposal_template_sections_template_id_fkey FOREIGN KEY (template_id) REFERENCES public.proposal_templates(id) ON DELETE CASCADE;


--
-- Name: proposal_templates proposal_templates_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.proposal_templates
    ADD CONSTRAINT proposal_templates_user_id_fkey FOREIGN KEY (owner_user_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: proposal_variables proposal_variables_proposal_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.proposal_variables
    ADD CONSTRAINT proposal_variables_proposal_id_fkey FOREIGN KEY (proposal_id) REFERENCES public.proposals(id) ON DELETE CASCADE;


--
-- Name: proposals proposals_client_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.proposals
    ADD CONSTRAINT proposals_client_id_fkey FOREIGN KEY (client_id) REFERENCES public.clients(id) ON DELETE SET NULL;


--
-- Name: proposals proposals_deal_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.proposals
    ADD CONSTRAINT proposals_deal_id_fkey FOREIGN KEY (deal_id) REFERENCES public.deals(id) ON DELETE SET NULL;


--
-- Name: proposals proposals_template_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.proposals
    ADD CONSTRAINT proposals_template_id_fkey FOREIGN KEY (template_id) REFERENCES public.proposal_templates(id) ON DELETE SET NULL;


--
-- Name: proposals proposals_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.proposals
    ADD CONSTRAINT proposals_user_id_fkey FOREIGN KEY (owner_user_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: public_links public_links_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.public_links
    ADD CONSTRAINT public_links_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id);


--
-- Name: public_links public_links_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.public_links
    ADD CONSTRAINT public_links_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: purchase_order_line_items purchase_order_line_items_purchase_order_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchase_order_line_items
    ADD CONSTRAINT purchase_order_line_items_purchase_order_id_fkey FOREIGN KEY (purchase_order_id) REFERENCES public.purchase_orders(id) ON DELETE CASCADE;


--
-- Name: purchase_orders purchase_orders_supplier_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchase_orders
    ADD CONSTRAINT purchase_orders_supplier_id_fkey FOREIGN KEY (supplier_id) REFERENCES public.clients(id) ON DELETE CASCADE;


--
-- Name: purchase_orders purchase_orders_supplier_quote_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchase_orders
    ADD CONSTRAINT purchase_orders_supplier_quote_id_fkey FOREIGN KEY (supplier_quote_id) REFERENCES public.supplier_quotes(id) ON DELETE SET NULL;


--
-- Name: purchase_orders purchase_orders_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchase_orders
    ADD CONSTRAINT purchase_orders_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: quote_line_items quote_line_items_quote_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.quote_line_items
    ADD CONSTRAINT quote_line_items_quote_id_fkey FOREIGN KEY (quote_id) REFERENCES public.quotes(id) ON DELETE CASCADE;


--
-- Name: quotes quotes_client_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.quotes
    ADD CONSTRAINT quotes_client_id_fkey FOREIGN KEY (client_id) REFERENCES public.clients(id) ON DELETE RESTRICT;


--
-- Name: quotes quotes_deal_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.quotes
    ADD CONSTRAINT quotes_deal_id_fkey FOREIGN KEY (deal_id) REFERENCES public.deals(id) ON DELETE SET NULL;


--
-- Name: quotes quotes_mission_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.quotes
    ADD CONSTRAINT quotes_mission_id_fkey FOREIGN KEY (mission_id) REFERENCES public.missions(id) ON DELETE SET NULL;


--
-- Name: quotes quotes_parent_quote_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.quotes
    ADD CONSTRAINT quotes_parent_quote_id_fkey FOREIGN KEY (parent_quote_id) REFERENCES public.quotes(id) ON DELETE SET NULL;


--
-- Name: review_collection_items review_collection_items_collection_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.review_collection_items
    ADD CONSTRAINT review_collection_items_collection_id_fkey FOREIGN KEY (collection_id) REFERENCES public.review_collections(id) ON DELETE CASCADE;


--
-- Name: review_collection_items review_collection_items_review_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.review_collection_items
    ADD CONSTRAINT review_collection_items_review_id_fkey FOREIGN KEY (review_id) REFERENCES public.reviews(id) ON DELETE CASCADE;


--
-- Name: review_collections review_collections_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.review_collections
    ADD CONSTRAINT review_collections_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: review_display_preferences review_display_preferences_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.review_display_preferences
    ADD CONSTRAINT review_display_preferences_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: review_mission_media review_mission_media_mission_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.review_mission_media
    ADD CONSTRAINT review_mission_media_mission_id_fkey FOREIGN KEY (mission_id) REFERENCES public.missions(id) ON DELETE CASCADE;


--
-- Name: review_mission_media review_mission_media_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.review_mission_media
    ADD CONSTRAINT review_mission_media_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: review_request_recipients review_request_recipients_contact_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.review_request_recipients
    ADD CONSTRAINT review_request_recipients_contact_id_fkey FOREIGN KEY (contact_id) REFERENCES public.contacts(id) ON DELETE SET NULL;


--
-- Name: review_request_recipients review_request_recipients_review_request_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.review_request_recipients
    ADD CONSTRAINT review_request_recipients_review_request_id_fkey FOREIGN KEY (review_request_id) REFERENCES public.review_requests(id) ON DELETE CASCADE;


--
-- Name: review_requests review_requests_client_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.review_requests
    ADD CONSTRAINT review_requests_client_id_fkey FOREIGN KEY (client_id) REFERENCES public.clients(id) ON DELETE CASCADE;


--
-- Name: review_requests review_requests_invoice_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.review_requests
    ADD CONSTRAINT review_requests_invoice_id_fkey FOREIGN KEY (invoice_id) REFERENCES public.invoices(id) ON DELETE CASCADE;


--
-- Name: review_requests review_requests_mission_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.review_requests
    ADD CONSTRAINT review_requests_mission_id_fkey FOREIGN KEY (mission_id) REFERENCES public.missions(id) ON DELETE CASCADE;


--
-- Name: review_requests review_requests_template_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.review_requests
    ADD CONSTRAINT review_requests_template_id_fkey FOREIGN KEY (template_id) REFERENCES public.review_templates(id) ON DELETE SET NULL;


--
-- Name: review_requests review_requests_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.review_requests
    ADD CONSTRAINT review_requests_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: review_templates review_templates_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.review_templates
    ADD CONSTRAINT review_templates_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: reviews reviews_client_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reviews
    ADD CONSTRAINT reviews_client_id_fkey FOREIGN KEY (client_id) REFERENCES public.clients(id) ON DELETE CASCADE;


--
-- Name: reviews reviews_invoice_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reviews
    ADD CONSTRAINT reviews_invoice_id_fkey FOREIGN KEY (invoice_id) REFERENCES public.invoices(id) ON DELETE CASCADE;


--
-- Name: reviews reviews_mission_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reviews
    ADD CONSTRAINT reviews_mission_id_fkey FOREIGN KEY (mission_id) REFERENCES public.missions(id) ON DELETE CASCADE;


--
-- Name: reviews reviews_review_request_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reviews
    ADD CONSTRAINT reviews_review_request_id_fkey FOREIGN KEY (review_request_id) REFERENCES public.review_requests(id) ON DELETE CASCADE;


--
-- Name: reviews reviews_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reviews
    ADD CONSTRAINT reviews_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: structure_template_pages structure_template_pages_template_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.structure_template_pages
    ADD CONSTRAINT structure_template_pages_template_id_fkey FOREIGN KEY (template_id) REFERENCES public.structure_templates(id) ON DELETE CASCADE;


--
-- Name: structure_templates structure_templates_owner_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.structure_templates
    ADD CONSTRAINT structure_templates_owner_user_id_fkey FOREIGN KEY (owner_user_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: subscriptions subscriptions_supplier_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.subscriptions
    ADD CONSTRAINT subscriptions_supplier_id_fkey FOREIGN KEY (supplier_id) REFERENCES public.clients(id) ON DELETE CASCADE;


--
-- Name: subscriptions subscriptions_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.subscriptions
    ADD CONSTRAINT subscriptions_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: supplier_consultations supplier_consultations_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.supplier_consultations
    ADD CONSTRAINT supplier_consultations_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: supplier_delivery_notes supplier_delivery_notes_purchase_order_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.supplier_delivery_notes
    ADD CONSTRAINT supplier_delivery_notes_purchase_order_id_fkey FOREIGN KEY (purchase_order_id) REFERENCES public.purchase_orders(id) ON DELETE SET NULL;


--
-- Name: supplier_delivery_notes supplier_delivery_notes_supplier_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.supplier_delivery_notes
    ADD CONSTRAINT supplier_delivery_notes_supplier_id_fkey FOREIGN KEY (supplier_id) REFERENCES public.clients(id) ON DELETE CASCADE;


--
-- Name: supplier_delivery_notes supplier_delivery_notes_supplier_quote_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.supplier_delivery_notes
    ADD CONSTRAINT supplier_delivery_notes_supplier_quote_id_fkey FOREIGN KEY (supplier_quote_id) REFERENCES public.supplier_quotes(id) ON DELETE SET NULL;


--
-- Name: supplier_delivery_notes supplier_delivery_notes_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.supplier_delivery_notes
    ADD CONSTRAINT supplier_delivery_notes_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: supplier_invoices supplier_invoices_supplier_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.supplier_invoices
    ADD CONSTRAINT supplier_invoices_supplier_id_fkey FOREIGN KEY (supplier_id) REFERENCES public.clients(id) ON DELETE CASCADE;


--
-- Name: supplier_invoices supplier_invoices_supplier_quote_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.supplier_invoices
    ADD CONSTRAINT supplier_invoices_supplier_quote_id_fkey FOREIGN KEY (supplier_quote_id) REFERENCES public.supplier_quotes(id) ON DELETE SET NULL;


--
-- Name: supplier_invoices supplier_invoices_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.supplier_invoices
    ADD CONSTRAINT supplier_invoices_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: supplier_quotes supplier_quotes_consultation_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.supplier_quotes
    ADD CONSTRAINT supplier_quotes_consultation_id_fkey FOREIGN KEY (consultation_id) REFERENCES public.supplier_consultations(id) ON DELETE SET NULL;


--
-- Name: supplier_quotes supplier_quotes_supplier_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.supplier_quotes
    ADD CONSTRAINT supplier_quotes_supplier_id_fkey FOREIGN KEY (supplier_id) REFERENCES public.clients(id) ON DELETE CASCADE;


--
-- Name: supplier_quotes supplier_quotes_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.supplier_quotes
    ADD CONSTRAINT supplier_quotes_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: task_badges task_badges_task_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.task_badges
    ADD CONSTRAINT task_badges_task_id_fkey FOREIGN KEY (task_id) REFERENCES public.tasks(id) ON DELETE CASCADE;


--
-- Name: task_template_items task_template_items_template_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.task_template_items
    ADD CONSTRAINT task_template_items_template_id_fkey FOREIGN KEY (template_id) REFERENCES public.task_templates(id) ON DELETE CASCADE;


--
-- Name: task_templates task_templates_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.task_templates
    ADD CONSTRAINT task_templates_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: tasks tasks_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tasks
    ADD CONSTRAINT tasks_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: template_blocks template_blocks_field_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.template_blocks
    ADD CONSTRAINT template_blocks_field_id_fkey FOREIGN KEY (field_id) REFERENCES public.custom_fields(id) ON DELETE SET NULL;


--
-- Name: template_blocks template_blocks_template_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.template_blocks
    ADD CONSTRAINT template_blocks_template_id_fkey FOREIGN KEY (template_id) REFERENCES public.templates(id) ON DELETE CASCADE;


--
-- Name: tracking_events tracking_events_public_link_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tracking_events
    ADD CONSTRAINT tracking_events_public_link_id_fkey FOREIGN KEY (public_link_id) REFERENCES public.public_links(id) ON DELETE SET NULL;


--
-- Name: tracking_events tracking_events_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tracking_events
    ADD CONSTRAINT tracking_events_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: user_activities user_activities_job_profile_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_activities
    ADD CONSTRAINT user_activities_job_profile_id_fkey FOREIGN KEY (job_profile_id) REFERENCES public.job_profiles(id) ON DELETE CASCADE;


--
-- Name: user_activities user_activities_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_activities
    ADD CONSTRAINT user_activities_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: user_activity_variables user_activity_variables_activity_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_activity_variables
    ADD CONSTRAINT user_activity_variables_activity_id_fkey FOREIGN KEY (activity_id) REFERENCES public.user_activities(id) ON DELETE CASCADE;


--
-- Name: user_activity_variables user_activity_variables_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_activity_variables
    ADD CONSTRAINT user_activity_variables_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: user_navigation_preferences user_navigation_preferences_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_navigation_preferences
    ADD CONSTRAINT user_navigation_preferences_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: user_profiles user_profiles_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_profiles
    ADD CONSTRAINT user_profiles_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: user_tag_library user_tag_library_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_tag_library
    ADD CONSTRAINT user_tag_library_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: verifolio_activities verifolio_activities_profile_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.verifolio_activities
    ADD CONSTRAINT verifolio_activities_profile_id_fkey FOREIGN KEY (profile_id) REFERENCES public.verifolio_profiles(id) ON DELETE CASCADE;


--
-- Name: verifolio_activities verifolio_activities_user_activity_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.verifolio_activities
    ADD CONSTRAINT verifolio_activities_user_activity_id_fkey FOREIGN KEY (user_activity_id) REFERENCES public.user_activities(id) ON DELETE SET NULL;


--
-- Name: verifolio_activities verifolio_activities_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.verifolio_activities
    ADD CONSTRAINT verifolio_activities_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: verifolio_activity_medias verifolio_activity_medias_activity_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.verifolio_activity_medias
    ADD CONSTRAINT verifolio_activity_medias_activity_id_fkey FOREIGN KEY (activity_id) REFERENCES public.verifolio_activities(id) ON DELETE CASCADE;


--
-- Name: verifolio_ctas verifolio_ctas_profile_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.verifolio_ctas
    ADD CONSTRAINT verifolio_ctas_profile_id_fkey FOREIGN KEY (profile_id) REFERENCES public.verifolio_profiles(id) ON DELETE CASCADE;


--
-- Name: verifolio_profiles verifolio_profiles_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.verifolio_profiles
    ADD CONSTRAINT verifolio_profiles_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: verifolio_review_selections verifolio_review_selections_activity_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.verifolio_review_selections
    ADD CONSTRAINT verifolio_review_selections_activity_id_fkey FOREIGN KEY (activity_id) REFERENCES public.verifolio_activities(id) ON DELETE SET NULL;


--
-- Name: verifolio_review_selections verifolio_review_selections_profile_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.verifolio_review_selections
    ADD CONSTRAINT verifolio_review_selections_profile_id_fkey FOREIGN KEY (profile_id) REFERENCES public.verifolio_profiles(id) ON DELETE CASCADE;


--
-- Name: verifolio_review_selections verifolio_review_selections_review_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.verifolio_review_selections
    ADD CONSTRAINT verifolio_review_selections_review_id_fkey FOREIGN KEY (review_id) REFERENCES public.reviews(id) ON DELETE CASCADE;


--
-- Name: structure_templates Anyone can view system structure templates; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Anyone can view system structure templates" ON public.structure_templates FOR SELECT USING ((is_system = true));


--
-- Name: verifolio_ctas Public can read CTAs for published profiles; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Public can read CTAs for published profiles" ON public.verifolio_ctas FOR SELECT USING ((profile_id IN ( SELECT verifolio_profiles.id
   FROM public.verifolio_profiles
  WHERE (verifolio_profiles.is_published = true))));


--
-- Name: verifolio_activity_medias Public can read medias for published profiles; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Public can read medias for published profiles" ON public.verifolio_activity_medias FOR SELECT USING ((activity_id IN ( SELECT va.id
   FROM (public.verifolio_activities va
     JOIN public.verifolio_profiles vp ON ((va.profile_id = vp.id)))
  WHERE (vp.is_published = true))));


--
-- Name: proposal_comments Users can create own proposal comments; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can create own proposal comments" ON public.proposal_comments FOR INSERT WITH CHECK (((author_type = 'user'::text) AND (EXISTS ( SELECT 1
   FROM public.proposals p
  WHERE ((p.id = proposal_comments.proposal_id) AND (p.owner_user_id = auth.uid()))))));


--
-- Name: proposal_recipients Users can create own proposal recipients; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can create own proposal recipients" ON public.proposal_recipients FOR INSERT WITH CHECK ((EXISTS ( SELECT 1
   FROM public.proposals p
  WHERE ((p.id = proposal_recipients.proposal_id) AND (p.owner_user_id = auth.uid())))));


--
-- Name: proposal_sections Users can create own proposal sections; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can create own proposal sections" ON public.proposal_sections FOR INSERT WITH CHECK ((EXISTS ( SELECT 1
   FROM public.proposals p
  WHERE ((p.id = proposal_sections.proposal_id) AND (p.owner_user_id = auth.uid())))));


--
-- Name: proposal_templates Users can create own proposal templates; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can create own proposal templates" ON public.proposal_templates FOR INSERT WITH CHECK ((owner_user_id = auth.uid()));


--
-- Name: proposal_variables Users can create own proposal variables; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can create own proposal variables" ON public.proposal_variables FOR INSERT WITH CHECK ((EXISTS ( SELECT 1
   FROM public.proposals p
  WHERE ((p.id = proposal_variables.proposal_id) AND (p.owner_user_id = auth.uid())))));


--
-- Name: proposals Users can create own proposals; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can create own proposals" ON public.proposals FOR INSERT WITH CHECK ((owner_user_id = auth.uid()));


--
-- Name: structure_templates Users can create own structure templates; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can create own structure templates" ON public.structure_templates FOR INSERT WITH CHECK (((owner_user_id = auth.uid()) AND (is_system = false)));


--
-- Name: proposal_template_sections Users can create own template sections; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can create own template sections" ON public.proposal_template_sections FOR INSERT WITH CHECK ((EXISTS ( SELECT 1
   FROM public.proposal_templates pt
  WHERE ((pt.id = proposal_template_sections.template_id) AND (pt.owner_user_id = auth.uid())))));


--
-- Name: proposal_templates Users can create own templates; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can create own templates" ON public.proposal_templates FOR INSERT WITH CHECK ((owner_user_id = auth.uid()));


--
-- Name: verifolio_ctas Users can delete own CTAs; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can delete own CTAs" ON public.verifolio_ctas FOR DELETE USING ((profile_id IN ( SELECT verifolio_profiles.id
   FROM public.verifolio_profiles
  WHERE (verifolio_profiles.user_id = auth.uid()))));


--
-- Name: verifolio_activity_medias Users can delete own activity medias; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can delete own activity medias" ON public.verifolio_activity_medias FOR DELETE USING ((activity_id IN ( SELECT va.id
   FROM (public.verifolio_activities va
     JOIN public.verifolio_profiles vp ON ((va.profile_id = vp.id)))
  WHERE (vp.user_id = auth.uid()))));


--
-- Name: user_profiles Users can delete own profile; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can delete own profile" ON public.user_profiles FOR DELETE USING ((auth.uid() = user_id));


--
-- Name: proposal_comments Users can delete own proposal comments; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can delete own proposal comments" ON public.proposal_comments FOR DELETE USING ((EXISTS ( SELECT 1
   FROM public.proposals p
  WHERE ((p.id = proposal_comments.proposal_id) AND (p.owner_user_id = auth.uid())))));


--
-- Name: proposal_recipients Users can delete own proposal recipients; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can delete own proposal recipients" ON public.proposal_recipients FOR DELETE USING ((EXISTS ( SELECT 1
   FROM public.proposals p
  WHERE ((p.id = proposal_recipients.proposal_id) AND (p.owner_user_id = auth.uid())))));


--
-- Name: proposal_sections Users can delete own proposal sections; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can delete own proposal sections" ON public.proposal_sections FOR DELETE USING ((EXISTS ( SELECT 1
   FROM public.proposals p
  WHERE ((p.id = proposal_sections.proposal_id) AND (p.owner_user_id = auth.uid())))));


--
-- Name: proposal_templates Users can delete own proposal templates; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can delete own proposal templates" ON public.proposal_templates FOR DELETE USING ((owner_user_id = auth.uid()));


--
-- Name: proposal_variables Users can delete own proposal variables; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can delete own proposal variables" ON public.proposal_variables FOR DELETE USING ((EXISTS ( SELECT 1
   FROM public.proposals p
  WHERE ((p.id = proposal_variables.proposal_id) AND (p.owner_user_id = auth.uid())))));


--
-- Name: proposals Users can delete own proposals; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can delete own proposals" ON public.proposals FOR DELETE USING ((owner_user_id = auth.uid()));


--
-- Name: structure_templates Users can delete own structure templates; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can delete own structure templates" ON public.structure_templates FOR DELETE USING (((owner_user_id = auth.uid()) AND (is_system = false)));


--
-- Name: proposal_template_sections Users can delete own template sections; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can delete own template sections" ON public.proposal_template_sections FOR DELETE USING ((EXISTS ( SELECT 1
   FROM public.proposal_templates pt
  WHERE ((pt.id = proposal_template_sections.template_id) AND (pt.owner_user_id = auth.uid())))));


--
-- Name: proposal_templates Users can delete own templates; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can delete own templates" ON public.proposal_templates FOR DELETE USING (((owner_user_id = auth.uid()) AND (is_system = false)));


--
-- Name: documents Users can delete their own documents; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can delete their own documents" ON public.documents FOR DELETE USING ((auth.uid() = user_id));


--
-- Name: verifolio_ctas Users can insert own CTAs; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can insert own CTAs" ON public.verifolio_ctas FOR INSERT WITH CHECK ((profile_id IN ( SELECT verifolio_profiles.id
   FROM public.verifolio_profiles
  WHERE (verifolio_profiles.user_id = auth.uid()))));


--
-- Name: verifolio_activity_medias Users can insert own activity medias; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can insert own activity medias" ON public.verifolio_activity_medias FOR INSERT WITH CHECK ((activity_id IN ( SELECT va.id
   FROM (public.verifolio_activities va
     JOIN public.verifolio_profiles vp ON ((va.profile_id = vp.id)))
  WHERE (vp.user_id = auth.uid()))));


--
-- Name: user_profiles Users can insert own profile; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can insert own profile" ON public.user_profiles FOR INSERT WITH CHECK ((auth.uid() = user_id));


--
-- Name: activity_logs Users can insert their own activity logs; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can insert their own activity logs" ON public.activity_logs FOR INSERT WITH CHECK ((auth.uid() = user_id));


--
-- Name: documents Users can insert their own documents; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can insert their own documents" ON public.documents FOR INSERT WITH CHECK ((auth.uid() = user_id));


--
-- Name: deal_badges Users can manage badges in their deals; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can manage badges in their deals" ON public.deal_badges USING ((EXISTS ( SELECT 1
   FROM public.deals
  WHERE ((deals.id = deal_badges.deal_id) AND (deals.user_id = auth.uid()))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM public.deals
  WHERE ((deals.id = deal_badges.deal_id) AND (deals.user_id = auth.uid())))));


--
-- Name: deal_contacts Users can manage contacts in their deals; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can manage contacts in their deals" ON public.deal_contacts USING ((EXISTS ( SELECT 1
   FROM public.deals
  WHERE ((deals.id = deal_contacts.deal_id) AND (deals.user_id = auth.uid()))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM public.deals
  WHERE ((deals.id = deal_contacts.deal_id) AND (deals.user_id = auth.uid())))));


--
-- Name: deal_documents Users can manage documents in their deals; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can manage documents in their deals" ON public.deal_documents USING ((EXISTS ( SELECT 1
   FROM public.deals
  WHERE ((deals.id = deal_documents.deal_id) AND (deals.user_id = auth.uid()))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM public.deals
  WHERE ((deals.id = deal_documents.deal_id) AND (deals.user_id = auth.uid())))));


--
-- Name: invoice_line_items Users can manage invoice items via invoice ownership; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can manage invoice items via invoice ownership" ON public.invoice_line_items USING ((EXISTS ( SELECT 1
   FROM public.invoices
  WHERE ((invoices.id = invoice_line_items.invoice_id) AND (invoices.user_id = auth.uid())))));


--
-- Name: review_collection_items Users can manage items in their collections; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can manage items in their collections" ON public.review_collection_items USING ((EXISTS ( SELECT 1
   FROM public.review_collections
  WHERE ((review_collections.id = review_collection_items.collection_id) AND (review_collections.user_id = auth.uid()))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM public.review_collections
  WHERE ((review_collections.id = review_collection_items.collection_id) AND (review_collections.user_id = auth.uid())))));


--
-- Name: expense_categories Users can manage own expense categories; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can manage own expense categories" ON public.expense_categories USING ((auth.uid() = user_id));


--
-- Name: expenses Users can manage own expenses; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can manage own expenses" ON public.expenses USING ((auth.uid() = user_id));


--
-- Name: mission_suppliers Users can manage own mission suppliers; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can manage own mission suppliers" ON public.mission_suppliers USING ((auth.uid() = user_id));


--
-- Name: purchase_orders Users can manage own purchase orders; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can manage own purchase orders" ON public.purchase_orders USING ((auth.uid() = user_id));


--
-- Name: supplier_consultations Users can manage own supplier consultations; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can manage own supplier consultations" ON public.supplier_consultations USING ((auth.uid() = user_id));


--
-- Name: supplier_delivery_notes Users can manage own supplier delivery notes; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can manage own supplier delivery notes" ON public.supplier_delivery_notes USING ((auth.uid() = user_id));


--
-- Name: supplier_invoices Users can manage own supplier invoices; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can manage own supplier invoices" ON public.supplier_invoices USING ((auth.uid() = user_id));


--
-- Name: supplier_quotes Users can manage own supplier quotes; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can manage own supplier quotes" ON public.supplier_quotes USING ((auth.uid() = user_id));


--
-- Name: structure_template_pages Users can manage pages of own templates; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can manage pages of own templates" ON public.structure_template_pages USING ((EXISTS ( SELECT 1
   FROM public.structure_templates st
  WHERE ((st.id = structure_template_pages.template_id) AND (st.owner_user_id = auth.uid()) AND (st.is_system = false)))));


--
-- Name: quote_line_items Users can manage quote items via quote ownership; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can manage quote items via quote ownership" ON public.quote_line_items USING ((EXISTS ( SELECT 1
   FROM public.quotes
  WHERE ((quotes.id = quote_line_items.quote_id) AND (quotes.user_id = auth.uid())))));


--
-- Name: review_request_recipients Users can manage recipients of their review requests; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can manage recipients of their review requests" ON public.review_request_recipients USING ((EXISTS ( SELECT 1
   FROM public.review_requests
  WHERE ((review_requests.id = review_request_recipients.review_request_id) AND (review_requests.user_id = auth.uid()))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM public.review_requests
  WHERE ((review_requests.id = review_request_recipients.review_request_id) AND (review_requests.user_id = auth.uid())))));


--
-- Name: deal_tags Users can manage tags in their deals; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can manage tags in their deals" ON public.deal_tags USING ((EXISTS ( SELECT 1
   FROM public.deals
  WHERE ((deals.id = deal_tags.deal_id) AND (deals.user_id = auth.uid()))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM public.deals
  WHERE ((deals.id = deal_tags.deal_id) AND (deals.user_id = auth.uid())))));


--
-- Name: clients Users can manage their own clients; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can manage their own clients" ON public.clients USING ((auth.uid() = user_id));


--
-- Name: companies Users can manage their own company; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can manage their own company" ON public.companies USING ((auth.uid() = user_id));


--
-- Name: deals Users can manage their own deals; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can manage their own deals" ON public.deals USING ((auth.uid() = user_id)) WITH CHECK ((auth.uid() = user_id));


--
-- Name: review_display_preferences Users can manage their own display preferences; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can manage their own display preferences" ON public.review_display_preferences USING ((auth.uid() = user_id)) WITH CHECK ((auth.uid() = user_id));


--
-- Name: invoices Users can manage their own invoices; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can manage their own invoices" ON public.invoices USING ((auth.uid() = user_id));


--
-- Name: review_mission_media Users can manage their own mission media; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can manage their own mission media" ON public.review_mission_media USING ((auth.uid() = user_id)) WITH CHECK ((auth.uid() = user_id));


--
-- Name: user_navigation_preferences Users can manage their own navigation preferences; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can manage their own navigation preferences" ON public.user_navigation_preferences USING ((auth.uid() = user_id));


--
-- Name: outbound_messages Users can manage their own outbound messages; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can manage their own outbound messages" ON public.outbound_messages USING ((auth.uid() = user_id)) WITH CHECK ((auth.uid() = user_id));


--
-- Name: quotes Users can manage their own quotes; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can manage their own quotes" ON public.quotes USING ((auth.uid() = user_id));


--
-- Name: review_collections Users can manage their own review collections; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can manage their own review collections" ON public.review_collections USING ((auth.uid() = user_id)) WITH CHECK ((auth.uid() = user_id));


--
-- Name: review_requests Users can manage their own review requests; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can manage their own review requests" ON public.review_requests USING ((auth.uid() = user_id)) WITH CHECK ((auth.uid() = user_id));


--
-- Name: reviews Users can manage their own reviews; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can manage their own reviews" ON public.reviews USING ((auth.uid() = user_id)) WITH CHECK ((auth.uid() = user_id));


--
-- Name: verifolio_ctas Users can read own CTAs; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can read own CTAs" ON public.verifolio_ctas FOR SELECT USING ((profile_id IN ( SELECT verifolio_profiles.id
   FROM public.verifolio_profiles
  WHERE (verifolio_profiles.user_id = auth.uid()))));


--
-- Name: verifolio_activity_medias Users can read own activity medias; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can read own activity medias" ON public.verifolio_activity_medias FOR SELECT USING ((activity_id IN ( SELECT va.id
   FROM (public.verifolio_activities va
     JOIN public.verifolio_profiles vp ON ((va.profile_id = vp.id)))
  WHERE (vp.user_id = auth.uid()))));


--
-- Name: verifolio_ctas Users can update own CTAs; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can update own CTAs" ON public.verifolio_ctas FOR UPDATE USING ((profile_id IN ( SELECT verifolio_profiles.id
   FROM public.verifolio_profiles
  WHERE (verifolio_profiles.user_id = auth.uid()))));


--
-- Name: verifolio_activity_medias Users can update own activity medias; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can update own activity medias" ON public.verifolio_activity_medias FOR UPDATE USING ((activity_id IN ( SELECT va.id
   FROM (public.verifolio_activities va
     JOIN public.verifolio_profiles vp ON ((va.profile_id = vp.id)))
  WHERE (vp.user_id = auth.uid()))));


--
-- Name: user_profiles Users can update own profile; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can update own profile" ON public.user_profiles FOR UPDATE USING ((auth.uid() = user_id));


--
-- Name: proposal_sections Users can update own proposal sections; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can update own proposal sections" ON public.proposal_sections FOR UPDATE USING ((EXISTS ( SELECT 1
   FROM public.proposals p
  WHERE ((p.id = proposal_sections.proposal_id) AND (p.owner_user_id = auth.uid()))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM public.proposals p
  WHERE ((p.id = proposal_sections.proposal_id) AND (p.owner_user_id = auth.uid())))));


--
-- Name: proposal_templates Users can update own proposal templates; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can update own proposal templates" ON public.proposal_templates FOR UPDATE USING ((owner_user_id = auth.uid())) WITH CHECK ((owner_user_id = auth.uid()));


--
-- Name: proposal_variables Users can update own proposal variables; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can update own proposal variables" ON public.proposal_variables FOR UPDATE USING ((EXISTS ( SELECT 1
   FROM public.proposals p
  WHERE ((p.id = proposal_variables.proposal_id) AND (p.owner_user_id = auth.uid()))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM public.proposals p
  WHERE ((p.id = proposal_variables.proposal_id) AND (p.owner_user_id = auth.uid())))));


--
-- Name: proposals Users can update own proposals; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can update own proposals" ON public.proposals FOR UPDATE USING ((owner_user_id = auth.uid())) WITH CHECK ((owner_user_id = auth.uid()));


--
-- Name: structure_templates Users can update own structure templates; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can update own structure templates" ON public.structure_templates FOR UPDATE USING (((owner_user_id = auth.uid()) AND (is_system = false)));


--
-- Name: proposal_template_sections Users can update own template sections; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can update own template sections" ON public.proposal_template_sections FOR UPDATE USING ((EXISTS ( SELECT 1
   FROM public.proposal_templates pt
  WHERE ((pt.id = proposal_template_sections.template_id) AND (pt.owner_user_id = auth.uid()))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM public.proposal_templates pt
  WHERE ((pt.id = proposal_template_sections.template_id) AND (pt.owner_user_id = auth.uid())))));


--
-- Name: proposal_templates Users can update own templates; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can update own templates" ON public.proposal_templates FOR UPDATE USING (((owner_user_id = auth.uid()) AND (is_system = false)));


--
-- Name: ai_suggestions Users can update their own AI suggestions; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can update their own AI suggestions" ON public.ai_suggestions FOR UPDATE USING ((auth.uid() = user_id));


--
-- Name: proposal_templates Users can view own or system templates; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can view own or system templates" ON public.proposal_templates FOR SELECT USING (((owner_user_id = auth.uid()) OR (is_system = true)));


--
-- Name: user_profiles Users can view own profile; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can view own profile" ON public.user_profiles FOR SELECT USING ((auth.uid() = user_id));


--
-- Name: proposal_comments Users can view own proposal comments; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can view own proposal comments" ON public.proposal_comments FOR SELECT USING ((EXISTS ( SELECT 1
   FROM public.proposals p
  WHERE ((p.id = proposal_comments.proposal_id) AND (p.owner_user_id = auth.uid())))));


--
-- Name: proposal_recipients Users can view own proposal recipients; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can view own proposal recipients" ON public.proposal_recipients FOR SELECT USING ((EXISTS ( SELECT 1
   FROM public.proposals p
  WHERE ((p.id = proposal_recipients.proposal_id) AND (p.owner_user_id = auth.uid())))));


--
-- Name: proposal_sections Users can view own proposal sections; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can view own proposal sections" ON public.proposal_sections FOR SELECT USING ((EXISTS ( SELECT 1
   FROM public.proposals p
  WHERE ((p.id = proposal_sections.proposal_id) AND (p.owner_user_id = auth.uid())))));


--
-- Name: proposal_templates Users can view own proposal templates; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can view own proposal templates" ON public.proposal_templates FOR SELECT USING ((owner_user_id = auth.uid()));


--
-- Name: proposal_variables Users can view own proposal variables; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can view own proposal variables" ON public.proposal_variables FOR SELECT USING ((EXISTS ( SELECT 1
   FROM public.proposals p
  WHERE ((p.id = proposal_variables.proposal_id) AND (p.owner_user_id = auth.uid())))));


--
-- Name: proposals Users can view own proposals; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can view own proposals" ON public.proposals FOR SELECT USING ((owner_user_id = auth.uid()));


--
-- Name: structure_templates Users can view own structure templates; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can view own structure templates" ON public.structure_templates FOR SELECT USING ((owner_user_id = auth.uid()));


--
-- Name: proposal_template_sections Users can view own template sections; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can view own template sections" ON public.proposal_template_sections FOR SELECT USING ((EXISTS ( SELECT 1
   FROM public.proposal_templates pt
  WHERE ((pt.id = proposal_template_sections.template_id) AND (pt.owner_user_id = auth.uid())))));


--
-- Name: structure_template_pages Users can view pages of accessible templates; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can view pages of accessible templates" ON public.structure_template_pages FOR SELECT USING ((EXISTS ( SELECT 1
   FROM public.structure_templates st
  WHERE ((st.id = structure_template_pages.template_id) AND ((st.is_system = true) OR (st.owner_user_id = auth.uid()))))));


--
-- Name: proposal_template_sections Users can view sections of own or system templates; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can view sections of own or system templates" ON public.proposal_template_sections FOR SELECT USING ((EXISTS ( SELECT 1
   FROM public.proposal_templates
  WHERE ((proposal_templates.id = proposal_template_sections.template_id) AND ((proposal_templates.owner_user_id = auth.uid()) OR (proposal_templates.is_system = true))))));


--
-- Name: ai_action_logs Users can view their own AI action logs; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can view their own AI action logs" ON public.ai_action_logs FOR SELECT USING ((auth.uid() = user_id));


--
-- Name: ai_suggestions Users can view their own AI suggestions; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can view their own AI suggestions" ON public.ai_suggestions FOR SELECT USING ((auth.uid() = user_id));


--
-- Name: activity_logs Users can view their own activity logs; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can view their own activity logs" ON public.activity_logs FOR SELECT USING ((auth.uid() = user_id));


--
-- Name: documents Users can view their own documents; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can view their own documents" ON public.documents FOR SELECT USING ((auth.uid() = user_id));


--
-- Name: activity_logs; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.activity_logs ENABLE ROW LEVEL SECURITY;

--
-- Name: ai_action_logs; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.ai_action_logs ENABLE ROW LEVEL SECURITY;

--
-- Name: ai_rules; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.ai_rules ENABLE ROW LEVEL SECURITY;

--
-- Name: ai_rules ai_rules_public_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ai_rules_public_read ON public.ai_rules FOR SELECT USING (true);


--
-- Name: ai_suggestions; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.ai_suggestions ENABLE ROW LEVEL SECURITY;

--
-- Name: ai_suggestions ai_suggestions_insert_user; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ai_suggestions_insert_user ON public.ai_suggestions FOR INSERT WITH CHECK ((auth.uid() = user_id));


--
-- Name: badge_definitions; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.badge_definitions ENABLE ROW LEVEL SECURITY;

--
-- Name: badge_definitions badge_definitions_public_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY badge_definitions_public_read ON public.badge_definitions FOR SELECT USING (true);


--
-- Name: badge_types; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.badge_types ENABLE ROW LEVEL SECURITY;

--
-- Name: badge_types badge_types_public_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY badge_types_public_read ON public.badge_types FOR SELECT USING (true);


--
-- Name: brief_questions; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.brief_questions ENABLE ROW LEVEL SECURITY;

--
-- Name: brief_questions brief_questions_owner; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY brief_questions_owner ON public.brief_questions USING ((EXISTS ( SELECT 1
   FROM public.briefs
  WHERE ((briefs.id = brief_questions.brief_id) AND (briefs.user_id = auth.uid())))));


--
-- Name: brief_responses; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.brief_responses ENABLE ROW LEVEL SECURITY;

--
-- Name: brief_responses brief_responses_owner; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY brief_responses_owner ON public.brief_responses USING ((EXISTS ( SELECT 1
   FROM (public.brief_questions
     JOIN public.briefs ON ((briefs.id = brief_questions.brief_id)))
  WHERE ((brief_questions.id = brief_responses.question_id) AND (briefs.user_id = auth.uid())))));


--
-- Name: brief_template_questions; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.brief_template_questions ENABLE ROW LEVEL SECURITY;

--
-- Name: brief_template_questions brief_template_questions_owner; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY brief_template_questions_owner ON public.brief_template_questions USING ((EXISTS ( SELECT 1
   FROM public.brief_templates
  WHERE ((brief_templates.id = brief_template_questions.template_id) AND (brief_templates.user_id = auth.uid())))));


--
-- Name: brief_templates; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.brief_templates ENABLE ROW LEVEL SECURITY;

--
-- Name: brief_templates brief_templates_owner; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY brief_templates_owner ON public.brief_templates USING ((user_id = auth.uid()));


--
-- Name: briefs; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.briefs ENABLE ROW LEVEL SECURITY;

--
-- Name: briefs briefs_owner; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY briefs_owner ON public.briefs USING ((user_id = auth.uid()));


--
-- Name: calendar_event_links; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.calendar_event_links ENABLE ROW LEVEL SECURITY;

--
-- Name: calendar_event_links calendar_links_owner; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY calendar_links_owner ON public.calendar_event_links USING ((user_id = auth.uid()));


--
-- Name: google_calendar_tokens calendar_tokens_owner; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY calendar_tokens_owner ON public.google_calendar_tokens USING ((user_id = auth.uid()));


--
-- Name: client_contacts; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.client_contacts ENABLE ROW LEVEL SECURITY;

--
-- Name: client_contacts client_contacts_user_isolation; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY client_contacts_user_isolation ON public.client_contacts USING ((EXISTS ( SELECT 1
   FROM public.contacts
  WHERE ((contacts.id = client_contacts.contact_id) AND (contacts.user_id = auth.uid())))));


--
-- Name: clients; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.clients ENABLE ROW LEVEL SECURITY;

--
-- Name: companies; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.companies ENABLE ROW LEVEL SECURITY;

--
-- Name: contacts; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.contacts ENABLE ROW LEVEL SECURITY;

--
-- Name: contacts contacts_user_isolation; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY contacts_user_isolation ON public.contacts USING ((auth.uid() = user_id));


--
-- Name: custom_field_values; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.custom_field_values ENABLE ROW LEVEL SECURITY;

--
-- Name: custom_field_values custom_field_values_user_isolation; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY custom_field_values_user_isolation ON public.custom_field_values USING ((auth.uid() = user_id));


--
-- Name: custom_fields; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.custom_fields ENABLE ROW LEVEL SECURITY;

--
-- Name: custom_fields custom_fields_user_isolation; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY custom_fields_user_isolation ON public.custom_fields USING ((auth.uid() = user_id));


--
-- Name: deal_badges; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.deal_badges ENABLE ROW LEVEL SECURITY;

--
-- Name: deal_contacts; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.deal_contacts ENABLE ROW LEVEL SECURITY;

--
-- Name: deal_documents; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.deal_documents ENABLE ROW LEVEL SECURITY;

--
-- Name: deal_tags; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.deal_tags ENABLE ROW LEVEL SECURITY;

--
-- Name: deals; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.deals ENABLE ROW LEVEL SECURITY;

--
-- Name: delivery_note_line_items; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.delivery_note_line_items ENABLE ROW LEVEL SECURITY;

--
-- Name: delivery_note_line_items delivery_note_line_items_user_policy; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY delivery_note_line_items_user_policy ON public.delivery_note_line_items USING ((EXISTS ( SELECT 1
   FROM public.delivery_notes
  WHERE ((delivery_notes.id = delivery_note_line_items.delivery_note_id) AND (delivery_notes.user_id = auth.uid())))));


--
-- Name: delivery_notes; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.delivery_notes ENABLE ROW LEVEL SECURITY;

--
-- Name: delivery_notes delivery_notes_user_policy; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY delivery_notes_user_policy ON public.delivery_notes USING ((auth.uid() = user_id));


--
-- Name: documents; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.documents ENABLE ROW LEVEL SECURITY;

--
-- Name: expense_categories; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.expense_categories ENABLE ROW LEVEL SECURITY;

--
-- Name: expenses; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.expenses ENABLE ROW LEVEL SECURITY;

--
-- Name: google_calendar_tokens; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.google_calendar_tokens ENABLE ROW LEVEL SECURITY;

--
-- Name: invoice_line_items; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.invoice_line_items ENABLE ROW LEVEL SECURITY;

--
-- Name: invoices; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.invoices ENABLE ROW LEVEL SECURITY;

--
-- Name: job_profile_variables; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.job_profile_variables ENABLE ROW LEVEL SECURITY;

--
-- Name: job_profile_variables job_profile_variables_read_all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY job_profile_variables_read_all ON public.job_profile_variables FOR SELECT USING (true);


--
-- Name: job_profiles; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.job_profiles ENABLE ROW LEVEL SECURITY;

--
-- Name: job_profiles job_profiles_read_all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY job_profiles_read_all ON public.job_profiles FOR SELECT USING (true);


--
-- Name: mission_badges; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.mission_badges ENABLE ROW LEVEL SECURITY;

--
-- Name: mission_badges mission_badges_user_policy; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY mission_badges_user_policy ON public.mission_badges USING ((EXISTS ( SELECT 1
   FROM public.missions
  WHERE ((missions.id = mission_badges.mission_id) AND (missions.user_id = auth.uid())))));


--
-- Name: mission_contacts; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.mission_contacts ENABLE ROW LEVEL SECURITY;

--
-- Name: mission_contacts mission_contacts_user_policy; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY mission_contacts_user_policy ON public.mission_contacts USING ((EXISTS ( SELECT 1
   FROM public.missions
  WHERE ((missions.id = mission_contacts.mission_id) AND (missions.user_id = auth.uid())))));


--
-- Name: mission_invoices; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.mission_invoices ENABLE ROW LEVEL SECURITY;

--
-- Name: mission_invoices mission_invoices_user_policy; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY mission_invoices_user_policy ON public.mission_invoices USING ((EXISTS ( SELECT 1
   FROM public.missions
  WHERE ((missions.id = mission_invoices.mission_id) AND (missions.user_id = auth.uid())))));


--
-- Name: mission_suppliers; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.mission_suppliers ENABLE ROW LEVEL SECURITY;

--
-- Name: mission_tags; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.mission_tags ENABLE ROW LEVEL SECURITY;

--
-- Name: mission_tags mission_tags_user_policy; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY mission_tags_user_policy ON public.mission_tags USING ((EXISTS ( SELECT 1
   FROM public.missions
  WHERE ((missions.id = mission_tags.mission_id) AND (missions.user_id = auth.uid())))));


--
-- Name: missions; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.missions ENABLE ROW LEVEL SECURITY;

--
-- Name: missions missions_user_policy; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY missions_user_policy ON public.missions USING ((auth.uid() = user_id)) WITH CHECK ((auth.uid() = user_id));


--
-- Name: note_links; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.note_links ENABLE ROW LEVEL SECURITY;

--
-- Name: note_links note_links_owner; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY note_links_owner ON public.note_links USING ((EXISTS ( SELECT 1
   FROM public.notes
  WHERE ((notes.id = note_links.note_id) AND (notes.user_id = auth.uid())))));


--
-- Name: notes; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.notes ENABLE ROW LEVEL SECURITY;

--
-- Name: notes notes_owner; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY notes_owner ON public.notes USING ((user_id = auth.uid()));


--
-- Name: number_sequences; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.number_sequences ENABLE ROW LEVEL SECURITY;

--
-- Name: number_sequences number_sequences_user_isolation; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY number_sequences_user_isolation ON public.number_sequences USING ((auth.uid() = user_id));


--
-- Name: outbound_messages; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.outbound_messages ENABLE ROW LEVEL SECURITY;

--
-- Name: payments; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;

--
-- Name: payments payments_user_policy; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY payments_user_policy ON public.payments USING ((user_id = auth.uid()));


--
-- Name: proposal_blocks; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.proposal_blocks ENABLE ROW LEVEL SECURITY;

--
-- Name: proposal_blocks proposal_blocks_delete_own; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY proposal_blocks_delete_own ON public.proposal_blocks FOR DELETE USING ((EXISTS ( SELECT 1
   FROM ((public.proposal_page_sections ps
     JOIN public.proposal_pages pg ON ((pg.id = ps.page_id)))
     JOIN public.proposals p ON ((p.id = pg.proposal_id)))
  WHERE ((ps.id = proposal_blocks.section_id) AND (p.owner_user_id = auth.uid())))));


--
-- Name: proposal_blocks proposal_blocks_insert_own; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY proposal_blocks_insert_own ON public.proposal_blocks FOR INSERT WITH CHECK ((EXISTS ( SELECT 1
   FROM ((public.proposal_page_sections ps
     JOIN public.proposal_pages pg ON ((pg.id = ps.page_id)))
     JOIN public.proposals p ON ((p.id = pg.proposal_id)))
  WHERE ((ps.id = proposal_blocks.section_id) AND (p.owner_user_id = auth.uid())))));


--
-- Name: proposal_blocks proposal_blocks_select_own; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY proposal_blocks_select_own ON public.proposal_blocks FOR SELECT USING ((EXISTS ( SELECT 1
   FROM ((public.proposal_page_sections ps
     JOIN public.proposal_pages pg ON ((pg.id = ps.page_id)))
     JOIN public.proposals p ON ((p.id = pg.proposal_id)))
  WHERE ((ps.id = proposal_blocks.section_id) AND (p.owner_user_id = auth.uid())))));


--
-- Name: proposal_blocks proposal_blocks_update_own; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY proposal_blocks_update_own ON public.proposal_blocks FOR UPDATE USING ((EXISTS ( SELECT 1
   FROM ((public.proposal_page_sections ps
     JOIN public.proposal_pages pg ON ((pg.id = ps.page_id)))
     JOIN public.proposals p ON ((p.id = pg.proposal_id)))
  WHERE ((ps.id = proposal_blocks.section_id) AND (p.owner_user_id = auth.uid())))));


--
-- Name: proposal_comments; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.proposal_comments ENABLE ROW LEVEL SECURITY;

--
-- Name: proposal_page_sections; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.proposal_page_sections ENABLE ROW LEVEL SECURITY;

--
-- Name: proposal_page_sections proposal_page_sections_delete_own; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY proposal_page_sections_delete_own ON public.proposal_page_sections FOR DELETE USING ((EXISTS ( SELECT 1
   FROM (public.proposal_pages pg
     JOIN public.proposals p ON ((p.id = pg.proposal_id)))
  WHERE ((pg.id = proposal_page_sections.page_id) AND (p.owner_user_id = auth.uid())))));


--
-- Name: proposal_page_sections proposal_page_sections_insert_own; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY proposal_page_sections_insert_own ON public.proposal_page_sections FOR INSERT WITH CHECK ((EXISTS ( SELECT 1
   FROM (public.proposal_pages pg
     JOIN public.proposals p ON ((p.id = pg.proposal_id)))
  WHERE ((pg.id = proposal_page_sections.page_id) AND (p.owner_user_id = auth.uid())))));


--
-- Name: proposal_page_sections proposal_page_sections_select_own; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY proposal_page_sections_select_own ON public.proposal_page_sections FOR SELECT USING ((EXISTS ( SELECT 1
   FROM (public.proposal_pages pg
     JOIN public.proposals p ON ((p.id = pg.proposal_id)))
  WHERE ((pg.id = proposal_page_sections.page_id) AND (p.owner_user_id = auth.uid())))));


--
-- Name: proposal_page_sections proposal_page_sections_update_own; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY proposal_page_sections_update_own ON public.proposal_page_sections FOR UPDATE USING ((EXISTS ( SELECT 1
   FROM (public.proposal_pages pg
     JOIN public.proposals p ON ((p.id = pg.proposal_id)))
  WHERE ((pg.id = proposal_page_sections.page_id) AND (p.owner_user_id = auth.uid())))));


--
-- Name: proposal_pages; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.proposal_pages ENABLE ROW LEVEL SECURITY;

--
-- Name: proposal_pages proposal_pages_delete_own; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY proposal_pages_delete_own ON public.proposal_pages FOR DELETE USING ((EXISTS ( SELECT 1
   FROM public.proposals p
  WHERE ((p.id = proposal_pages.proposal_id) AND (p.owner_user_id = auth.uid())))));


--
-- Name: proposal_pages proposal_pages_insert_own; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY proposal_pages_insert_own ON public.proposal_pages FOR INSERT WITH CHECK ((EXISTS ( SELECT 1
   FROM public.proposals p
  WHERE ((p.id = proposal_pages.proposal_id) AND (p.owner_user_id = auth.uid())))));


--
-- Name: proposal_pages proposal_pages_select_own; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY proposal_pages_select_own ON public.proposal_pages FOR SELECT USING ((EXISTS ( SELECT 1
   FROM public.proposals p
  WHERE ((p.id = proposal_pages.proposal_id) AND (p.owner_user_id = auth.uid())))));


--
-- Name: proposal_pages proposal_pages_update_own; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY proposal_pages_update_own ON public.proposal_pages FOR UPDATE USING ((EXISTS ( SELECT 1
   FROM public.proposals p
  WHERE ((p.id = proposal_pages.proposal_id) AND (p.owner_user_id = auth.uid())))));


--
-- Name: proposal_recipients; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.proposal_recipients ENABLE ROW LEVEL SECURITY;

--
-- Name: proposal_sections; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.proposal_sections ENABLE ROW LEVEL SECURITY;

--
-- Name: proposal_template_sections; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.proposal_template_sections ENABLE ROW LEVEL SECURITY;

--
-- Name: proposal_templates; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.proposal_templates ENABLE ROW LEVEL SECURITY;

--
-- Name: proposal_variables; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.proposal_variables ENABLE ROW LEVEL SECURITY;

--
-- Name: proposals; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.proposals ENABLE ROW LEVEL SECURITY;

--
-- Name: public_links; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.public_links ENABLE ROW LEVEL SECURITY;

--
-- Name: public_links public_links_owner_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY public_links_owner_delete ON public.public_links FOR DELETE USING ((user_id = auth.uid()));


--
-- Name: public_links public_links_owner_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY public_links_owner_insert ON public.public_links FOR INSERT WITH CHECK ((user_id = auth.uid()));


--
-- Name: public_links public_links_owner_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY public_links_owner_select ON public.public_links FOR SELECT USING ((user_id = auth.uid()));


--
-- Name: public_links public_links_owner_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY public_links_owner_update ON public.public_links FOR UPDATE USING ((user_id = auth.uid()));


--
-- Name: purchase_order_line_items; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.purchase_order_line_items ENABLE ROW LEVEL SECURITY;

--
-- Name: purchase_order_line_items purchase_order_line_items_user_policy; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY purchase_order_line_items_user_policy ON public.purchase_order_line_items USING ((EXISTS ( SELECT 1
   FROM public.purchase_orders
  WHERE ((purchase_orders.id = purchase_order_line_items.purchase_order_id) AND (purchase_orders.user_id = auth.uid())))));


--
-- Name: purchase_orders; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.purchase_orders ENABLE ROW LEVEL SECURITY;

--
-- Name: quote_line_items; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.quote_line_items ENABLE ROW LEVEL SECURITY;

--
-- Name: quotes; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.quotes ENABLE ROW LEVEL SECURITY;

--
-- Name: review_collection_items; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.review_collection_items ENABLE ROW LEVEL SECURITY;

--
-- Name: review_collections; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.review_collections ENABLE ROW LEVEL SECURITY;

--
-- Name: review_display_preferences; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.review_display_preferences ENABLE ROW LEVEL SECURITY;

--
-- Name: review_mission_media; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.review_mission_media ENABLE ROW LEVEL SECURITY;

--
-- Name: review_request_recipients; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.review_request_recipients ENABLE ROW LEVEL SECURITY;

--
-- Name: review_requests; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.review_requests ENABLE ROW LEVEL SECURITY;

--
-- Name: review_templates; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.review_templates ENABLE ROW LEVEL SECURITY;

--
-- Name: review_templates review_templates_user_isolation; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY review_templates_user_isolation ON public.review_templates USING ((auth.uid() = user_id));


--
-- Name: reviews; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.reviews ENABLE ROW LEVEL SECURITY;

--
-- Name: structure_template_pages; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.structure_template_pages ENABLE ROW LEVEL SECURITY;

--
-- Name: structure_templates; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.structure_templates ENABLE ROW LEVEL SECURITY;

--
-- Name: subscriptions; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;

--
-- Name: subscriptions subscriptions_user_policy; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY subscriptions_user_policy ON public.subscriptions USING ((user_id = auth.uid()));


--
-- Name: supplier_consultations; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.supplier_consultations ENABLE ROW LEVEL SECURITY;

--
-- Name: supplier_delivery_notes; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.supplier_delivery_notes ENABLE ROW LEVEL SECURITY;

--
-- Name: supplier_invoices; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.supplier_invoices ENABLE ROW LEVEL SECURITY;

--
-- Name: supplier_quotes; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.supplier_quotes ENABLE ROW LEVEL SECURITY;

--
-- Name: tag_colors; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.tag_colors ENABLE ROW LEVEL SECURITY;

--
-- Name: tag_colors tag_colors_public_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY tag_colors_public_read ON public.tag_colors FOR SELECT USING (true);


--
-- Name: task_badges; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.task_badges ENABLE ROW LEVEL SECURITY;

--
-- Name: task_badges task_badges_user_policy; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY task_badges_user_policy ON public.task_badges USING ((EXISTS ( SELECT 1
   FROM public.tasks
  WHERE ((tasks.id = task_badges.task_id) AND (tasks.user_id = auth.uid())))));


--
-- Name: task_template_items; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.task_template_items ENABLE ROW LEVEL SECURITY;

--
-- Name: task_template_items task_template_items_user_policy; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY task_template_items_user_policy ON public.task_template_items USING ((template_id IN ( SELECT task_templates.id
   FROM public.task_templates
  WHERE (task_templates.user_id = auth.uid()))));


--
-- Name: task_templates; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.task_templates ENABLE ROW LEVEL SECURITY;

--
-- Name: task_templates task_templates_user_policy; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY task_templates_user_policy ON public.task_templates USING ((user_id = auth.uid()));


--
-- Name: tasks; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.tasks ENABLE ROW LEVEL SECURITY;

--
-- Name: tasks tasks_user_policy; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY tasks_user_policy ON public.tasks USING ((auth.uid() = user_id));


--
-- Name: template_blocks; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.template_blocks ENABLE ROW LEVEL SECURITY;

--
-- Name: template_blocks template_blocks_user_isolation; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY template_blocks_user_isolation ON public.template_blocks USING ((EXISTS ( SELECT 1
   FROM public.templates
  WHERE ((templates.id = template_blocks.template_id) AND (templates.user_id = auth.uid())))));


--
-- Name: templates; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.templates ENABLE ROW LEVEL SECURITY;

--
-- Name: templates templates_user_isolation; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY templates_user_isolation ON public.templates USING ((auth.uid() = user_id));


--
-- Name: tracking_events; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.tracking_events ENABLE ROW LEVEL SECURITY;

--
-- Name: tracking_events tracking_events_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY tracking_events_insert ON public.tracking_events FOR INSERT WITH CHECK (((auth.uid() = user_id) OR ((public_link_id IS NOT NULL) AND (EXISTS ( SELECT 1
   FROM public.public_links
  WHERE ((public_links.id = tracking_events.public_link_id) AND (public_links.user_id = tracking_events.user_id)))))));


--
-- Name: tracking_events tracking_events_owner_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY tracking_events_owner_select ON public.tracking_events FOR SELECT USING ((user_id = auth.uid()));


--
-- Name: user_activities; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.user_activities ENABLE ROW LEVEL SECURITY;

--
-- Name: user_activities user_activities_delete_own; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY user_activities_delete_own ON public.user_activities FOR DELETE USING ((auth.uid() = user_id));


--
-- Name: user_activities user_activities_insert_own; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY user_activities_insert_own ON public.user_activities FOR INSERT WITH CHECK ((auth.uid() = user_id));


--
-- Name: user_activities user_activities_select_own; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY user_activities_select_own ON public.user_activities FOR SELECT USING ((auth.uid() = user_id));


--
-- Name: user_activities user_activities_update_own; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY user_activities_update_own ON public.user_activities FOR UPDATE USING ((auth.uid() = user_id));


--
-- Name: user_activity_variables; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.user_activity_variables ENABLE ROW LEVEL SECURITY;

--
-- Name: user_activity_variables user_activity_variables_delete_own; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY user_activity_variables_delete_own ON public.user_activity_variables FOR DELETE USING ((auth.uid() = user_id));


--
-- Name: user_activity_variables user_activity_variables_insert_own; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY user_activity_variables_insert_own ON public.user_activity_variables FOR INSERT WITH CHECK ((auth.uid() = user_id));


--
-- Name: user_activity_variables user_activity_variables_select_own; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY user_activity_variables_select_own ON public.user_activity_variables FOR SELECT USING ((auth.uid() = user_id));


--
-- Name: user_activity_variables user_activity_variables_update_own; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY user_activity_variables_update_own ON public.user_activity_variables FOR UPDATE USING ((auth.uid() = user_id));


--
-- Name: user_navigation_preferences; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.user_navigation_preferences ENABLE ROW LEVEL SECURITY;

--
-- Name: user_profiles; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.user_profiles ENABLE ROW LEVEL SECURITY;

--
-- Name: user_tag_library; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.user_tag_library ENABLE ROW LEVEL SECURITY;

--
-- Name: user_tag_library user_tag_library_user_policy; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY user_tag_library_user_policy ON public.user_tag_library USING ((auth.uid() = user_id));


--
-- Name: verifolio_activities; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.verifolio_activities ENABLE ROW LEVEL SECURITY;

--
-- Name: verifolio_activities verifolio_activities_owner_all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY verifolio_activities_owner_all ON public.verifolio_activities USING ((auth.uid() = user_id)) WITH CHECK ((auth.uid() = user_id));


--
-- Name: verifolio_activities verifolio_activities_public_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY verifolio_activities_public_read ON public.verifolio_activities FOR SELECT USING ((EXISTS ( SELECT 1
   FROM public.verifolio_profiles
  WHERE ((verifolio_profiles.id = verifolio_activities.profile_id) AND (verifolio_profiles.is_published = true)))));


--
-- Name: verifolio_activity_medias; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.verifolio_activity_medias ENABLE ROW LEVEL SECURITY;

--
-- Name: verifolio_ctas; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.verifolio_ctas ENABLE ROW LEVEL SECURITY;

--
-- Name: verifolio_profiles; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.verifolio_profiles ENABLE ROW LEVEL SECURITY;

--
-- Name: verifolio_profiles verifolio_profiles_owner_all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY verifolio_profiles_owner_all ON public.verifolio_profiles USING ((auth.uid() = user_id)) WITH CHECK ((auth.uid() = user_id));


--
-- Name: verifolio_profiles verifolio_profiles_public_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY verifolio_profiles_public_read ON public.verifolio_profiles FOR SELECT USING ((is_published = true));


--
-- Name: verifolio_review_selections; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.verifolio_review_selections ENABLE ROW LEVEL SECURITY;

--
-- Name: verifolio_review_selections verifolio_review_selections_owner_all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY verifolio_review_selections_owner_all ON public.verifolio_review_selections USING ((EXISTS ( SELECT 1
   FROM public.verifolio_profiles
  WHERE ((verifolio_profiles.id = verifolio_review_selections.profile_id) AND (verifolio_profiles.user_id = auth.uid()))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM public.verifolio_profiles
  WHERE ((verifolio_profiles.id = verifolio_review_selections.profile_id) AND (verifolio_profiles.user_id = auth.uid())))));


--
-- Name: verifolio_review_selections verifolio_review_selections_public_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY verifolio_review_selections_public_read ON public.verifolio_review_selections FOR SELECT USING ((EXISTS ( SELECT 1
   FROM public.verifolio_profiles
  WHERE ((verifolio_profiles.id = verifolio_review_selections.profile_id) AND (verifolio_profiles.is_published = true)))));


--
-- Name: TABLE tasks; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.tasks TO anon;
GRANT ALL ON TABLE public.tasks TO authenticated;
GRANT ALL ON TABLE public.tasks TO service_role;


--
-- Name: FUNCTION apply_task_template(p_template_id uuid, p_entity_type text, p_entity_id uuid, p_reference_date date, p_user_id uuid); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.apply_task_template(p_template_id uuid, p_entity_type text, p_entity_id uuid, p_reference_date date, p_user_id uuid) TO anon;
GRANT ALL ON FUNCTION public.apply_task_template(p_template_id uuid, p_entity_type text, p_entity_id uuid, p_reference_date date, p_user_id uuid) TO authenticated;
GRANT ALL ON FUNCTION public.apply_task_template(p_template_id uuid, p_entity_type text, p_entity_id uuid, p_reference_date date, p_user_id uuid) TO service_role;


--
-- Name: FUNCTION associate_payment_to_invoice(p_payment_id uuid, p_invoice_id uuid, p_amount numeric); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.associate_payment_to_invoice(p_payment_id uuid, p_invoice_id uuid, p_amount numeric) TO anon;
GRANT ALL ON FUNCTION public.associate_payment_to_invoice(p_payment_id uuid, p_invoice_id uuid, p_amount numeric) TO authenticated;
GRANT ALL ON FUNCTION public.associate_payment_to_invoice(p_payment_id uuid, p_invoice_id uuid, p_amount numeric) TO service_role;


--
-- Name: FUNCTION associate_payment_to_supplier_invoice(p_payment_id uuid, p_supplier_invoice_id uuid, p_amount numeric); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.associate_payment_to_supplier_invoice(p_payment_id uuid, p_supplier_invoice_id uuid, p_amount numeric) TO anon;
GRANT ALL ON FUNCTION public.associate_payment_to_supplier_invoice(p_payment_id uuid, p_supplier_invoice_id uuid, p_amount numeric) TO authenticated;
GRANT ALL ON FUNCTION public.associate_payment_to_supplier_invoice(p_payment_id uuid, p_supplier_invoice_id uuid, p_amount numeric) TO service_role;


--
-- Name: FUNCTION auto_complete_subscription_payments(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.auto_complete_subscription_payments() TO anon;
GRANT ALL ON FUNCTION public.auto_complete_subscription_payments() TO authenticated;
GRANT ALL ON FUNCTION public.auto_complete_subscription_payments() TO service_role;


--
-- Name: FUNCTION auto_complete_task_mission_invoiced(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.auto_complete_task_mission_invoiced() TO anon;
GRANT ALL ON FUNCTION public.auto_complete_task_mission_invoiced() TO authenticated;
GRANT ALL ON FUNCTION public.auto_complete_task_mission_invoiced() TO service_role;


--
-- Name: FUNCTION auto_fill_mission_id_review(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.auto_fill_mission_id_review() TO anon;
GRANT ALL ON FUNCTION public.auto_fill_mission_id_review() TO authenticated;
GRANT ALL ON FUNCTION public.auto_fill_mission_id_review() TO service_role;


--
-- Name: FUNCTION auto_fill_mission_id_review_request(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.auto_fill_mission_id_review_request() TO anon;
GRANT ALL ON FUNCTION public.auto_fill_mission_id_review_request() TO authenticated;
GRANT ALL ON FUNCTION public.auto_fill_mission_id_review_request() TO service_role;


--
-- Name: FUNCTION auto_link_proposal_to_deal(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.auto_link_proposal_to_deal() TO anon;
GRANT ALL ON FUNCTION public.auto_link_proposal_to_deal() TO authenticated;
GRANT ALL ON FUNCTION public.auto_link_proposal_to_deal() TO service_role;


--
-- Name: FUNCTION auto_link_quote_to_deal(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.auto_link_quote_to_deal() TO anon;
GRANT ALL ON FUNCTION public.auto_link_quote_to_deal() TO authenticated;
GRANT ALL ON FUNCTION public.auto_link_quote_to_deal() TO service_role;


--
-- Name: FUNCTION auto_set_default_activity(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.auto_set_default_activity() TO anon;
GRANT ALL ON FUNCTION public.auto_set_default_activity() TO authenticated;
GRANT ALL ON FUNCTION public.auto_set_default_activity() TO service_role;


--
-- Name: FUNCTION calculate_next_due_date(p_date date, p_frequency text, p_frequency_days integer); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.calculate_next_due_date(p_date date, p_frequency text, p_frequency_days integer) TO anon;
GRANT ALL ON FUNCTION public.calculate_next_due_date(p_date date, p_frequency text, p_frequency_days integer) TO authenticated;
GRANT ALL ON FUNCTION public.calculate_next_due_date(p_date date, p_frequency text, p_frequency_days integer) TO service_role;


--
-- Name: FUNCTION check_deal_late_badge(p_deal_id uuid); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.check_deal_late_badge(p_deal_id uuid) TO anon;
GRANT ALL ON FUNCTION public.check_deal_late_badge(p_deal_id uuid) TO authenticated;
GRANT ALL ON FUNCTION public.check_deal_late_badge(p_deal_id uuid) TO service_role;


--
-- Name: FUNCTION check_invoice_has_mission(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.check_invoice_has_mission() TO anon;
GRANT ALL ON FUNCTION public.check_invoice_has_mission() TO authenticated;
GRANT ALL ON FUNCTION public.check_invoice_has_mission() TO service_role;


--
-- Name: FUNCTION check_max_activity_variables(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.check_max_activity_variables() TO anon;
GRANT ALL ON FUNCTION public.check_max_activity_variables() TO authenticated;
GRANT ALL ON FUNCTION public.check_max_activity_variables() TO service_role;


--
-- Name: FUNCTION check_max_user_activities(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.check_max_user_activities() TO anon;
GRANT ALL ON FUNCTION public.check_max_user_activities() TO authenticated;
GRANT ALL ON FUNCTION public.check_max_user_activities() TO service_role;


--
-- Name: FUNCTION check_max_variables_per_profile(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.check_max_variables_per_profile() TO anon;
GRANT ALL ON FUNCTION public.check_max_variables_per_profile() TO authenticated;
GRANT ALL ON FUNCTION public.check_max_variables_per_profile() TO service_role;


--
-- Name: FUNCTION check_mission_payment_status(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.check_mission_payment_status() TO anon;
GRANT ALL ON FUNCTION public.check_mission_payment_status() TO authenticated;
GRANT ALL ON FUNCTION public.check_mission_payment_status() TO service_role;


--
-- Name: FUNCTION complete_subscription_payment(p_payment_id uuid); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.complete_subscription_payment(p_payment_id uuid) TO anon;
GRANT ALL ON FUNCTION public.complete_subscription_payment(p_payment_id uuid) TO authenticated;
GRANT ALL ON FUNCTION public.complete_subscription_payment(p_payment_id uuid) TO service_role;


--
-- Name: FUNCTION copy_seed_variables_to_activity(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.copy_seed_variables_to_activity() TO anon;
GRANT ALL ON FUNCTION public.copy_seed_variables_to_activity() TO authenticated;
GRANT ALL ON FUNCTION public.copy_seed_variables_to_activity() TO service_role;


--
-- Name: FUNCTION create_ai_suggestion(p_user_id uuid, p_type text, p_priority text, p_title text, p_description text, p_entity_type text, p_entity_id uuid, p_suggested_action jsonb, p_context jsonb); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.create_ai_suggestion(p_user_id uuid, p_type text, p_priority text, p_title text, p_description text, p_entity_type text, p_entity_id uuid, p_suggested_action jsonb, p_context jsonb) TO anon;
GRANT ALL ON FUNCTION public.create_ai_suggestion(p_user_id uuid, p_type text, p_priority text, p_title text, p_description text, p_entity_type text, p_entity_id uuid, p_suggested_action jsonb, p_context jsonb) TO authenticated;
GRANT ALL ON FUNCTION public.create_ai_suggestion(p_user_id uuid, p_type text, p_priority text, p_title text, p_description text, p_entity_type text, p_entity_id uuid, p_suggested_action jsonb, p_context jsonb) TO service_role;


--
-- Name: FUNCTION create_default_proposal_page(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.create_default_proposal_page() TO anon;
GRANT ALL ON FUNCTION public.create_default_proposal_page() TO authenticated;
GRANT ALL ON FUNCTION public.create_default_proposal_page() TO service_role;


--
-- Name: FUNCTION create_system_task(p_user_id uuid, p_title text, p_description text, p_entity_type text, p_entity_id uuid, p_due_date date); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.create_system_task(p_user_id uuid, p_title text, p_description text, p_entity_type text, p_entity_id uuid, p_due_date date) TO anon;
GRANT ALL ON FUNCTION public.create_system_task(p_user_id uuid, p_title text, p_description text, p_entity_type text, p_entity_id uuid, p_due_date date) TO authenticated;
GRANT ALL ON FUNCTION public.create_system_task(p_user_id uuid, p_title text, p_description text, p_entity_type text, p_entity_id uuid, p_due_date date) TO service_role;


--
-- Name: FUNCTION days_between(p_start_date timestamp with time zone, p_end_date timestamp with time zone); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.days_between(p_start_date timestamp with time zone, p_end_date timestamp with time zone) TO anon;
GRANT ALL ON FUNCTION public.days_between(p_start_date timestamp with time zone, p_end_date timestamp with time zone) TO authenticated;
GRANT ALL ON FUNCTION public.days_between(p_start_date timestamp with time zone, p_end_date timestamp with time zone) TO service_role;


--
-- Name: FUNCTION deal_has_quote(p_deal_id uuid); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.deal_has_quote(p_deal_id uuid) TO anon;
GRANT ALL ON FUNCTION public.deal_has_quote(p_deal_id uuid) TO authenticated;
GRANT ALL ON FUNCTION public.deal_has_quote(p_deal_id uuid) TO service_role;


--
-- Name: FUNCTION deal_is_late(p_deal_id uuid); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.deal_is_late(p_deal_id uuid) TO anon;
GRANT ALL ON FUNCTION public.deal_is_late(p_deal_id uuid) TO authenticated;
GRANT ALL ON FUNCTION public.deal_is_late(p_deal_id uuid) TO service_role;


--
-- Name: FUNCTION detect_invoice_reminder_suggestions(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.detect_invoice_reminder_suggestions() TO anon;
GRANT ALL ON FUNCTION public.detect_invoice_reminder_suggestions() TO authenticated;
GRANT ALL ON FUNCTION public.detect_invoice_reminder_suggestions() TO service_role;


--
-- Name: FUNCTION detect_invoice_suggestions(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.detect_invoice_suggestions() TO anon;
GRANT ALL ON FUNCTION public.detect_invoice_suggestions() TO authenticated;
GRANT ALL ON FUNCTION public.detect_invoice_suggestions() TO service_role;


--
-- Name: FUNCTION detect_review_request_suggestions(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.detect_review_request_suggestions() TO anon;
GRANT ALL ON FUNCTION public.detect_review_request_suggestions() TO authenticated;
GRANT ALL ON FUNCTION public.detect_review_request_suggestions() TO service_role;


--
-- Name: FUNCTION detect_urgent_deal_suggestions(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.detect_urgent_deal_suggestions() TO anon;
GRANT ALL ON FUNCTION public.detect_urgent_deal_suggestions() TO authenticated;
GRANT ALL ON FUNCTION public.detect_urgent_deal_suggestions() TO service_role;


--
-- Name: FUNCTION dissociate_payment_from_invoice(p_payment_id uuid); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.dissociate_payment_from_invoice(p_payment_id uuid) TO anon;
GRANT ALL ON FUNCTION public.dissociate_payment_from_invoice(p_payment_id uuid) TO authenticated;
GRANT ALL ON FUNCTION public.dissociate_payment_from_invoice(p_payment_id uuid) TO service_role;


--
-- Name: FUNCTION ensure_single_default_review_template(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.ensure_single_default_review_template() TO anon;
GRANT ALL ON FUNCTION public.ensure_single_default_review_template() TO authenticated;
GRANT ALL ON FUNCTION public.ensure_single_default_review_template() TO service_role;


--
-- Name: FUNCTION generate_bl_number(p_user_id uuid); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.generate_bl_number(p_user_id uuid) TO anon;
GRANT ALL ON FUNCTION public.generate_bl_number(p_user_id uuid) TO authenticated;
GRANT ALL ON FUNCTION public.generate_bl_number(p_user_id uuid) TO service_role;


--
-- Name: FUNCTION generate_document_number(p_prefix text, p_year integer); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.generate_document_number(p_prefix text, p_year integer) TO anon;
GRANT ALL ON FUNCTION public.generate_document_number(p_prefix text, p_year integer) TO authenticated;
GRANT ALL ON FUNCTION public.generate_document_number(p_prefix text, p_year integer) TO service_role;


--
-- Name: FUNCTION generate_po_number(p_user_id uuid); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.generate_po_number(p_user_id uuid) TO anon;
GRANT ALL ON FUNCTION public.generate_po_number(p_user_id uuid) TO authenticated;
GRANT ALL ON FUNCTION public.generate_po_number(p_user_id uuid) TO service_role;


--
-- Name: FUNCTION generate_public_token(length integer); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.generate_public_token(length integer) TO anon;
GRANT ALL ON FUNCTION public.generate_public_token(length integer) TO authenticated;
GRANT ALL ON FUNCTION public.generate_public_token(length integer) TO service_role;


--
-- Name: FUNCTION generate_review_token(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.generate_review_token() TO anon;
GRANT ALL ON FUNCTION public.generate_review_token() TO authenticated;
GRANT ALL ON FUNCTION public.generate_review_token() TO service_role;


--
-- Name: FUNCTION generate_subscription_payments(p_user_id uuid); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.generate_subscription_payments(p_user_id uuid) TO anon;
GRANT ALL ON FUNCTION public.generate_subscription_payments(p_user_id uuid) TO authenticated;
GRANT ALL ON FUNCTION public.generate_subscription_payments(p_user_id uuid) TO service_role;


--
-- Name: FUNCTION generate_verifolio_slug(base_name text); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.generate_verifolio_slug(base_name text) TO anon;
GRANT ALL ON FUNCTION public.generate_verifolio_slug(base_name text) TO authenticated;
GRANT ALL ON FUNCTION public.generate_verifolio_slug(base_name text) TO service_role;


--
-- Name: FUNCTION get_mission_suppliers(p_mission_id uuid); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.get_mission_suppliers(p_mission_id uuid) TO anon;
GRANT ALL ON FUNCTION public.get_mission_suppliers(p_mission_id uuid) TO authenticated;
GRANT ALL ON FUNCTION public.get_mission_suppliers(p_mission_id uuid) TO service_role;


--
-- Name: FUNCTION get_mission_tags_for_invoice(p_invoice_id uuid); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.get_mission_tags_for_invoice(p_invoice_id uuid) TO anon;
GRANT ALL ON FUNCTION public.get_mission_tags_for_invoice(p_invoice_id uuid) TO authenticated;
GRANT ALL ON FUNCTION public.get_mission_tags_for_invoice(p_invoice_id uuid) TO service_role;


--
-- Name: FUNCTION get_subscriptions_summary(p_user_id uuid); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.get_subscriptions_summary(p_user_id uuid) TO anon;
GRANT ALL ON FUNCTION public.get_subscriptions_summary(p_user_id uuid) TO authenticated;
GRANT ALL ON FUNCTION public.get_subscriptions_summary(p_user_id uuid) TO service_role;


--
-- Name: FUNCTION get_treasury_kpis(p_user_id uuid, p_from_date date, p_to_date date); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.get_treasury_kpis(p_user_id uuid, p_from_date date, p_to_date date) TO anon;
GRANT ALL ON FUNCTION public.get_treasury_kpis(p_user_id uuid, p_from_date date, p_to_date date) TO authenticated;
GRANT ALL ON FUNCTION public.get_treasury_kpis(p_user_id uuid, p_from_date date, p_to_date date) TO service_role;


--
-- Name: FUNCTION initialize_user_navigation_preferences(p_user_id uuid); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.initialize_user_navigation_preferences(p_user_id uuid) TO anon;
GRANT ALL ON FUNCTION public.initialize_user_navigation_preferences(p_user_id uuid) TO authenticated;
GRANT ALL ON FUNCTION public.initialize_user_navigation_preferences(p_user_id uuid) TO service_role;


--
-- Name: FUNCTION is_future_date(p_date timestamp with time zone); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.is_future_date(p_date timestamp with time zone) TO anon;
GRANT ALL ON FUNCTION public.is_future_date(p_date timestamp with time zone) TO authenticated;
GRANT ALL ON FUNCTION public.is_future_date(p_date timestamp with time zone) TO service_role;


--
-- Name: FUNCTION is_past_date(p_date timestamp with time zone); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.is_past_date(p_date timestamp with time zone) TO anon;
GRANT ALL ON FUNCTION public.is_past_date(p_date timestamp with time zone) TO authenticated;
GRANT ALL ON FUNCTION public.is_past_date(p_date timestamp with time zone) TO service_role;


--
-- Name: FUNCTION is_valid_email(p_email text); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.is_valid_email(p_email text) TO anon;
GRANT ALL ON FUNCTION public.is_valid_email(p_email text) TO authenticated;
GRANT ALL ON FUNCTION public.is_valid_email(p_email text) TO service_role;


--
-- Name: FUNCTION mission_can_be_displayed_on_verifolio(p_mission_id uuid); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.mission_can_be_displayed_on_verifolio(p_mission_id uuid) TO anon;
GRANT ALL ON FUNCTION public.mission_can_be_displayed_on_verifolio(p_mission_id uuid) TO authenticated;
GRANT ALL ON FUNCTION public.mission_can_be_displayed_on_verifolio(p_mission_id uuid) TO service_role;


--
-- Name: FUNCTION next_sequence(p_user_id uuid, p_doc_type text, p_period_key text, p_prefix_key text); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.next_sequence(p_user_id uuid, p_doc_type text, p_period_key text, p_prefix_key text) TO anon;
GRANT ALL ON FUNCTION public.next_sequence(p_user_id uuid, p_doc_type text, p_period_key text, p_prefix_key text) TO authenticated;
GRANT ALL ON FUNCTION public.next_sequence(p_user_id uuid, p_doc_type text, p_period_key text, p_prefix_key text) TO service_role;


--
-- Name: FUNCTION prevent_manual_automatic_badge(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.prevent_manual_automatic_badge() TO anon;
GRANT ALL ON FUNCTION public.prevent_manual_automatic_badge() TO authenticated;
GRANT ALL ON FUNCTION public.prevent_manual_automatic_badge() TO service_role;


--
-- Name: FUNCTION reassign_default_on_delete(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.reassign_default_on_delete() TO anon;
GRANT ALL ON FUNCTION public.reassign_default_on_delete() TO authenticated;
GRANT ALL ON FUNCTION public.reassign_default_on_delete() TO service_role;


--
-- Name: FUNCTION reorder_navigation_tabs(p_user_id uuid, p_tab_orders jsonb); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.reorder_navigation_tabs(p_user_id uuid, p_tab_orders jsonb) TO anon;
GRANT ALL ON FUNCTION public.reorder_navigation_tabs(p_user_id uuid, p_tab_orders jsonb) TO authenticated;
GRANT ALL ON FUNCTION public.reorder_navigation_tabs(p_user_id uuid, p_tab_orders jsonb) TO service_role;


--
-- Name: FUNCTION set_payment_client_from_invoice(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.set_payment_client_from_invoice() TO anon;
GRANT ALL ON FUNCTION public.set_payment_client_from_invoice() TO authenticated;
GRANT ALL ON FUNCTION public.set_payment_client_from_invoice() TO service_role;


--
-- Name: FUNCTION set_payment_supplier_from_invoice(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.set_payment_supplier_from_invoice() TO anon;
GRANT ALL ON FUNCTION public.set_payment_supplier_from_invoice() TO authenticated;
GRANT ALL ON FUNCTION public.set_payment_supplier_from_invoice() TO service_role;


--
-- Name: FUNCTION should_have_urgent_badge(entity_type text, entity_id uuid); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.should_have_urgent_badge(entity_type text, entity_id uuid) TO anon;
GRANT ALL ON FUNCTION public.should_have_urgent_badge(entity_type text, entity_id uuid) TO authenticated;
GRANT ALL ON FUNCTION public.should_have_urgent_badge(entity_type text, entity_id uuid) TO service_role;


--
-- Name: FUNCTION slugify(p_text text); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.slugify(p_text text) TO anon;
GRANT ALL ON FUNCTION public.slugify(p_text text) TO authenticated;
GRANT ALL ON FUNCTION public.slugify(p_text text) TO service_role;


--
-- Name: FUNCTION sync_deal_late_badge(p_deal_id uuid); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.sync_deal_late_badge(p_deal_id uuid) TO anon;
GRANT ALL ON FUNCTION public.sync_deal_late_badge(p_deal_id uuid) TO authenticated;
GRANT ALL ON FUNCTION public.sync_deal_late_badge(p_deal_id uuid) TO service_role;


--
-- Name: FUNCTION sync_task_overdue_badge(p_task_id uuid); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.sync_task_overdue_badge(p_task_id uuid) TO anon;
GRANT ALL ON FUNCTION public.sync_task_overdue_badge(p_task_id uuid) TO authenticated;
GRANT ALL ON FUNCTION public.sync_task_overdue_badge(p_task_id uuid) TO service_role;


--
-- Name: FUNCTION task_is_overdue(p_task_id uuid); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.task_is_overdue(p_task_id uuid) TO anon;
GRANT ALL ON FUNCTION public.task_is_overdue(p_task_id uuid) TO authenticated;
GRANT ALL ON FUNCTION public.task_is_overdue(p_task_id uuid) TO service_role;


--
-- Name: FUNCTION toggle_navigation_tab_visibility(p_user_id uuid, p_tab_key text, p_is_visible boolean); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.toggle_navigation_tab_visibility(p_user_id uuid, p_tab_key text, p_is_visible boolean) TO anon;
GRANT ALL ON FUNCTION public.toggle_navigation_tab_visibility(p_user_id uuid, p_tab_key text, p_is_visible boolean) TO authenticated;
GRANT ALL ON FUNCTION public.toggle_navigation_tab_visibility(p_user_id uuid, p_tab_key text, p_is_visible boolean) TO service_role;


--
-- Name: FUNCTION trigger_sync_deal_late_badge_from_invoice(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.trigger_sync_deal_late_badge_from_invoice() TO anon;
GRANT ALL ON FUNCTION public.trigger_sync_deal_late_badge_from_invoice() TO authenticated;
GRANT ALL ON FUNCTION public.trigger_sync_deal_late_badge_from_invoice() TO service_role;


--
-- Name: FUNCTION trigger_sync_deal_late_badge_from_mission(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.trigger_sync_deal_late_badge_from_mission() TO anon;
GRANT ALL ON FUNCTION public.trigger_sync_deal_late_badge_from_mission() TO authenticated;
GRANT ALL ON FUNCTION public.trigger_sync_deal_late_badge_from_mission() TO service_role;


--
-- Name: FUNCTION trigger_sync_deal_late_badge_from_task(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.trigger_sync_deal_late_badge_from_task() TO anon;
GRANT ALL ON FUNCTION public.trigger_sync_deal_late_badge_from_task() TO authenticated;
GRANT ALL ON FUNCTION public.trigger_sync_deal_late_badge_from_task() TO service_role;


--
-- Name: FUNCTION trigger_sync_task_overdue_badge(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.trigger_sync_task_overdue_badge() TO anon;
GRANT ALL ON FUNCTION public.trigger_sync_task_overdue_badge() TO authenticated;
GRANT ALL ON FUNCTION public.trigger_sync_task_overdue_badge() TO service_role;


--
-- Name: FUNCTION trigger_task_mission_delivered(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.trigger_task_mission_delivered() TO anon;
GRANT ALL ON FUNCTION public.trigger_task_mission_delivered() TO authenticated;
GRANT ALL ON FUNCTION public.trigger_task_mission_delivered() TO service_role;


--
-- Name: FUNCTION trigger_task_mission_invoiced(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.trigger_task_mission_invoiced() TO anon;
GRANT ALL ON FUNCTION public.trigger_task_mission_invoiced() TO authenticated;
GRANT ALL ON FUNCTION public.trigger_task_mission_invoiced() TO service_role;


--
-- Name: FUNCTION update_ai_suggestions_updated_at(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.update_ai_suggestions_updated_at() TO anon;
GRANT ALL ON FUNCTION public.update_ai_suggestions_updated_at() TO authenticated;
GRANT ALL ON FUNCTION public.update_ai_suggestions_updated_at() TO service_role;


--
-- Name: FUNCTION update_deal_status_dates(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.update_deal_status_dates() TO anon;
GRANT ALL ON FUNCTION public.update_deal_status_dates() TO authenticated;
GRANT ALL ON FUNCTION public.update_deal_status_dates() TO service_role;


--
-- Name: FUNCTION update_invoice_status_from_payments(p_invoice_id uuid); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.update_invoice_status_from_payments(p_invoice_id uuid) TO anon;
GRANT ALL ON FUNCTION public.update_invoice_status_from_payments(p_invoice_id uuid) TO authenticated;
GRANT ALL ON FUNCTION public.update_invoice_status_from_payments(p_invoice_id uuid) TO service_role;


--
-- Name: FUNCTION update_mission_invoice_status(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.update_mission_invoice_status() TO anon;
GRANT ALL ON FUNCTION public.update_mission_invoice_status() TO authenticated;
GRANT ALL ON FUNCTION public.update_mission_invoice_status() TO service_role;


--
-- Name: FUNCTION update_mission_status_dates(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.update_mission_status_dates() TO anon;
GRANT ALL ON FUNCTION public.update_mission_status_dates() TO authenticated;
GRANT ALL ON FUNCTION public.update_mission_status_dates() TO service_role;


--
-- Name: FUNCTION update_number_sequences_updated_at(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.update_number_sequences_updated_at() TO anon;
GRANT ALL ON FUNCTION public.update_number_sequences_updated_at() TO authenticated;
GRANT ALL ON FUNCTION public.update_number_sequences_updated_at() TO service_role;


--
-- Name: FUNCTION update_supplier_invoice_payment_status(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.update_supplier_invoice_payment_status() TO anon;
GRANT ALL ON FUNCTION public.update_supplier_invoice_payment_status() TO authenticated;
GRANT ALL ON FUNCTION public.update_supplier_invoice_payment_status() TO service_role;


--
-- Name: FUNCTION update_supplier_invoice_status_from_payments(p_supplier_invoice_id uuid); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.update_supplier_invoice_status_from_payments(p_supplier_invoice_id uuid) TO anon;
GRANT ALL ON FUNCTION public.update_supplier_invoice_status_from_payments(p_supplier_invoice_id uuid) TO authenticated;
GRANT ALL ON FUNCTION public.update_supplier_invoice_status_from_payments(p_supplier_invoice_id uuid) TO service_role;


--
-- Name: FUNCTION update_task_completed_at(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.update_task_completed_at() TO anon;
GRANT ALL ON FUNCTION public.update_task_completed_at() TO authenticated;
GRANT ALL ON FUNCTION public.update_task_completed_at() TO service_role;


--
-- Name: FUNCTION update_updated_at(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.update_updated_at() TO anon;
GRANT ALL ON FUNCTION public.update_updated_at() TO authenticated;
GRANT ALL ON FUNCTION public.update_updated_at() TO service_role;


--
-- Name: FUNCTION update_updated_at_column(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.update_updated_at_column() TO anon;
GRANT ALL ON FUNCTION public.update_updated_at_column() TO authenticated;
GRANT ALL ON FUNCTION public.update_updated_at_column() TO service_role;


--
-- Name: FUNCTION update_user_profiles_updated_at(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.update_user_profiles_updated_at() TO anon;
GRANT ALL ON FUNCTION public.update_user_profiles_updated_at() TO authenticated;
GRANT ALL ON FUNCTION public.update_user_profiles_updated_at() TO service_role;


--
-- Name: FUNCTION update_user_tag_library(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.update_user_tag_library() TO anon;
GRANT ALL ON FUNCTION public.update_user_tag_library() TO authenticated;
GRANT ALL ON FUNCTION public.update_user_tag_library() TO service_role;


--
-- Name: FUNCTION validate_review_request_creation(p_invoice_id uuid); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.validate_review_request_creation(p_invoice_id uuid) TO anon;
GRANT ALL ON FUNCTION public.validate_review_request_creation(p_invoice_id uuid) TO authenticated;
GRANT ALL ON FUNCTION public.validate_review_request_creation(p_invoice_id uuid) TO service_role;


--
-- Name: FUNCTION validate_task_owner(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.validate_task_owner() TO anon;
GRANT ALL ON FUNCTION public.validate_task_owner() TO authenticated;
GRANT ALL ON FUNCTION public.validate_task_owner() TO service_role;


--
-- Name: TABLE ai_suggestions; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.ai_suggestions TO anon;
GRANT ALL ON TABLE public.ai_suggestions TO authenticated;
GRANT ALL ON TABLE public.ai_suggestions TO service_role;


--
-- Name: TABLE deals; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.deals TO anon;
GRANT ALL ON TABLE public.deals TO authenticated;
GRANT ALL ON TABLE public.deals TO service_role;


--
-- Name: TABLE invoices; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.invoices TO anon;
GRANT ALL ON TABLE public.invoices TO authenticated;
GRANT ALL ON TABLE public.invoices TO service_role;


--
-- Name: TABLE missions; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.missions TO anon;
GRANT ALL ON TABLE public.missions TO authenticated;
GRANT ALL ON TABLE public.missions TO service_role;


--
-- Name: TABLE active_ai_suggestions; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.active_ai_suggestions TO anon;
GRANT ALL ON TABLE public.active_ai_suggestions TO authenticated;
GRANT ALL ON TABLE public.active_ai_suggestions TO service_role;


--
-- Name: TABLE activity_logs; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.activity_logs TO anon;
GRANT ALL ON TABLE public.activity_logs TO authenticated;
GRANT ALL ON TABLE public.activity_logs TO service_role;


--
-- Name: TABLE ai_action_logs; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.ai_action_logs TO anon;
GRANT ALL ON TABLE public.ai_action_logs TO authenticated;
GRANT ALL ON TABLE public.ai_action_logs TO service_role;


--
-- Name: TABLE ai_rules; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.ai_rules TO anon;
GRANT ALL ON TABLE public.ai_rules TO authenticated;
GRANT ALL ON TABLE public.ai_rules TO service_role;


--
-- Name: TABLE badge_definitions; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.badge_definitions TO anon;
GRANT ALL ON TABLE public.badge_definitions TO authenticated;
GRANT ALL ON TABLE public.badge_definitions TO service_role;


--
-- Name: TABLE badge_types; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.badge_types TO anon;
GRANT ALL ON TABLE public.badge_types TO authenticated;
GRANT ALL ON TABLE public.badge_types TO service_role;


--
-- Name: TABLE brief_questions; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.brief_questions TO anon;
GRANT ALL ON TABLE public.brief_questions TO authenticated;
GRANT ALL ON TABLE public.brief_questions TO service_role;


--
-- Name: TABLE brief_responses; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.brief_responses TO anon;
GRANT ALL ON TABLE public.brief_responses TO authenticated;
GRANT ALL ON TABLE public.brief_responses TO service_role;


--
-- Name: TABLE brief_template_questions; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.brief_template_questions TO anon;
GRANT ALL ON TABLE public.brief_template_questions TO authenticated;
GRANT ALL ON TABLE public.brief_template_questions TO service_role;


--
-- Name: TABLE brief_templates; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.brief_templates TO anon;
GRANT ALL ON TABLE public.brief_templates TO authenticated;
GRANT ALL ON TABLE public.brief_templates TO service_role;


--
-- Name: TABLE briefs; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.briefs TO anon;
GRANT ALL ON TABLE public.briefs TO authenticated;
GRANT ALL ON TABLE public.briefs TO service_role;


--
-- Name: TABLE calendar_event_links; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.calendar_event_links TO anon;
GRANT ALL ON TABLE public.calendar_event_links TO authenticated;
GRANT ALL ON TABLE public.calendar_event_links TO service_role;


--
-- Name: TABLE clients; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.clients TO anon;
GRANT ALL ON TABLE public.clients TO authenticated;
GRANT ALL ON TABLE public.clients TO service_role;


--
-- Name: TABLE client_balances; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.client_balances TO anon;
GRANT ALL ON TABLE public.client_balances TO authenticated;
GRANT ALL ON TABLE public.client_balances TO service_role;


--
-- Name: TABLE client_contacts; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.client_contacts TO anon;
GRANT ALL ON TABLE public.client_contacts TO authenticated;
GRANT ALL ON TABLE public.client_contacts TO service_role;


--
-- Name: TABLE contacts; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.contacts TO anon;
GRANT ALL ON TABLE public.contacts TO authenticated;
GRANT ALL ON TABLE public.contacts TO service_role;


--
-- Name: TABLE client_contacts_view; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.client_contacts_view TO anon;
GRANT ALL ON TABLE public.client_contacts_view TO authenticated;
GRANT ALL ON TABLE public.client_contacts_view TO service_role;


--
-- Name: TABLE payments; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.payments TO anon;
GRANT ALL ON TABLE public.payments TO authenticated;
GRANT ALL ON TABLE public.payments TO service_role;


--
-- Name: TABLE client_payment_balance; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.client_payment_balance TO anon;
GRANT ALL ON TABLE public.client_payment_balance TO authenticated;
GRANT ALL ON TABLE public.client_payment_balance TO service_role;


--
-- Name: TABLE companies; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.companies TO anon;
GRANT ALL ON TABLE public.companies TO authenticated;
GRANT ALL ON TABLE public.companies TO service_role;


--
-- Name: TABLE custom_field_values; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.custom_field_values TO anon;
GRANT ALL ON TABLE public.custom_field_values TO authenticated;
GRANT ALL ON TABLE public.custom_field_values TO service_role;


--
-- Name: TABLE custom_fields; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.custom_fields TO anon;
GRANT ALL ON TABLE public.custom_fields TO authenticated;
GRANT ALL ON TABLE public.custom_fields TO service_role;


--
-- Name: TABLE deal_badges; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.deal_badges TO anon;
GRANT ALL ON TABLE public.deal_badges TO authenticated;
GRANT ALL ON TABLE public.deal_badges TO service_role;


--
-- Name: TABLE deal_contacts; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.deal_contacts TO anon;
GRANT ALL ON TABLE public.deal_contacts TO authenticated;
GRANT ALL ON TABLE public.deal_contacts TO service_role;


--
-- Name: TABLE deal_documents; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.deal_documents TO anon;
GRANT ALL ON TABLE public.deal_documents TO authenticated;
GRANT ALL ON TABLE public.deal_documents TO service_role;


--
-- Name: TABLE deal_tags; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.deal_tags TO anon;
GRANT ALL ON TABLE public.deal_tags TO authenticated;
GRANT ALL ON TABLE public.deal_tags TO service_role;


--
-- Name: TABLE delivery_note_line_items; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.delivery_note_line_items TO anon;
GRANT ALL ON TABLE public.delivery_note_line_items TO authenticated;
GRANT ALL ON TABLE public.delivery_note_line_items TO service_role;


--
-- Name: TABLE delivery_notes; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.delivery_notes TO anon;
GRANT ALL ON TABLE public.delivery_notes TO authenticated;
GRANT ALL ON TABLE public.delivery_notes TO service_role;


--
-- Name: TABLE documents; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.documents TO anon;
GRANT ALL ON TABLE public.documents TO authenticated;
GRANT ALL ON TABLE public.documents TO service_role;


--
-- Name: TABLE mission_badges; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.mission_badges TO anon;
GRANT ALL ON TABLE public.mission_badges TO authenticated;
GRANT ALL ON TABLE public.mission_badges TO service_role;


--
-- Name: TABLE entity_badges; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.entity_badges TO anon;
GRANT ALL ON TABLE public.entity_badges TO authenticated;
GRANT ALL ON TABLE public.entity_badges TO service_role;


--
-- Name: TABLE mission_tags; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.mission_tags TO anon;
GRANT ALL ON TABLE public.mission_tags TO authenticated;
GRANT ALL ON TABLE public.mission_tags TO service_role;


--
-- Name: TABLE entity_tags; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.entity_tags TO anon;
GRANT ALL ON TABLE public.entity_tags TO authenticated;
GRANT ALL ON TABLE public.entity_tags TO service_role;


--
-- Name: TABLE entity_task_progress; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.entity_task_progress TO anon;
GRANT ALL ON TABLE public.entity_task_progress TO authenticated;
GRANT ALL ON TABLE public.entity_task_progress TO service_role;


--
-- Name: TABLE expense_categories; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.expense_categories TO anon;
GRANT ALL ON TABLE public.expense_categories TO authenticated;
GRANT ALL ON TABLE public.expense_categories TO service_role;


--
-- Name: TABLE expenses; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.expenses TO anon;
GRANT ALL ON TABLE public.expenses TO authenticated;
GRANT ALL ON TABLE public.expenses TO service_role;


--
-- Name: TABLE google_calendar_tokens; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.google_calendar_tokens TO anon;
GRANT ALL ON TABLE public.google_calendar_tokens TO authenticated;
GRANT ALL ON TABLE public.google_calendar_tokens TO service_role;


--
-- Name: TABLE invoice_line_items; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.invoice_line_items TO anon;
GRANT ALL ON TABLE public.invoice_line_items TO authenticated;
GRANT ALL ON TABLE public.invoice_line_items TO service_role;


--
-- Name: TABLE invoice_payment_summary; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.invoice_payment_summary TO anon;
GRANT ALL ON TABLE public.invoice_payment_summary TO authenticated;
GRANT ALL ON TABLE public.invoice_payment_summary TO service_role;


--
-- Name: TABLE job_profile_variables; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.job_profile_variables TO anon;
GRANT ALL ON TABLE public.job_profile_variables TO authenticated;
GRANT ALL ON TABLE public.job_profile_variables TO service_role;


--
-- Name: TABLE job_profiles; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.job_profiles TO anon;
GRANT ALL ON TABLE public.job_profiles TO authenticated;
GRANT ALL ON TABLE public.job_profiles TO service_role;


--
-- Name: TABLE mission_contacts; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.mission_contacts TO anon;
GRANT ALL ON TABLE public.mission_contacts TO authenticated;
GRANT ALL ON TABLE public.mission_contacts TO service_role;


--
-- Name: TABLE mission_invoices; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.mission_invoices TO anon;
GRANT ALL ON TABLE public.mission_invoices TO authenticated;
GRANT ALL ON TABLE public.mission_invoices TO service_role;


--
-- Name: TABLE mission_payment_summary; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.mission_payment_summary TO anon;
GRANT ALL ON TABLE public.mission_payment_summary TO authenticated;
GRANT ALL ON TABLE public.mission_payment_summary TO service_role;


--
-- Name: TABLE mission_suppliers; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.mission_suppliers TO anon;
GRANT ALL ON TABLE public.mission_suppliers TO authenticated;
GRANT ALL ON TABLE public.mission_suppliers TO service_role;


--
-- Name: TABLE note_links; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.note_links TO anon;
GRANT ALL ON TABLE public.note_links TO authenticated;
GRANT ALL ON TABLE public.note_links TO service_role;


--
-- Name: TABLE notes; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.notes TO anon;
GRANT ALL ON TABLE public.notes TO authenticated;
GRANT ALL ON TABLE public.notes TO service_role;


--
-- Name: TABLE number_sequences; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.number_sequences TO anon;
GRANT ALL ON TABLE public.number_sequences TO authenticated;
GRANT ALL ON TABLE public.number_sequences TO service_role;


--
-- Name: TABLE outbound_messages; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.outbound_messages TO anon;
GRANT ALL ON TABLE public.outbound_messages TO authenticated;
GRANT ALL ON TABLE public.outbound_messages TO service_role;


--
-- Name: TABLE pending_client_invoices; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.pending_client_invoices TO anon;
GRANT ALL ON TABLE public.pending_client_invoices TO authenticated;
GRANT ALL ON TABLE public.pending_client_invoices TO service_role;


--
-- Name: TABLE pending_supplier_invoices; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.pending_supplier_invoices TO anon;
GRANT ALL ON TABLE public.pending_supplier_invoices TO authenticated;
GRANT ALL ON TABLE public.pending_supplier_invoices TO service_role;


--
-- Name: TABLE proposal_blocks; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.proposal_blocks TO anon;
GRANT ALL ON TABLE public.proposal_blocks TO authenticated;
GRANT ALL ON TABLE public.proposal_blocks TO service_role;


--
-- Name: TABLE proposal_comments; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.proposal_comments TO anon;
GRANT ALL ON TABLE public.proposal_comments TO authenticated;
GRANT ALL ON TABLE public.proposal_comments TO service_role;


--
-- Name: TABLE proposal_page_sections; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.proposal_page_sections TO anon;
GRANT ALL ON TABLE public.proposal_page_sections TO authenticated;
GRANT ALL ON TABLE public.proposal_page_sections TO service_role;


--
-- Name: TABLE proposal_pages; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.proposal_pages TO anon;
GRANT ALL ON TABLE public.proposal_pages TO authenticated;
GRANT ALL ON TABLE public.proposal_pages TO service_role;


--
-- Name: TABLE proposal_recipients; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.proposal_recipients TO anon;
GRANT ALL ON TABLE public.proposal_recipients TO authenticated;
GRANT ALL ON TABLE public.proposal_recipients TO service_role;


--
-- Name: TABLE proposal_sections; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.proposal_sections TO anon;
GRANT ALL ON TABLE public.proposal_sections TO authenticated;
GRANT ALL ON TABLE public.proposal_sections TO service_role;


--
-- Name: TABLE proposal_template_sections; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.proposal_template_sections TO anon;
GRANT ALL ON TABLE public.proposal_template_sections TO authenticated;
GRANT ALL ON TABLE public.proposal_template_sections TO service_role;


--
-- Name: TABLE proposal_templates; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.proposal_templates TO anon;
GRANT ALL ON TABLE public.proposal_templates TO authenticated;
GRANT ALL ON TABLE public.proposal_templates TO service_role;


--
-- Name: TABLE proposal_variables; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.proposal_variables TO anon;
GRANT ALL ON TABLE public.proposal_variables TO authenticated;
GRANT ALL ON TABLE public.proposal_variables TO service_role;


--
-- Name: TABLE proposals; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.proposals TO anon;
GRANT ALL ON TABLE public.proposals TO authenticated;
GRANT ALL ON TABLE public.proposals TO service_role;


--
-- Name: TABLE public_links; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.public_links TO anon;
GRANT ALL ON TABLE public.public_links TO authenticated;
GRANT ALL ON TABLE public.public_links TO service_role;


--
-- Name: TABLE purchase_order_line_items; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.purchase_order_line_items TO anon;
GRANT ALL ON TABLE public.purchase_order_line_items TO authenticated;
GRANT ALL ON TABLE public.purchase_order_line_items TO service_role;


--
-- Name: TABLE purchase_orders; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.purchase_orders TO anon;
GRANT ALL ON TABLE public.purchase_orders TO authenticated;
GRANT ALL ON TABLE public.purchase_orders TO service_role;


--
-- Name: TABLE quote_line_items; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.quote_line_items TO anon;
GRANT ALL ON TABLE public.quote_line_items TO authenticated;
GRANT ALL ON TABLE public.quote_line_items TO service_role;


--
-- Name: TABLE quotes; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.quotes TO anon;
GRANT ALL ON TABLE public.quotes TO authenticated;
GRANT ALL ON TABLE public.quotes TO service_role;


--
-- Name: TABLE review_collection_items; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.review_collection_items TO anon;
GRANT ALL ON TABLE public.review_collection_items TO authenticated;
GRANT ALL ON TABLE public.review_collection_items TO service_role;


--
-- Name: TABLE review_collections; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.review_collections TO anon;
GRANT ALL ON TABLE public.review_collections TO authenticated;
GRANT ALL ON TABLE public.review_collections TO service_role;


--
-- Name: TABLE review_display_preferences; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.review_display_preferences TO anon;
GRANT ALL ON TABLE public.review_display_preferences TO authenticated;
GRANT ALL ON TABLE public.review_display_preferences TO service_role;


--
-- Name: TABLE review_mission_media; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.review_mission_media TO anon;
GRANT ALL ON TABLE public.review_mission_media TO authenticated;
GRANT ALL ON TABLE public.review_mission_media TO service_role;


--
-- Name: TABLE review_request_recipients; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.review_request_recipients TO anon;
GRANT ALL ON TABLE public.review_request_recipients TO authenticated;
GRANT ALL ON TABLE public.review_request_recipients TO service_role;


--
-- Name: TABLE review_requests; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.review_requests TO anon;
GRANT ALL ON TABLE public.review_requests TO authenticated;
GRANT ALL ON TABLE public.review_requests TO service_role;


--
-- Name: TABLE review_templates; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.review_templates TO anon;
GRANT ALL ON TABLE public.review_templates TO authenticated;
GRANT ALL ON TABLE public.review_templates TO service_role;


--
-- Name: TABLE reviews; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.reviews TO anon;
GRANT ALL ON TABLE public.reviews TO authenticated;
GRANT ALL ON TABLE public.reviews TO service_role;


--
-- Name: TABLE structure_template_pages; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.structure_template_pages TO anon;
GRANT ALL ON TABLE public.structure_template_pages TO authenticated;
GRANT ALL ON TABLE public.structure_template_pages TO service_role;


--
-- Name: TABLE structure_templates; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.structure_templates TO anon;
GRANT ALL ON TABLE public.structure_templates TO authenticated;
GRANT ALL ON TABLE public.structure_templates TO service_role;


--
-- Name: TABLE subscriptions; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.subscriptions TO anon;
GRANT ALL ON TABLE public.subscriptions TO authenticated;
GRANT ALL ON TABLE public.subscriptions TO service_role;


--
-- Name: TABLE subscription_payments; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.subscription_payments TO anon;
GRANT ALL ON TABLE public.subscription_payments TO authenticated;
GRANT ALL ON TABLE public.subscription_payments TO service_role;


--
-- Name: TABLE subscriptions_with_supplier; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.subscriptions_with_supplier TO anon;
GRANT ALL ON TABLE public.subscriptions_with_supplier TO authenticated;
GRANT ALL ON TABLE public.subscriptions_with_supplier TO service_role;


--
-- Name: TABLE supplier_consultations; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.supplier_consultations TO anon;
GRANT ALL ON TABLE public.supplier_consultations TO authenticated;
GRANT ALL ON TABLE public.supplier_consultations TO service_role;


--
-- Name: TABLE supplier_delivery_notes; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.supplier_delivery_notes TO anon;
GRANT ALL ON TABLE public.supplier_delivery_notes TO authenticated;
GRANT ALL ON TABLE public.supplier_delivery_notes TO service_role;


--
-- Name: TABLE supplier_invoice_payment_summary; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.supplier_invoice_payment_summary TO anon;
GRANT ALL ON TABLE public.supplier_invoice_payment_summary TO authenticated;
GRANT ALL ON TABLE public.supplier_invoice_payment_summary TO service_role;


--
-- Name: TABLE supplier_invoices; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.supplier_invoices TO anon;
GRANT ALL ON TABLE public.supplier_invoices TO authenticated;
GRANT ALL ON TABLE public.supplier_invoices TO service_role;


--
-- Name: TABLE supplier_quotes; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.supplier_quotes TO anon;
GRANT ALL ON TABLE public.supplier_quotes TO authenticated;
GRANT ALL ON TABLE public.supplier_quotes TO service_role;


--
-- Name: TABLE tag_colors; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.tag_colors TO anon;
GRANT ALL ON TABLE public.tag_colors TO authenticated;
GRANT ALL ON TABLE public.tag_colors TO service_role;


--
-- Name: TABLE task_badges; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.task_badges TO anon;
GRANT ALL ON TABLE public.task_badges TO authenticated;
GRANT ALL ON TABLE public.task_badges TO service_role;


--
-- Name: TABLE task_template_items; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.task_template_items TO anon;
GRANT ALL ON TABLE public.task_template_items TO authenticated;
GRANT ALL ON TABLE public.task_template_items TO service_role;


--
-- Name: TABLE task_templates; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.task_templates TO anon;
GRANT ALL ON TABLE public.task_templates TO authenticated;
GRANT ALL ON TABLE public.task_templates TO service_role;


--
-- Name: TABLE task_template_items_by_category; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.task_template_items_by_category TO anon;
GRANT ALL ON TABLE public.task_template_items_by_category TO authenticated;
GRANT ALL ON TABLE public.task_template_items_by_category TO service_role;


--
-- Name: TABLE task_templates_with_counts; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.task_templates_with_counts TO anon;
GRANT ALL ON TABLE public.task_templates_with_counts TO authenticated;
GRANT ALL ON TABLE public.task_templates_with_counts TO service_role;


--
-- Name: TABLE tasks_with_owner; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.tasks_with_owner TO anon;
GRANT ALL ON TABLE public.tasks_with_owner TO authenticated;
GRANT ALL ON TABLE public.tasks_with_owner TO service_role;


--
-- Name: TABLE template_blocks; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.template_blocks TO anon;
GRANT ALL ON TABLE public.template_blocks TO authenticated;
GRANT ALL ON TABLE public.template_blocks TO service_role;


--
-- Name: TABLE templates; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.templates TO anon;
GRANT ALL ON TABLE public.templates TO authenticated;
GRANT ALL ON TABLE public.templates TO service_role;


--
-- Name: TABLE tracking_events; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.tracking_events TO anon;
GRANT ALL ON TABLE public.tracking_events TO authenticated;
GRANT ALL ON TABLE public.tracking_events TO service_role;


--
-- Name: TABLE treasury_movements; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.treasury_movements TO anon;
GRANT ALL ON TABLE public.treasury_movements TO authenticated;
GRANT ALL ON TABLE public.treasury_movements TO service_role;


--
-- Name: TABLE unassociated_client_payments; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.unassociated_client_payments TO anon;
GRANT ALL ON TABLE public.unassociated_client_payments TO authenticated;
GRANT ALL ON TABLE public.unassociated_client_payments TO service_role;


--
-- Name: TABLE unassociated_supplier_payments; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.unassociated_supplier_payments TO anon;
GRANT ALL ON TABLE public.unassociated_supplier_payments TO authenticated;
GRANT ALL ON TABLE public.unassociated_supplier_payments TO service_role;


--
-- Name: TABLE user_activities; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.user_activities TO anon;
GRANT ALL ON TABLE public.user_activities TO authenticated;
GRANT ALL ON TABLE public.user_activities TO service_role;


--
-- Name: TABLE user_activity_variables; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.user_activity_variables TO anon;
GRANT ALL ON TABLE public.user_activity_variables TO authenticated;
GRANT ALL ON TABLE public.user_activity_variables TO service_role;


--
-- Name: TABLE user_navigation_preferences; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.user_navigation_preferences TO anon;
GRANT ALL ON TABLE public.user_navigation_preferences TO authenticated;
GRANT ALL ON TABLE public.user_navigation_preferences TO service_role;


--
-- Name: TABLE user_navigation_view; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.user_navigation_view TO anon;
GRANT ALL ON TABLE public.user_navigation_view TO authenticated;
GRANT ALL ON TABLE public.user_navigation_view TO service_role;


--
-- Name: TABLE user_profiles; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.user_profiles TO anon;
GRANT ALL ON TABLE public.user_profiles TO authenticated;
GRANT ALL ON TABLE public.user_profiles TO service_role;


--
-- Name: TABLE user_tag_library; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.user_tag_library TO anon;
GRANT ALL ON TABLE public.user_tag_library TO authenticated;
GRANT ALL ON TABLE public.user_tag_library TO service_role;


--
-- Name: TABLE user_task_template_categories; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.user_task_template_categories TO anon;
GRANT ALL ON TABLE public.user_task_template_categories TO authenticated;
GRANT ALL ON TABLE public.user_task_template_categories TO service_role;


--
-- Name: TABLE verifolio_activities; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.verifolio_activities TO anon;
GRANT ALL ON TABLE public.verifolio_activities TO authenticated;
GRANT ALL ON TABLE public.verifolio_activities TO service_role;


--
-- Name: TABLE verifolio_activity_medias; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.verifolio_activity_medias TO anon;
GRANT ALL ON TABLE public.verifolio_activity_medias TO authenticated;
GRANT ALL ON TABLE public.verifolio_activity_medias TO service_role;


--
-- Name: TABLE verifolio_ctas; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.verifolio_ctas TO anon;
GRANT ALL ON TABLE public.verifolio_ctas TO authenticated;
GRANT ALL ON TABLE public.verifolio_ctas TO service_role;


--
-- Name: TABLE verifolio_missions; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.verifolio_missions TO anon;
GRANT ALL ON TABLE public.verifolio_missions TO authenticated;
GRANT ALL ON TABLE public.verifolio_missions TO service_role;


--
-- Name: TABLE verifolio_profiles; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.verifolio_profiles TO anon;
GRANT ALL ON TABLE public.verifolio_profiles TO authenticated;
GRANT ALL ON TABLE public.verifolio_profiles TO service_role;


--
-- Name: TABLE verifolio_review_selections; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.verifolio_review_selections TO anon;
GRANT ALL ON TABLE public.verifolio_review_selections TO authenticated;
GRANT ALL ON TABLE public.verifolio_review_selections TO service_role;


--
-- Name: DEFAULT PRIVILEGES FOR SEQUENCES; Type: DEFAULT ACL; Schema: public; Owner: -
--

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON SEQUENCES TO postgres;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON SEQUENCES TO anon;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON SEQUENCES TO authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON SEQUENCES TO service_role;


--
-- Name: DEFAULT PRIVILEGES FOR SEQUENCES; Type: DEFAULT ACL; Schema: public; Owner: -
--



--
-- Name: DEFAULT PRIVILEGES FOR FUNCTIONS; Type: DEFAULT ACL; Schema: public; Owner: -
--

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON FUNCTIONS TO postgres;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON FUNCTIONS TO anon;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON FUNCTIONS TO authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON FUNCTIONS TO service_role;


--
-- Name: DEFAULT PRIVILEGES FOR FUNCTIONS; Type: DEFAULT ACL; Schema: public; Owner: -
--



--
-- Name: DEFAULT PRIVILEGES FOR TABLES; Type: DEFAULT ACL; Schema: public; Owner: -
--

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON TABLES TO postgres;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON TABLES TO anon;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON TABLES TO authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON TABLES TO service_role;


--
-- Name: DEFAULT PRIVILEGES FOR TABLES; Type: DEFAULT ACL; Schema: public; Owner: -
--



--
-- PostgreSQL database dump complete
--


