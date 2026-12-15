-- 109 : ICE du client optionnel sur chaque devis / facture, et Maroc comme pays par défaut
--
-- - quotes.show_client_ice / invoices.show_client_ice : afficher (true, par défaut) ou masquer
--   l'ICE du client sur le document. Les documents existants gardent l'affichage actuel.
-- - clients.country : 'MA' par défaut pour les nouveaux clients (au lieu de 'FR').
--   Les clients existants ne sont pas modifiés ici.

BEGIN;

ALTER TABLE quotes ADD COLUMN IF NOT EXISTS show_client_ice BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS show_client_ice BOOLEAN NOT NULL DEFAULT true;

COMMENT ON COLUMN quotes.show_client_ice IS 'Afficher l''ICE du client sur le devis';
COMMENT ON COLUMN invoices.show_client_ice IS 'Afficher l''ICE du client sur la facture';

ALTER TABLE clients ALTER COLUMN country SET DEFAULT 'MA';

COMMIT;
