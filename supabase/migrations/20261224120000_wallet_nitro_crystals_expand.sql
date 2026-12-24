-- #496 (WL39d), expand half: add nitro_crystals next to the old wallet columns.
-- forest_coins is 林間幣; reputation, server_coins and twitch_coins are dropped by a later migration,
-- only after the code that stops selecting them is live.

BEGIN;

ALTER TABLE public.member_profiles
  ADD COLUMN nitro_crystals integer NOT NULL DEFAULT 0;

COMMENT ON COLUMN public.member_profiles.forest_coins   IS '林間幣, the site currency.';
COMMENT ON COLUMN public.member_profiles.nitro_crystals IS 'Nitro crystals: 1 per boosted Discord month, spendable later, so it can differ from the months boosted. What credits them is decided by the XP study (#359).';

COMMIT;
