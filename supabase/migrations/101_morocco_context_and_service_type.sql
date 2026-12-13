-- Migration 101: Contexte Maroc figé + type de prestation (Conseil / Mentalisme)
--
-- 1. Devise MAD et TVA 20 % par défaut partout (les documents existants ne sont PAS modifiés)
-- 2. Champs légaux marocains (ICE, IF, RC, Patente, CNSS, Capital) créés pour l'entreprise
-- 3. Colonne service_type sur deals, propositions, devis, factures, missions
--    + héritage automatique : deal -> devis / proposition / mission, devis|mission -> facture
--
-- Idempotente : peut être rejouée sans effet de bord.

-- ============================================================================
-- PART 1: DEVISE ET TVA PAR DÉFAUT
-- ============================================================================

ALTER TABLE IF EXISTS companies ALTER COLUMN default_currency SET DEFAULT 'MAD';
ALTER TABLE IF EXISTS companies ALTER COLUMN default_tax_rate SET DEFAULT 20.00;
ALTER TABLE IF EXISTS deals     ALTER COLUMN currency SET DEFAULT 'MAD';
ALTER TABLE IF EXISTS quotes    ALTER COLUMN devise SET DEFAULT 'MAD';
ALTER TABLE IF EXISTS invoices  ALTER COLUMN devise SET DEFAULT 'MAD';

-- Réglages entreprise : on fige MAD / 20 %
UPDATE companies
SET default_currency = 'MAD',
    default_tax_rate = 20.00
WHERE default_currency IS DISTINCT FROM 'MAD'
   OR default_tax_rate IS DISTINCT FROM 20.00;

-- ============================================================================
-- PART 2: CHAMPS LÉGAUX MAROCAINS (scope company)
-- Les clés contiennent les mots-clés reconnus par le pied de page PDF
-- (ice, if, rc, patente, cnss, capital). Un champ n'est créé que si aucun
-- champ entreprise de même clé ou de même libellé n'existe déjà.
-- ============================================================================

INSERT INTO custom_fields (user_id, scope, key, label, field_type, is_active, is_visible_default)
SELECT c.user_id, 'company'::custom_field_scope, f.key, f.label, 'text'::custom_field_type, TRUE, TRUE
FROM companies c
CROSS JOIN (VALUES
  ('ice',     'ICE'),
  ('if',      'IF'),
  ('rc',      'RC'),
  ('patente', 'Patente'),
  ('cnss',    'CNSS'),
  ('capital', 'Capital social')
) AS f(key, label)
WHERE NOT EXISTS (
  SELECT 1 FROM custom_fields cf
  WHERE cf.user_id = c.user_id
    AND cf.scope = 'company'
    AND (lower(cf.key) = f.key OR lower(cf.label) = lower(f.label))
);

-- ============================================================================
-- PART 3: TYPE DE PRESTATION
-- ============================================================================

DO $$
DECLARE
  t TEXT;
  owner_col TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['deals', 'proposals', 'quotes', 'invoices', 'missions'] LOOP
    -- proposals is owned through owner_user_id, the other tables through user_id
    SELECT column_name INTO owner_col FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = t AND column_name IN ('user_id', 'owner_user_id')
     ORDER BY column_name = 'user_id' DESC LIMIT 1;
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = t) THEN
      EXECUTE format('ALTER TABLE %I ADD COLUMN IF NOT EXISTS service_type TEXT', t);
      EXECUTE format('ALTER TABLE %I DROP CONSTRAINT IF EXISTS %I', t, t || '_service_type_check');
      EXECUTE format(
        'ALTER TABLE %I ADD CONSTRAINT %I CHECK (service_type IS NULL OR service_type IN (''conseil'', ''mentalisme''))',
        t, t || '_service_type_check'
      );
      EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON %I (%I, service_type)', 'idx_' || t || '_service_type', t, owner_col);
    END IF;
  END LOOP;
END $$;

-- Héritage depuis le deal (devis, propositions, missions)
CREATE OR REPLACE FUNCTION inherit_service_type_from_deal()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.service_type IS NULL AND NEW.deal_id IS NOT NULL THEN
    SELECT d.service_type INTO NEW.service_type FROM deals d WHERE d.id = NEW.deal_id;
  END IF;
  RETURN NEW;
END;
$$;

-- Héritage pour les factures : depuis le devis, sinon depuis la mission
CREATE OR REPLACE FUNCTION inherit_service_type_for_invoice()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.service_type IS NULL AND NEW.quote_id IS NOT NULL THEN
    SELECT q.service_type INTO NEW.service_type FROM quotes q WHERE q.id = NEW.quote_id;
  END IF;
  IF NEW.service_type IS NULL AND NEW.mission_id IS NOT NULL THEN
    SELECT m.service_type INTO NEW.service_type FROM missions m WHERE m.id = NEW.mission_id;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_quotes_inherit_service_type ON quotes;
CREATE TRIGGER trg_quotes_inherit_service_type
  BEFORE INSERT OR UPDATE OF deal_id ON quotes
  FOR EACH ROW EXECUTE FUNCTION inherit_service_type_from_deal();

DROP TRIGGER IF EXISTS trg_missions_inherit_service_type ON missions;
CREATE TRIGGER trg_missions_inherit_service_type
  BEFORE INSERT OR UPDATE OF deal_id ON missions
  FOR EACH ROW EXECUTE FUNCTION inherit_service_type_from_deal();

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns
             WHERE table_schema = 'public' AND table_name = 'proposals' AND column_name = 'deal_id') THEN
    DROP TRIGGER IF EXISTS trg_proposals_inherit_service_type ON proposals;
    CREATE TRIGGER trg_proposals_inherit_service_type
      BEFORE INSERT OR UPDATE OF deal_id ON proposals
      FOR EACH ROW EXECUTE FUNCTION inherit_service_type_from_deal();
  END IF;
END $$;

DROP TRIGGER IF EXISTS trg_invoices_inherit_service_type ON invoices;
CREATE TRIGGER trg_invoices_inherit_service_type
  BEFORE INSERT OR UPDATE OF quote_id, mission_id ON invoices
  FOR EACH ROW EXECUTE FUNCTION inherit_service_type_for_invoice();

-- Quand on (re)qualifie un deal, propager aux documents liés encore non qualifiés
CREATE OR REPLACE FUNCTION propagate_deal_service_type()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.service_type IS NOT NULL AND NEW.service_type IS DISTINCT FROM OLD.service_type THEN
    UPDATE missions  SET service_type = NEW.service_type WHERE deal_id = NEW.id AND service_type IS NULL;
    UPDATE quotes    SET service_type = NEW.service_type WHERE deal_id = NEW.id AND service_type IS NULL;
    UPDATE proposals SET service_type = NEW.service_type WHERE deal_id = NEW.id AND service_type IS NULL;
    UPDATE invoices i SET service_type = NEW.service_type
      WHERE i.service_type IS NULL
        AND (i.quote_id IN (SELECT id FROM quotes WHERE deal_id = NEW.id)
          OR i.mission_id IN (SELECT id FROM missions WHERE deal_id = NEW.id));
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_deals_propagate_service_type ON deals;
CREATE TRIGGER trg_deals_propagate_service_type
  AFTER UPDATE OF service_type ON deals
  FOR EACH ROW EXECUTE FUNCTION propagate_deal_service_type();
