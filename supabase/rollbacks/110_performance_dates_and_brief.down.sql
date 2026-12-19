-- Retour arrière de 110 (supprime les dates de prestation et les briefs libres saisis)
BEGIN;
DROP TRIGGER IF EXISTS missions_attach_performance_dates ON public.missions;
DROP TRIGGER IF EXISTS missions_inherit_brief ON public.missions;
DROP FUNCTION IF EXISTS public.mission_attach_performance_dates();
DROP FUNCTION IF EXISTS public.mission_inherit_brief_from_deal();
DROP TABLE IF EXISTS public.performance_dates;
ALTER TABLE public.missions DROP COLUMN IF EXISTS brief_notes;
ALTER TABLE public.deals DROP COLUMN IF EXISTS brief_notes;
COMMIT;
