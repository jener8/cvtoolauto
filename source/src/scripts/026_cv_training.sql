-- Train my CV Writer — additive schema.
-- Creates one new table; does not touch existing tables or data.
-- Run in Supabase Dashboard → SQL Editor. Pair: 026_cv_training_down.sql
--
-- Privacy model: every app account shares the Supabase service user (RLS on user_id),
-- so rows are additionally scoped by owner_username, which the server always sets from
-- the signed-in CV session (never from the request body).

CREATE TABLE IF NOT EXISTS public.cv_training_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  owner_username text NOT NULL,
  -- core_instructions: one row per saved version (status active = current)
  -- learning: evidence, preferences, rules, strategies, application learnings
  -- role_category: user-defined role categories
  kind text NOT NULL DEFAULT 'learning'
    CHECK (kind IN ('core_instructions', 'learning', 'role_category')),
  category text NOT NULL DEFAULT 'writing_preference',
  title text NOT NULL DEFAULT '',
  content text NOT NULL DEFAULT '',
  source text NOT NULL DEFAULT 'manual',
  source_excerpt text,
  rationale text,
  effect text,
  scope text NOT NULL DEFAULT 'global' CHECK (scope IN ('global', 'roles')),
  role_categories text[] NOT NULL DEFAULT '{}',
  status text NOT NULL DEFAULT 'active'
    CHECK (status IN ('proposed', 'active', 'inactive')),
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  resume_version_id text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_cv_training_owner_kind_status
  ON public.cv_training_entries (owner_username, kind, status);

ALTER TABLE public.cv_training_entries ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "cv_training_select_authenticated" ON public.cv_training_entries;
DROP POLICY IF EXISTS "cv_training_insert_authenticated" ON public.cv_training_entries;
DROP POLICY IF EXISTS "cv_training_update_authenticated" ON public.cv_training_entries;
DROP POLICY IF EXISTS "cv_training_delete_authenticated" ON public.cv_training_entries;

CREATE POLICY "cv_training_select_authenticated"
  ON public.cv_training_entries FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

CREATE POLICY "cv_training_insert_authenticated"
  ON public.cv_training_entries FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "cv_training_update_authenticated"
  ON public.cv_training_entries FOR UPDATE TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "cv_training_delete_authenticated"
  ON public.cv_training_entries FOR DELETE TO authenticated
  USING (auth.uid() = user_id);

-- Expose the table to the API for signed-in (authenticated) clients only.
-- Needed on projects where new tables are not exposed to the Data API automatically.
GRANT SELECT, INSERT, UPDATE, DELETE ON public.cv_training_entries TO authenticated;
REVOKE ALL ON public.cv_training_entries FROM anon;

NOTIFY pgrst, 'reload schema';
