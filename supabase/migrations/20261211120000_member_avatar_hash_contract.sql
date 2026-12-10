-- #365, step 2 of 2 (contract): finish the member table clean-up.
--
-- * drops the participant_data compatibility view
-- * created_at becomes the Discord account creation date, generated from discord_id (nothing writes it)
-- * drops discord_users.avatar_url (the hash in `avatar` replaced it)
--
-- RELEASE ORDER: apply this only AFTER the website deploy that reads/writes `avatar` is live, and after
-- 20261210120000_member_avatar_hash_expand.sql. Run before the deploy, it would drop the column the old code still uses.
--
-- NOT freely reversible. The old created_at values were the insert times of the bulk member syncs (not the account
-- date); they are gone after this. ROLLBACK, if ever needed:
--   ALTER TABLE public.discord_users DROP COLUMN created_at;
--   ALTER TABLE public.discord_users ADD COLUMN created_at timestamptz NOT NULL DEFAULT now();
--   ALTER TABLE public.discord_users ADD COLUMN avatar_url text;
--   UPDATE public.discord_users SET avatar_url = public.discord_avatar_url(discord_id, avatar) WHERE avatar IS NOT NULL;
--   and recreate the view from section 3 of 20261128002952_discord_users.sql.

BEGIN;

-- 0. Nothing may still depend on what is dropped. DROP VIEW / DROP COLUMN below have no CASCADE, so a dependent
--    view or index stops the migration instead of disappearing. A cron job is not a catalog dependency, so look.
DO $$
DECLARE
  jobs text;
BEGIN
  IF to_regclass('cron.job') IS NOT NULL THEN
    EXECUTE $q$SELECT string_agg(jobid || ' ' || coalesce(jobname, ''), ', ')
                FROM cron.job
                WHERE active AND command ~* '(participant_data|profile_img|avatar_url)'$q$ INTO jobs;
    IF jobs IS NOT NULL THEN
      RAISE EXCEPTION 'active pg_cron job(s) still use participant_data / profile_img / avatar_url: %', jobs;
    END IF;
  END IF;
END $$;

-- 0b. Last chance for avatar_url: rows the old code wrote between the expand step and the deploy have a URL but no hash.
UPDATE public.discord_users
SET avatar = substring(
  avatar_url FROM '^https://cdn\.discordapp\.com/avatars/' || discord_id || '/((?:a_)?[0-9a-f]{32})\.(?:png|gif)$'
)
WHERE avatar IS NULL AND avatar_url IS NOT NULL;

-- 1. The compatibility view (it also selects created_at, so it goes before the column swap).
DROP VIEW public.participant_data;

-- 2. created_at = when the Discord account was created: the timestamp inside the snowflake ID.
ALTER TABLE public.discord_users DROP COLUMN created_at;
ALTER TABLE public.discord_users
  ADD COLUMN created_at timestamptz GENERATED ALWAYS AS (to_timestamp(((discord_id >> 22) + 1420070400000) / 1000.0)) STORED NOT NULL;
COMMENT ON COLUMN public.discord_users.created_at IS 'Discord account creation date, generated from discord_id';

-- 3. The URL column. Its replacement is `avatar` (hash), added by the expand step.
ALTER TABLE public.discord_users DROP COLUMN avatar_url;

-- 4. Prove the end state.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                 WHERE table_schema = 'public' AND table_name = 'discord_users'
                   AND column_name = 'created_at' AND is_generated = 'ALWAYS') THEN
    RAISE EXCEPTION 'discord_users.created_at is not generated';
  END IF;
  IF to_regclass('public.participant_data') IS NOT NULL THEN
    RAISE EXCEPTION 'public.participant_data still exists';
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns
             WHERE table_schema = 'public' AND table_name = 'discord_users' AND column_name = 'avatar_url') THEN
    RAISE EXCEPTION 'discord_users.avatar_url still exists';
  END IF;
  -- Discord's first possible account: ID 0 = 2015-01-01 00:00:00 UTC
  IF (SELECT to_timestamp(((0::bigint >> 22) + 1420070400000) / 1000.0)) <> '2015-01-01 00:00:00+00' THEN
    RAISE EXCEPTION 'created_at formula is off';
  END IF;
END $$;

COMMIT;
