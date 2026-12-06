-- Reverts 026_cv_training.sql. Deletes all stored CV training — export it first.
DROP TABLE IF EXISTS public.cv_training_entries;
NOTIFY pgrst, 'reload schema';
