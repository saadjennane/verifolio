-- 108 — Paiements → statuts (audit deals/missions, étape B, lot L6)
--
-- Décisions de l'utilisateur appliquées ici :
--  11. Un paiement met à jour le statut de la facture (payée quand tout le dû est
--      encaissé, de nouveau envoyée si un paiement est supprimé ou réduit).
--   5. Statut unique de mission, tenu à jour à partir des factures réellement
--      envoyées et des encaissements (les brouillons et les annulées ne comptent pas).
--   8. Un deal qui a une mission ne peut pas être supprimé définitivement.
--  12. Délai de retard réglable par entreprise, 60 jours par défaut.
--
-- Corrige au passage update_mission_invoice_status, qui cherchait les statuts
-- 'sent' / 'paid' (les factures utilisent 'envoyee' / 'payee') et ne voyait que
-- mission_invoices, alors que des factures sont liées par invoices.mission_id.
--
-- Idempotente (CREATE OR REPLACE, IF NOT EXISTS, DROP ... IF EXISTS).
-- Retour arrière : supabase/rollbacks/108_payments_drive_statuses.down.sql (hors du
-- dossier migrations, jamais appliqué automatiquement).

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. Délai de retard par entreprise
-- ---------------------------------------------------------------------------
ALTER TABLE public.companies
  ADD COLUMN IF NOT EXISTS overdue_after_days integer NOT NULL DEFAULT 60;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'companies_overdue_after_days_check') THEN
    ALTER TABLE public.companies
      ADD CONSTRAINT companies_overdue_after_days_check CHECK (overdue_after_days BETWEEN 1 AND 365);
  END IF;
END $$;

COMMENT ON COLUMN public.companies.overdue_after_days IS
  'Une facture envoyée sans échéance est en retard après ce nombre de jours depuis son émission (défaut 60)';

-- ---------------------------------------------------------------------------
-- 2. Montant encaissé sur une facture (même règle que lib/invoices/collected.ts)
--    paiement / avance : +, remboursement : −, seuls les paiements réalisés
--    (payment_status 'completed' ou non renseigné)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.invoice_collected_amount(p_invoice_id uuid)
RETURNS numeric
LANGUAGE sql
STABLE
SET search_path TO 'public'
AS $$
  SELECT COALESCE(SUM(
    CASE
      WHEN p.payment_type IN ('payment', 'advance') THEN ABS(p.amount)
      WHEN p.payment_type = 'refund' THEN -ABS(p.amount)
      ELSE 0
    END), 0)
  FROM payments p
  WHERE p.invoice_id = p_invoice_id
    AND COALESCE(p.payment_status, 'completed') = 'completed';
$$;

-- ---------------------------------------------------------------------------
-- 3. Statut de la facture piloté par ses paiements
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.sync_invoice_status_for(p_invoice_id uuid, p_allow_revert boolean)
RETURNS void
LANGUAGE plpgsql
SET search_path TO 'public'
AS $$
DECLARE
  v_status text;
  v_due numeric;
  v_collected numeric;
BEGIN
  IF p_invoice_id IS NULL THEN
    RETURN;
  END IF;

  SELECT status, amount_due INTO v_status, v_due
  FROM invoices
  WHERE id = p_invoice_id AND deleted_at IS NULL;

  IF v_status IS NULL OR v_due IS NULL OR v_due <= 0 THEN
    RETURN;
  END IF;

  v_collected := invoice_collected_amount(p_invoice_id);

  IF v_status = 'envoyee' AND v_collected >= v_due - 0.009 THEN
    UPDATE invoices SET status = 'payee' WHERE id = p_invoice_id;
  ELSIF p_allow_revert AND v_status = 'payee' AND v_collected < v_due - 0.009 THEN
    -- Un paiement a été supprimé ou réduit : la facture redevient due
    UPDATE invoices SET status = 'envoyee' WHERE id = p_invoice_id;
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.sync_invoice_status_from_payment()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $$
BEGIN
  IF TG_OP IN ('UPDATE', 'DELETE') THEN
    PERFORM sync_invoice_status_for(OLD.invoice_id, true);
  END IF;
  IF TG_OP IN ('INSERT', 'UPDATE') THEN
    -- A new payment only lowers what was collected when it is a refund
    PERFORM sync_invoice_status_for(NEW.invoice_id, TG_OP = 'UPDATE' OR NEW.payment_type = 'refund');
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS payment_sync_invoice_status_trigger ON public.payments;
CREATE TRIGGER payment_sync_invoice_status_trigger
  AFTER INSERT OR UPDATE OR DELETE ON public.payments
  FOR EACH ROW EXECUTE FUNCTION public.sync_invoice_status_from_payment();

-- ---------------------------------------------------------------------------
-- 4. Statut de la mission tenu à jour depuis ses factures et encaissements
--    - facture envoyée : livrée / à facturer → facturée ; en cours → facturée
--      seulement si tout le prévu HT est facturé (facturation avant prestation)
--    - plus aucune facture envoyée (annulation) : facturée → à facturer
--    - tout le dû encaissé et rien à facturer : facturée → payée
--    - un encaissement disparaît : payée → facturée
--    Les missions clôturées ou annulées ne sont jamais modifiées.
--    Une facture « payée » sans paiement enregistré (historique) compte comme encaissée.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.refresh_mission_status(p_mission_id uuid)
RETURNS void
LANGUAGE plpgsql
SET search_path TO 'public'
AS $$
DECLARE
  v_status text;
  v_planned numeric;
  v_sent_count int;
  v_invoiced_ht numeric;
  v_unpaid_count int;
