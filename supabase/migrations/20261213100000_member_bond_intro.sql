-- #426 (WL28): member-written bond status (羈絆, <= 128 chars) and intro (<= 190 chars), edited from Discord.
--
-- Additive only: two nullable columns, old code keeps working. NULL = not set; an empty string is never stored
-- (the app trims and turns '' into NULL, the CHECKs enforce it). Length is char_length = code points, the same
-- count as server/utils/memberText.ts. The table stays server-only (RLS on, no new grants).
--
-- ROLLBACK:
--   ALTER TABLE public.member_profiles DROP COLUMN bond_status, DROP COLUMN intro;   -- also drops the CHECKs

BEGIN;

ALTER TABLE public.member_profiles
  ADD COLUMN bond_status text NULL,
  ADD COLUMN intro text NULL,
  ADD CONSTRAINT member_profiles_bond_status_len CHECK (char_length(bond_status) BETWEEN 1 AND 128),
  ADD CONSTRAINT member_profiles_intro_len CHECK (char_length(intro) BETWEEN 1 AND 190);

COMMENT ON COLUMN public.member_profiles.bond_status IS '羈絆: free text written by the member, 1..128 chars, NULL when not set. Edited with /profile edit';
COMMENT ON COLUMN public.member_profiles.intro IS 'Self-introduction written by the member, 1..190 chars, NULL when not set. Edited with /profile edit';

-- Checks: any failure rolls the whole migration back (constraints are inspected, no rows are inserted)
DO $$
BEGIN
  IF (SELECT count(*) FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'member_profiles'
        AND column_name IN ('bond_status', 'intro') AND data_type = 'text' AND is_nullable = 'YES') <> 2 THEN
    RAISE EXCEPTION 'bond_status / intro columns missing or wrong';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.member_profiles'::regclass
                 AND conname = 'member_profiles_bond_status_len' AND pg_get_constraintdef(oid) LIKE '%1%128%') THEN
    RAISE EXCEPTION 'bond_status check missing or wrong';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.member_profiles'::regclass
                 AND conname = 'member_profiles_intro_len' AND pg_get_constraintdef(oid) LIKE '%1%190%') THEN
    RAISE EXCEPTION 'intro check missing or wrong';
  END IF;
  IF has_table_privilege('anon', 'public.member_profiles', 'SELECT')
     OR has_table_privilege('authenticated', 'public.member_profiles', 'SELECT') THEN
    RAISE EXCEPTION 'member_profiles readable by anon/authenticated';
  END IF;
END $$;

COMMIT;
