-- #433 (WL32): when a member's own Discord banner was last looked up (GET /users/{id}).
--
-- The hourly member sync cannot see the user's own banner (it is not in the guild member list), so a daily pass
-- (/api/cron/sync-members?left=1) fetches it by ID, oldest check first. synced_at changes every hour, so the
-- rotation needs its own column. NULL = never checked (goes first).
--
-- Additive (one nullable column). Apply BEFORE the deploy that selects/updates it.
-- ROLLBACK: ALTER TABLE public.discord_users DROP COLUMN banner_checked_at;

BEGIN;

ALTER TABLE public.discord_users
  ADD COLUMN IF NOT EXISTS banner_checked_at timestamptz;

COMMENT ON COLUMN public.discord_users.banner_checked_at IS 'When the member''s own Discord banner was last looked up by ID (daily banner pass), NULL = never';

COMMIT;