BEGIN
  IF p_mission_id IS NULL THEN
    RETURN;
  END IF;

  SELECT status, COALESCE(final_amount, estimated_amount, 0)
  INTO v_status, v_planned
  FROM missions
  WHERE id = p_mission_id AND deleted_at IS NULL;

  IF v_status IS NULL OR v_status IN ('closed', 'cancelled') THEN
    RETURN;
  END IF;

  WITH linked AS (
    SELECT i.id, i.status, i.total_ht, i.amount_due
    FROM invoices i
    WHERE i.deleted_at IS NULL
      AND i.status IN ('envoyee', 'payee')
      AND (i.mission_id = p_mission_id
           OR EXISTS (SELECT 1 FROM mission_invoices mi WHERE mi.invoice_id = i.id AND mi.mission_id = p_mission_id))
  )
  SELECT
    COUNT(*),
    COALESCE(SUM(total_ht), 0),
    COUNT(*) FILTER (WHERE status = 'envoyee' AND invoice_collected_amount(id) < amount_due - 0.009)
  INTO v_sent_count, v_invoiced_ht, v_unpaid_count
  FROM linked;

  IF v_sent_count = 0 THEN
    IF v_status = 'invoiced' THEN
      UPDATE missions SET status = 'to_invoice' WHERE id = p_mission_id;
    END IF;
    RETURN;
  END IF;

  IF v_status IN ('delivered', 'to_invoice')
     OR (v_status = 'in_progress' AND v_invoiced_ht >= v_planned - 0.009) THEN
    UPDATE missions SET status = 'invoiced' WHERE id = p_mission_id;
    v_status := 'invoiced';
  END IF;

  IF v_status = 'invoiced' AND v_unpaid_count = 0 AND v_invoiced_ht >= v_planned - 0.009 THEN
    UPDATE missions SET status = 'paid' WHERE id = p_mission_id;
  ELSIF v_status = 'paid' AND v_unpaid_count > 0 THEN
    UPDATE missions SET status = 'invoiced' WHERE id = p_mission_id;
  END IF;
END;
$$;

-- Missions concernées par une facture (lien direct et lien mission_invoices)
CREATE OR REPLACE FUNCTION public.refresh_missions_of_invoice(p_invoice_id uuid, p_direct_mission uuid)
RETURNS void
LANGUAGE plpgsql
SET search_path TO 'public'
AS $$
DECLARE
  v_mission uuid;
BEGIN
  FOR v_mission IN
    SELECT p_direct_mission WHERE p_direct_mission IS NOT NULL
    UNION
    SELECT mi.mission_id FROM mission_invoices mi WHERE mi.invoice_id = p_invoice_id
  LOOP
    PERFORM refresh_mission_status(v_mission);
  END LOOP;
END;
$$;

-- Remplace l'ancienne logique (statuts 'sent' / 'paid' inexistants)
CREATE OR REPLACE FUNCTION public.update_mission_invoice_status()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $$
BEGIN
  IF TG_OP IN ('UPDATE', 'DELETE') THEN
    PERFORM refresh_mission_status(OLD.mission_id);
  END IF;
  IF TG_OP IN ('INSERT', 'UPDATE') THEN
    PERFORM refresh_mission_status(NEW.mission_id);
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$;

-- Remplace l'ancienne logique (ne voyait que mission_invoices, ignorait la part restant à facturer)
CREATE OR REPLACE FUNCTION public.check_mission_payment_status()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $$
DECLARE
  v_invoice uuid;
  v_direct uuid;
BEGIN
  FOR v_invoice IN
    SELECT DISTINCT x FROM unnest(ARRAY[
      CASE WHEN TG_OP <> 'DELETE' THEN NEW.invoice_id END,
      CASE WHEN TG_OP <> 'INSERT' THEN OLD.invoice_id END
    ]) AS x WHERE x IS NOT NULL
  LOOP
    SELECT mission_id INTO v_direct FROM invoices WHERE id = v_invoice;
    PERFORM refresh_missions_of_invoice(v_invoice, v_direct);
  END LOOP;
  RETURN COALESCE(NEW, OLD);
END;
$$;

-- Nouveau : un changement de statut de facture (envoi, annulation, payée,
-- corbeille) ou de lien mission met la mission à jour
CREATE OR REPLACE FUNCTION public.refresh_mission_from_invoice()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.mission_id IS DISTINCT FROM NEW.mission_id THEN
    PERFORM refresh_mission_status(OLD.mission_id);
  END IF;
  PERFORM refresh_missions_of_invoice(NEW.id, NEW.mission_id);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS invoice_refresh_mission_status_trigger ON public.invoices;
CREATE TRIGGER invoice_refresh_mission_status_trigger
  AFTER INSERT OR UPDATE OF status, mission_id, deleted_at ON public.invoices
  FOR EACH ROW EXECUTE FUNCTION public.refresh_mission_from_invoice();

-- ---------------------------------------------------------------------------
-- 5. Un deal qui a une mission ne peut pas être supprimé définitivement
--    (avant : la suppression du deal supprimait sa mission en cascade)
-- ---------------------------------------------------------------------------
ALTER TABLE public.missions DROP CONSTRAINT IF EXISTS missions_deal_id_fkey;
ALTER TABLE public.missions
  ADD CONSTRAINT missions_deal_id_fkey FOREIGN KEY (deal_id) REFERENCES public.deals(id) ON DELETE RESTRICT;

-- ---------------------------------------------------------------------------
-- 6. Rattrapage : factures envoyées déjà entièrement encaissées
--    (la mise à jour déclenche aussi la mise à jour de leurs missions)
-- ---------------------------------------------------------------------------
UPDATE public.invoices i
SET status = 'payee'
WHERE i.status = 'envoyee'
  AND i.deleted_at IS NULL
  AND i.amount_due > 0
  AND public.invoice_collected_amount(i.id) >= i.amount_due - 0.009;

COMMIT;
