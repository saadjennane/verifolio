-- 107 : retenue de TVA à la source (Maroc, art. 117 CGI, LF 2026)
--
-- Certains clients versent eux-mêmes la TVA à la DGI et ne paient que le HT
-- (retenue de 100 %) ou le HT + 25 % de la TVA (retenue de 75 %, avec attestation
-- de régularité fiscale). La facture reste en TTC ; ce qui est attendu du client
-- est le « net à percevoir » :
--   amount_due = total_ttc - round(total_tva * vat_withholding_rate / 100, 2)
--
-- - clients.vat_withholding_rate : taux par défaut (0, 75, 100) proposé sur les nouvelles factures
-- - invoices.vat_withholding_rate : taux de la facture
-- - invoices.vat_withholding_amount / amount_due : calculés (colonnes générées)
-- - invoices.vat_withholding_certificate_url : attestation de retenue remise par le client
-- - les vues et fonctions d'impayé utilisent amount_due au lieu de total_ttc

ALTER TABLE clients ADD COLUMN IF NOT EXISTS vat_withholding_rate SMALLINT NOT NULL DEFAULT 0;
ALTER TABLE clients DROP CONSTRAINT IF EXISTS clients_vat_withholding_rate_check;
ALTER TABLE clients ADD CONSTRAINT clients_vat_withholding_rate_check CHECK (vat_withholding_rate IN (0, 75, 100));

ALTER TABLE invoices ADD COLUMN IF NOT EXISTS vat_withholding_rate SMALLINT NOT NULL DEFAULT 0;
ALTER TABLE invoices DROP CONSTRAINT IF EXISTS invoices_vat_withholding_rate_check;
ALTER TABLE invoices ADD CONSTRAINT invoices_vat_withholding_rate_check CHECK (vat_withholding_rate IN (0, 75, 100));

ALTER TABLE invoices ADD COLUMN IF NOT EXISTS vat_withholding_amount NUMERIC(12,2)
  GENERATED ALWAYS AS (round(COALESCE(total_tva, 0) * vat_withholding_rate / 100.0, 2)) STORED;
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS amount_due NUMERIC(12,2)
  GENERATED ALWAYS AS (COALESCE(total_ttc, 0) - round(COALESCE(total_tva, 0) * vat_withholding_rate / 100.0, 2)) STORED;
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS vat_withholding_certificate_url TEXT;

COMMENT ON COLUMN invoices.vat_withholding_rate IS 'Retenue de TVA à la source par le client : 0, 75 ou 100 (% de la TVA)';
COMMENT ON COLUMN invoices.amount_due IS 'Net à percevoir du client : TTC moins la TVA retenue à la source';
COMMENT ON COLUMN invoices.vat_withholding_certificate_url IS 'Chemin (bucket verifolio-docs) de l''attestation de retenue remise par le client';
COMMENT ON COLUMN clients.vat_withholding_rate IS 'Taux de retenue de TVA à la source pratiqué par ce client, proposé sur ses nouvelles factures';

-- ---------------------------------------------------------------------------
-- Vues : impayé calculé sur le net à percevoir (colonnes ajoutées en fin de vue)
-- ---------------------------------------------------------------------------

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
    (i.amount_due - COALESCE(sum(p.amount), (0)::numeric)) AS remaining,
        CASE
            WHEN (COALESCE(sum(p.amount), (0)::numeric) <= (0)::numeric) THEN 'non_paye'::text
            WHEN (COALESCE(sum(p.amount), (0)::numeric) >= i.amount_due) THEN 'paye'::text
            ELSE 'partiel'::text
        END AS payment_status,
    count(p.id) AS payment_count,
    i.vat_withholding_rate,
    i.vat_withholding_amount,
    i.amount_due
   FROM (public.invoices i
     LEFT JOIN public.payments p ON ((p.invoice_id = i.id)))
  GROUP BY i.id;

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
    (i.amount_due - COALESCE(sum(p.amount) FILTER (WHERE (p.payment_type = 'payment'::text)), (0)::numeric)) AS remaining,
    i.status
   FROM ((public.invoices i
     LEFT JOIN public.clients c ON ((c.id = i.client_id)))
     LEFT JOIN public.payments p ON ((p.invoice_id = i.id)))
  WHERE ((i.status <> ALL (ARRAY['annulee'::text, 'payee'::text])) AND (i.deleted_at IS NULL))
  GROUP BY i.id, c.nom
 HAVING ((i.amount_due - COALESCE(sum(p.amount) FILTER (WHERE (p.payment_type = 'payment'::text)), (0)::numeric)) > (0)::numeric);

