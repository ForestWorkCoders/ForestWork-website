-- #497 (WL39a): the old StreamElements viewer points, one row per Twitch viewer, claimable later (#499).
--
-- This migration creates the EMPTY table only. The real rows (Twitch usernames + balances) are not in this
-- repo because the repo is public; they are loaded by a private SQL file applied separately, on EaglePB2's yes.
-- Nothing reads the table yet.
--
-- How standardized_coins was computed from raw_points (one-off script, run before the import):
--   P_max = highest raw_points among the viewers (the streamer's own account is excluded)
--   standardized_coins = 20 + floor(480 * sqrt(raw_points / P_max))
--   i.e. a floor of 20, a cap of 500, square-root smoothing so that the top viewers do not dwarf the tail.
--
-- claimed_by references member_profiles(discord_id): that is the member key every member table uses
-- (member_profiles' primary key; member_linked_accounts.discord_id is the same). discord_users is a Discord
-- cache that can be refreshed or pruned; member_profiles is the member. Default ON DELETE (no action): a
-- member who claimed points cannot be deleted by accident, and a claim is never silently unset.
--
-- One member claims at most one row (decided by EaglePB2): a unique index on claimed_by.
--
-- Purely additive (new table, nothing else touched).
--
-- ROLLBACK:
--   DROP TABLE public.streamelements_points;

BEGIN;

CREATE TABLE public.streamelements_points (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  twitch_username text NOT NULL,
  raw_points integer NOT NULL CHECK (raw_points >= 0),
  standardized_coins integer NOT NULL CHECK (standardized_coins >= 0),
  twitch_user_id text,
  claimed_by bigint REFERENCES public.member_profiles (discord_id),
  claimed_at timestamptz,
  CONSTRAINT streamelements_points_username_lower CHECK (twitch_username = lower(twitch_username)),
  CONSTRAINT streamelements_points_username_unique UNIQUE (twitch_username),
  CONSTRAINT streamelements_points_claim_pair CHECK ((claimed_by IS NULL) = (claimed_at IS NULL))
);

-- One Twitch account can be recorded on one row only (null until a claim stores it)
CREATE UNIQUE INDEX streamelements_points_twitch_user_id_key
  ON public.streamelements_points (twitch_user_id) WHERE twitch_user_id IS NOT NULL;

-- One member claims at most one row
CREATE UNIQUE INDEX streamelements_points_claimed_by_key
  ON public.streamelements_points (claimed_by) WHERE claimed_by IS NOT NULL;

COMMENT ON INDEX public.streamelements_points_claimed_by_key IS 'One member claims at most one row';
COMMENT ON TABLE public.streamelements_points IS 'Old StreamElements viewer points, loaded once from a private file (the repo is public). standardized_coins = 20 + floor(480 * sqrt(raw_points / P_max)), P_max = highest raw_points. A member claims a row after linking the verified Twitch account (#499). Server-only.';
COMMENT ON COLUMN public.streamelements_points.twitch_username IS 'Twitch login at export time, lower-cased. Names change, so a claim matches on twitch_user_id once it is stored';
COMMENT ON COLUMN public.streamelements_points.raw_points IS 'Points balance in the StreamElements export';
COMMENT ON COLUMN public.streamelements_points.standardized_coins IS '林間幣 granted on claim, normalised from raw_points (formula in the table comment)';
COMMENT ON COLUMN public.streamelements_points.twitch_user_id IS 'Twitch account id, null at import; the claim stores it';
COMMENT ON COLUMN public.streamelements_points.claimed_by IS 'Member who claimed the row (member_profiles.discord_id). One member claims at most one row (unique). Null = unclaimed; set together with claimed_at';
COMMENT ON COLUMN public.streamelements_points.claimed_at IS 'When the row was claimed. Null = unclaimed; set together with claimed_by';

-- Server-only, like member_linked_accounts: RLS on, no policy, nothing for anon/authenticated
ALTER TABLE public.streamelements_points ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.streamelements_points FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.streamelements_points TO service_role;
REVOKE ALL ON SEQUENCE public.streamelements_points_id_seq FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SEQUENCE public.streamelements_points_id_seq TO service_role;

COMMIT;
