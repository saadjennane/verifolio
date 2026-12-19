-- 110 — Dates de prestation et brief (mentalisme)
--
-- Décisions de l'utilisateur (2026-12-19) :
--  - Un deal porte un brief libre (note) en plus des briefs questionnaire existants.
--  - Une prestation de mentalisme a une ou plusieurs dates, avec heure, lieu et note
--    optionnels. Les dates sont inscrites dans l'agenda (Verifolio + Google Agenda).
--  - Quand le deal devient une mission, la mission reprend le brief et les dates.
--
-- Ajouts uniquement : rien n'est supprimé ni modifié dans les données existantes.
-- Idempotente. Retour arrière : supabase/rollbacks/110_performance_dates_and_brief.down.sql

BEGIN;

-- 1. Brief libre sur le deal et la mission (la mission en reçoit une copie à sa création)
ALTER TABLE public.deals ADD COLUMN IF NOT EXISTS brief_notes text;
ALTER TABLE public.missions ADD COLUMN IF NOT EXISTS brief_notes text;
COMMENT ON COLUMN public.deals.brief_notes IS 'Brief libre saisi par l''utilisateur (en plus des briefs questionnaire)';
COMMENT ON COLUMN public.missions.brief_notes IS 'Brief libre, copié depuis le deal à la création de la mission';

-- 2. Dates de prestation
CREATE TABLE IF NOT EXISTS public.performance_dates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  deal_id uuid REFERENCES public.deals(id) ON DELETE CASCADE,
  mission_id uuid REFERENCES public.missions(id) ON DELETE SET NULL,
  performance_date date NOT NULL,
  start_time time,
  location text,
  note text,
  google_event_id text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.performance_dates IS 'Dates de prestation (jour J) d''un deal ou d''une mission, inscrites à l''agenda';
COMMENT ON COLUMN public.performance_dates.start_time IS 'Heure de début (heure du Maroc), optionnelle : sans heure = journée entière';
COMMENT ON COLUMN public.performance_dates.google_event_id IS 'Événement Google Agenda créé pour cette date';

CREATE INDEX IF NOT EXISTS idx_performance_dates_user_date ON public.performance_dates (user_id, performance_date);
CREATE INDEX IF NOT EXISTS idx_performance_dates_deal ON public.performance_dates (deal_id);
CREATE INDEX IF NOT EXISTS idx_performance_dates_mission ON public.performance_dates (mission_id);

ALTER TABLE public.performance_dates ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS performance_dates_owner ON public.performance_dates;
CREATE POLICY performance_dates_owner ON public.performance_dates
  FOR ALL USING (user_id = (SELECT auth.uid())) WITH CHECK (user_id = (SELECT auth.uid()));

DROP TRIGGER IF EXISTS performance_dates_updated_at ON public.performance_dates;
CREATE TRIGGER performance_dates_updated_at
  BEFORE UPDATE ON public.performance_dates
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

-- 3. La mission reprend le brief et les dates du deal
CREATE OR REPLACE FUNCTION public.mission_inherit_brief_from_deal()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $$
BEGIN
  IF NEW.brief_notes IS NULL AND NEW.deal_id IS NOT NULL THEN
    SELECT d.brief_notes INTO NEW.brief_notes FROM deals d WHERE d.id = NEW.deal_id;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS missions_inherit_brief ON public.missions;
CREATE TRIGGER missions_inherit_brief
  BEFORE INSERT ON public.missions
  FOR EACH ROW EXECUTE FUNCTION public.mission_inherit_brief_from_deal();

CREATE OR REPLACE FUNCTION public.mission_attach_performance_dates()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $$
BEGIN
  IF NEW.deal_id IS NOT NULL THEN
    UPDATE performance_dates
       SET mission_id = NEW.id
     WHERE deal_id = NEW.deal_id AND mission_id IS NULL AND user_id = NEW.user_id;
  END IF;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS missions_attach_performance_dates ON public.missions;
CREATE TRIGGER missions_attach_performance_dates
  AFTER INSERT ON public.missions
  FOR EACH ROW EXECUTE FUNCTION public.mission_attach_performance_dates();

COMMIT;
