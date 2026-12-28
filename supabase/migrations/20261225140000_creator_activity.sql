-- #500, item 1: what the daily creator activity check stores, per linked account.
--
-- Five new columns on member_linked_accounts. is_active / last_active_at already exist (20261224130000).
--   creator_override   the owner's manual switch: auto (default) | on | off. Set by hand; the job never writes it.
--                      A page shows creator tabs when it is 'on', or 'auto' with creator_since set.
--   creator_since      when the account first qualified; NULL = not yet. Never cleared by going quiet.
--   live_days          distinct Taipei days the job saw a stream (at most 10, the threshold).
--   channel            cached channel data: login, display_name, avatar_url, broadcaster_type, live_since (at the last check).
--                      NULL = never checked, or the provider no longer lists the account.
--   activity_checked_at  last check by the job (last_checked_at is also written by the Discord link refresh).
--
-- Purely additive. The table stays server-only (RLS on, no policy, grants on the table cover the new columns).
--
-- DEPLOY: apply BEFORE the app version that ships with it. That code resets these columns when it saves a link,
-- so without them every new or changed account link fails. Old code ignores the columns: applying early is safe.
--
-- PRE-CHECK (read-only; must return 0 rows):
--   SELECT column_name FROM information_schema.columns
--    WHERE table_schema = 'public' AND table_name = 'member_linked_accounts'
--      AND column_name IN ('creator_override', 'creator_since', 'live_days', 'channel', 'activity_checked_at');
--
-- ROLLBACK (roll the app back and unschedule fw-creator-activity first; creator_override and live_days are not
-- recoverable from Twitch, export them first:
-- SELECT id, creator_override, creator_since, live_days FROM public.member_linked_accounts;):
--   ALTER TABLE public.member_linked_accounts
--     DROP COLUMN creator_override, DROP COLUMN creator_since, DROP COLUMN live_days,
--     DROP COLUMN channel, DROP COLUMN activity_checked_at;

BEGIN;

ALTER TABLE public.member_linked_accounts
  ADD COLUMN creator_override text NOT NULL DEFAULT 'auto' CONSTRAINT member_linked_accounts_creator_override_check CHECK (creator_override IN ('auto', 'on', 'off')),
  ADD COLUMN creator_since timestamptz,
  ADD COLUMN live_days date[] NOT NULL DEFAULT '{}',
  ADD COLUMN channel jsonb,
  ADD COLUMN activity_checked_at timestamptz;

COMMENT ON COLUMN public.member_linked_accounts.creator_override IS 'Owner''s manual switch for creator tabs: auto | on | off. Set by hand, never by the job';
COMMENT ON COLUMN public.member_linked_accounts.creator_since IS 'When the account first qualified as a creator; NULL = not yet. Stays set';
COMMENT ON COLUMN public.member_linked_accounts.live_days IS 'Distinct Asia/Taipei days with a stream seen by the daily check, at most 10';
COMMENT ON COLUMN public.member_linked_accounts.channel IS 'Cached channel data from the last daily check (live_since = live at that moment); NULL = not checked or account gone';
COMMENT ON COLUMN public.member_linked_accounts.activity_checked_at IS 'Last daily activity check';
COMMENT ON COLUMN public.member_linked_accounts.last_checked_at IS 'Last refresh from Discord';

-- Checks: any failure rolls the whole migration back
DO $$
BEGIN
  IF has_table_privilege('anon', 'public.member_linked_accounts', 'SELECT')
     OR has_table_privilege('authenticated', 'public.member_linked_accounts', 'SELECT') THEN
    RAISE EXCEPTION 'member_linked_accounts must not be readable by anon/authenticated';
  END IF;
END $$;

COMMIT;
