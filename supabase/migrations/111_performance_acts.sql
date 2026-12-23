-- 111 — Sets de numéros (mentalisme)
--
-- Décisions de l'utilisateur (2026-12-23) :
--  - Une bibliothèque de numéros réutilisables (nom, durée, note). Le matériel
--    s'y rattachera à l'étape suivante.
--  - Chaque date de prestation a son set : des numéros de la bibliothèque, dans
--    un ordre. Une nouvelle date reprend le set de la date précédente du deal
--    (fait par l'application).
--
-- Ajouts uniquement : rien n'est supprimé ni modifié dans les données existantes.
-- Idempotente. Retour arrière : supabase/rollbacks/111_performance_acts.down.sql

BEGIN;

-- 1. Bibliothèque de numéros
CREATE TABLE IF NOT EXISTS public.performance_acts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (length(btrim(name)) > 0),
  duration_min integer CHECK (duration_min IS NULL OR duration_min > 0),
  note text,
  archived_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.performance_acts IS 'Bibliothèque de numéros (mentalisme), réutilisés dans les sets des dates de prestation';
COMMENT ON COLUMN public.performance_acts.archived_at IS 'Numéro retiré de la bibliothèque mais conservé dans les sets où il a servi';

CREATE INDEX IF NOT EXISTS idx_performance_acts_user ON public.performance_acts (user_id);

ALTER TABLE public.performance_acts ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS performance_acts_owner ON public.performance_acts;
CREATE POLICY performance_acts_owner ON public.performance_acts
  FOR ALL USING (user_id = (SELECT auth.uid())) WITH CHECK (user_id = (SELECT auth.uid()));

DROP TRIGGER IF EXISTS performance_acts_updated_at ON public.performance_acts;
CREATE TRIGGER performance_acts_updated_at
  BEFORE UPDATE ON public.performance_acts
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

-- 2. Set d'une date : numéros ordonnés
CREATE TABLE IF NOT EXISTS public.performance_date_acts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  performance_date_id uuid NOT NULL REFERENCES public.performance_dates(id) ON DELETE CASCADE,
  act_id uuid NOT NULL REFERENCES public.performance_acts(id) ON DELETE RESTRICT,
  position integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (performance_date_id, act_id)
);

COMMENT ON TABLE public.performance_date_acts IS 'Set de numéros d''une date de prestation, dans l''ordre (position)';

CREATE INDEX IF NOT EXISTS idx_performance_date_acts_date ON public.performance_date_acts (performance_date_id, position);
CREATE INDEX IF NOT EXISTS idx_performance_date_acts_act ON public.performance_date_acts (act_id);

ALTER TABLE public.performance_date_acts ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS performance_date_acts_owner ON public.performance_date_acts;
CREATE POLICY performance_date_acts_owner ON public.performance_date_acts
  FOR ALL USING (user_id = (SELECT auth.uid())) WITH CHECK (user_id = (SELECT auth.uid()));

COMMIT;
