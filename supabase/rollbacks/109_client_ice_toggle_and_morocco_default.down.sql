-- Retour arrière de 109_client_ice_toggle_and_morocco_default.sql (à lancer à la main, après sauvegarde).
-- Retire le choix d'afficher l'ICE (les documents réaffichent l'ICE du client) et remet 'FR'
-- comme pays par défaut. Les pays déjà enregistrés sur les clients ne changent pas.

BEGIN;

ALTER TABLE quotes DROP COLUMN IF EXISTS show_client_ice;
ALTER TABLE invoices DROP COLUMN IF EXISTS show_client_ice;
ALTER TABLE clients ALTER COLUMN country SET DEFAULT 'FR';

COMMIT;
