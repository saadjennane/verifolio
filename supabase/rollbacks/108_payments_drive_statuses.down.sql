-- Retour arrière de 108_payments_drive_statuses.sql (à lancer à la main, après sauvegarde).
-- Remet les fonctions d'origine (copiées de 000_baseline.sql), retire les nouveaux
-- déclencheurs et fonctions et remet la suppression en cascade deal → mission.
-- La colonne companies.overdue_after_days est conservée (sans effet si l'application ne la lit pas).
-- Les statuts déjà corrigés par la migration (factures payées, missions) ne sont pas remis en arrière.

BEGIN;

DROP TRIGGER IF EXISTS payment_sync_invoice_status_trigger ON public.payments;
DROP TRIGGER IF EXISTS invoice_refresh_mission_status_trigger ON public.invoices;

CREATE OR REPLACE FUNCTION public.update_mission_invoice_status() RETURNS trigger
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

CREATE OR REPLACE FUNCTION public.check_mission_payment_status() RETURNS trigger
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

DROP FUNCTION IF EXISTS public.refresh_mission_from_invoice();
DROP FUNCTION IF EXISTS public.sync_invoice_status_from_payment();
DROP FUNCTION IF EXISTS public.refresh_missions_of_invoice(uuid, uuid);
DROP FUNCTION IF EXISTS public.refresh_mission_status(uuid);
DROP FUNCTION IF EXISTS public.sync_invoice_status_for(uuid, boolean);
DROP FUNCTION IF EXISTS public.invoice_collected_amount(uuid);

ALTER TABLE public.missions DROP CONSTRAINT IF EXISTS missions_deal_id_fkey;
ALTER TABLE public.missions
  ADD CONSTRAINT missions_deal_id_fkey FOREIGN KEY (deal_id) REFERENCES public.deals(id) ON DELETE CASCADE;

COMMIT;
