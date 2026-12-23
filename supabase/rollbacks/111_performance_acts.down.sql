-- Retour arrière de 111 (supprime la bibliothèque de numéros et les sets saisis)
BEGIN;
DROP TABLE IF EXISTS public.performance_date_acts;
DROP TABLE IF EXISTS public.performance_acts;
COMMIT;
