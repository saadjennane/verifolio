-- Migration 102: Statuts Accepté / Refusé sur les devis
--
-- L'interface, l'API (/api/quotes/bulk) et l'assistant (update_quote_status)
-- proposent déjà 'accepted' et 'refused', mais la contrainte d'origine
-- (001) n'autorisait que 'brouillon' et 'envoye' : le changement échouait.
-- « Expiré » n'est pas stocké : il est calculé (envoyé + date de validité dépassée).

ALTER TABLE quotes DROP CONSTRAINT IF EXISTS quotes_status_check;
ALTER TABLE quotes ADD CONSTRAINT quotes_status_check
  CHECK (status IN ('brouillon', 'envoye', 'accepted', 'refused'));