CREATE OR REPLACE VIEW public.client_balances WITH (security_invoker='true') AS
 SELECT c.id AS client_id,
    c.user_id,
    c.nom,
    COALESCE(sum(i.total_ttc), (0)::numeric) AS total_facture,
    COALESCE(sum(
        CASE
            WHEN (i.status = 'payee'::text) THEN i.amount_due
            ELSE (0)::numeric
        END), (0)::numeric) AS total_paye,
    COALESCE(sum(
        CASE
            WHEN (i.status <> 'payee'::text) THEN i.amount_due
            ELSE (0)::numeric
        END), (0)::numeric) AS total_restant
   FROM (public.clients c
     LEFT JOIN public.invoices i ON ((i.client_id = c.id)))
  GROUP BY c.id, c.user_id, c.nom;

CREATE OR REPLACE VIEW public.client_payment_balance WITH (security_invoker='true') AS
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
    (((COALESCE(sum(i.amount_due) FILTER (WHERE (i.status <> 'annulee'::text)), (0)::numeric) - COALESCE(( SELECT sum(p.amount) AS sum
           FROM public.payments p
          WHERE ((p.client_id = c.id) AND (p.invoice_id IS NOT NULL) AND (p.payment_type = 'payment'::text))), (0)::numeric)) - COALESCE(( SELECT sum(p.amount) AS sum
           FROM public.payments p
          WHERE ((p.client_id = c.id) AND (p.invoice_id IS NULL) AND (p.payment_type = 'advance'::text))), (0)::numeric)) + COALESCE(( SELECT sum(abs(p.amount)) AS sum
           FROM public.payments p
          WHERE ((p.client_id = c.id) AND (p.payment_type = 'refund'::text))), (0)::numeric)) AS balance
   FROM (public.clients c
     LEFT JOIN public.invoices i ON ((i.client_id = c.id)))
  GROUP BY c.id, c.user_id, c.nom;

CREATE OR REPLACE VIEW public.mission_payment_summary WITH (security_invoker='true') AS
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
    (COALESCE(sum(i.amount_due), (0)::numeric) - COALESCE(sum(ips.total_paid), (0)::numeric)) AS remaining
   FROM (((public.missions m
     LEFT JOIN public.mission_invoices mi ON ((mi.mission_id = m.id)))
     LEFT JOIN public.invoices i ON (((i.id = mi.invoice_id) AND (i.status <> 'annulee'::text))))
     LEFT JOIN public.invoice_payment_summary ips ON ((ips.id = i.id)))
  GROUP BY m.id, m.user_id, m.title, m.client_id, m.status;

-- ---------------------------------------------------------------------------
-- Fonctions : solde sur le net à percevoir. Un paiement partiel laisse la facture
-- « envoyee » (le statut 'partielle' n'existe pas dans invoices_status_check).
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.update_invoice_status_from_payments(p_invoice_id uuid) RETURNS void
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
DECLARE
  v_amount_due DECIMAL;
  v_total_paid DECIMAL;
  v_new_status TEXT;
BEGIN
  SELECT amount_due INTO v_amount_due FROM invoices WHERE id = p_invoice_id;

  SELECT COALESCE(SUM(amount), 0)
  INTO v_total_paid
  FROM payments
  WHERE invoice_id = p_invoice_id AND payment_type = 'payment';

  IF v_total_paid >= v_amount_due THEN
    v_new_status := 'payee';
  ELSE
    v_new_status := 'envoyee';
  END IF;

  UPDATE invoices SET status = v_new_status WHERE id = p_invoice_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.associate_payment_to_invoice(p_payment_id uuid, p_invoice_id uuid, p_amount numeric DEFAULT NULL::numeric) RETURNS jsonb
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
  SELECT * INTO v_payment FROM payments WHERE id = p_payment_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Paiement non trouve');
  END IF;

  IF v_payment.invoice_id IS NOT NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Paiement deja associe a une facture');
  END IF;

  SELECT * INTO v_invoice FROM invoices WHERE id = p_invoice_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Facture non trouvee');
  END IF;

  IF v_payment.client_id != v_invoice.client_id THEN
    RETURN jsonb_build_object('success', false, 'error', 'Le client du paiement ne correspond pas a la facture');
  END IF;

  SELECT v_invoice.amount_due - COALESCE(SUM(amount), 0)
  INTO v_remaining
  FROM payments
  WHERE invoice_id = p_invoice_id AND payment_type = 'payment';

  v_to_allocate := COALESCE(p_amount, LEAST(v_payment.amount, v_remaining));

  IF v_to_allocate <= 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'Facture deja payee');
  END IF;

  IF v_to_allocate > v_payment.amount THEN
    RETURN jsonb_build_object('success', false, 'error', 'Montant superieur au paiement disponible');
  END IF;

  UPDATE payments
  SET
    invoice_id = p_invoice_id,
    payment_type = 'payment'
  WHERE id = p_payment_id;

  SELECT v_invoice.amount_due - COALESCE(SUM(amount), 0)
  INTO v_remaining
  FROM payments
  WHERE invoice_id = p_invoice_id AND payment_type = 'payment';

  IF v_remaining <= 0 THEN
    v_new_invoice_status := 'payee';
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
