-- Add first_tour_status flag to track first-login guided tour completion.
-- Defaults to FALSE for new signups; run scripts/seed-first-tour-done.mjs to mark existing members TRUE.
BEGIN;

ALTER TABLE public.members
  ADD COLUMN IF NOT EXISTS first_tour_status BOOLEAN NOT NULL DEFAULT FALSE;

COMMIT;
