-- #496 (WL39d), contract half: drop the old wallet columns, now that v5.37 (which no longer reads them) is live.
-- All 1,268 prod rows held 0 in all three, so no balance is lost. Nothing else referenced them (no view,
-- function, cron job, policy or trigger). Also guards the two remaining balances against going negative.
-- Applied to prod 2026-12-25 on EaglePB2's yes (prod history name: wallet_contract).
--
-- ROLLBACK (the dropped values were all 0):
--   ALTER TABLE public.member_profiles DROP CONSTRAINT member_profiles_forest_coins_nonneg,
--     DROP CONSTRAINT member_profiles_nitro_crystals_nonneg,
--     ADD COLUMN server_coins integer NOT NULL DEFAULT 0, ADD COLUMN reputation integer NOT NULL DEFAULT 0,
--     ADD COLUMN twitch_coins integer NOT NULL DEFAULT 0;

BEGIN;

ALTER TABLE public.member_profiles
  DROP COLUMN server_coins,
  DROP COLUMN reputation,
  DROP COLUMN twitch_coins;

ALTER TABLE public.member_profiles
  ADD CONSTRAINT member_profiles_forest_coins_nonneg CHECK (forest_coins >= 0),
  ADD CONSTRAINT member_profiles_nitro_crystals_nonneg CHECK (nitro_crystals >= 0);

COMMIT;
