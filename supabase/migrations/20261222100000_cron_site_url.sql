-- #446 (WL26f): the site URL that cron_jobs.call_sync calls is no longer written into the function.
-- It is read from Supabase Vault, secret name 'cron_site_url', next to 'cron_secret'. Why: the function used to hold
-- https://forestwork.vercel.app, so a local stack (pnpm db:start) that was ever given a 'cron_secret' would have sent
-- that bearer to production. Now no 'cron_site_url' = nothing is sent (a WARNING is raised), and a local stack never has one.
--
-- PRODUCTION STAYS THE SAME: this migration creates the Vault secret 'cron_site_url' = 'https://forestwork.vercel.app'
-- ONLY IF 'cron_secret' already exists and 'cron_site_url' does not. Production has 'cron_secret' (the hourly jobs
-- work today), a fresh local database never does, so production gets its value here and a local stack gets none.
-- If production's 'cron_secret' is missing when this runs, the jobs were not sending anything anyway; set the URL by hand:
--   select vault.create_secret('https://forestwork.vercel.app', 'cron_site_url');       -- change it later with vault.update_secret
-- The URL value is not a secret, but Vault is where the function already reads its other setting.
--
-- Everything else in call_sync is unchanged: same signature, grants, 330 s timeout, bearer header, warning text for a missing
-- 'cron_secret'. The four fw-sync-* jobs are not touched. A trailing "/" on the stored URL is ignored; a value that does not
-- start with http:// or https:// sends nothing.
--
-- ROLLBACK: re-run the CREATE OR REPLACE FUNCTION in 20261214100000_cron_sync_schedule.sql; optionally
--   delete from vault.secrets where name = 'cron_site_url';

BEGIN;

CREATE OR REPLACE FUNCTION cron_jobs.call_sync(p_path text, p_params jsonb DEFAULT '{}'::jsonb)
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_secret text;
  v_site text;
BEGIN
  SELECT decrypted_secret INTO v_secret FROM vault.decrypted_secrets WHERE name = 'cron_secret' LIMIT 1;

  IF v_secret IS NULL OR v_secret = '' THEN
    RAISE WARNING 'cron_jobs.call_sync: Vault secret "cron_secret" is missing; nothing was sent to %', p_path;
    RETURN NULL;
  END IF;

  SELECT decrypted_secret INTO v_site FROM vault.decrypted_secrets WHERE name = 'cron_site_url' LIMIT 1;

  IF v_site IS NULL OR v_site !~ '^https?://[^/]' THEN
    RAISE WARNING 'cron_jobs.call_sync: Vault secret "cron_site_url" is missing or not an http(s) URL; nothing was sent to %', p_path;
    RETURN NULL;
  END IF;

  RETURN net.http_get(
    url := rtrim(v_site, '/') || p_path,
    params := p_params,
    headers := jsonb_build_object('Authorization', 'Bearer ' || v_secret),
    timeout_milliseconds := 330000
  );
END;
$$;

REVOKE ALL ON FUNCTION cron_jobs.call_sync(text, jsonb) FROM PUBLIC, anon, authenticated;

COMMENT ON FUNCTION cron_jobs.call_sync(text, jsonb) IS
  'Queues a bearer-authenticated GET to the site (pg_net). Reads Vault secrets cron_secret and cron_site_url; sends nothing and warns if either is missing. Called by the fw-sync-* pg_cron jobs.';

-- Production keeps calling the same site: it already has cron_secret, so give it the URL it used to have built in.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM vault.secrets WHERE name = 'cron_secret')
     AND NOT EXISTS (SELECT 1 FROM vault.secrets WHERE name = 'cron_site_url') THEN
    PERFORM vault.create_secret('https://forestwork.vercel.app', 'cron_site_url', 'Site that cron_jobs.call_sync calls (#446)');
  END IF;
END $$;

-- Checks: any failure rolls the whole migration back
DO $$
BEGIN
  IF has_function_privilege('anon', 'cron_jobs.call_sync(text,jsonb)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'cron_jobs.call_sync(text,jsonb)', 'EXECUTE') THEN
    RAISE EXCEPTION 'call_sync must not be executable by anon/authenticated';
  END IF;
  IF pg_get_functiondef('cron_jobs.call_sync(text,jsonb)'::regprocedure) ~* 'forestwork\.vercel\.app' THEN
    RAISE EXCEPTION 'call_sync must not hold a site URL';
  END IF;
  IF EXISTS (SELECT 1 FROM vault.secrets WHERE name = 'cron_secret') <> EXISTS (SELECT 1 FROM vault.secrets WHERE name = 'cron_site_url') THEN
    RAISE EXCEPTION 'cron_secret and cron_site_url must exist together after this migration';
  END IF;
END $$;

COMMIT;
