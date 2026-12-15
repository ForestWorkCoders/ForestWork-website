-- #432 (WL31): run the hourly sync jobs from the database scheduler (pg_cron + pg_net) instead of the
-- GitHub Actions schedule, which fires only 2-4 times a day.
--
-- WHERE THE SCHEDULE LIVES: the four pg_cron jobs below (all times UTC, pg_cron's default timezone).
--   fw-sync-curse           17 * * * *        GET /api/cron/sync-curse
--   fw-sync-members         47 0-2,4-23 * * * GET /api/cron/sync-members
--   fw-sync-members-left    47 3 * * *        GET /api/cron/sync-members?left=1   (the daily left-members refresh)
--   fw-sync-xp              52 * * * *        GET /api/cron/sync-xp
-- Re-running this file only updates those four rows (cron.schedule with a name is an upsert). Job 1 (the paused
-- nightly edge-function call) is not touched.
--
-- SECRET: the CRON_SECRET bearer lives in Supabase Vault under the name 'cron_secret' and is added BY HAND, once:
--   select vault.create_secret('<the CRON_SECRET value>', 'cron_secret');
-- (rotate with vault.update_secret). The secret is never in this file, in cron.job, or in logs: the cron command
-- is just `select cron_jobs.call_sync('/api/cron/...')`, and the function reads Vault itself. Until the secret
-- exists, a run sends nothing and raises a WARNING (visible in the Postgres logs).
--
-- HELPER: cron_jobs.call_sync(path, params). The schema cron_jobs is not in PostgREST's exposed schemas, so the
-- function is not reachable over the API; EXECUTE is also revoked from public/anon/authenticated.
-- pg_net is asynchronous: the call returns a request id at once and the response lands in net._http_response.
-- Timeout is 330 s (the old curl used --max-time 320); pg_net's default is 5 s.
-- NOTE: while a request is in flight the bearer sits in net.http_request_queue (pg_net stores the headers there).
-- Keep the `net` schema unexposed and its tables unreadable to anon/authenticated (check after applying).
--
-- PAUSE ONE JOB (keeps the definition):   select cron.alter_job(job_id := (select jobid from cron.job where jobname = 'fw-sync-xp'), active := false);
-- RESUME:                                 same with active := true
-- REMOVE ONE JOB:                         select cron.unschedule('fw-sync-xp');
-- LAST RUNS (did the job fire):           select jobname, status, return_message, start_time
--                                           from cron.job_run_details d join cron.job j using (jobid)
--                                          where j.jobname like 'fw-sync-%' order by start_time desc limit 20;
-- LAST RESPONSES (what the endpoint said): select id, status_code, error_msg, timed_out, created
--                                           from net._http_response order by created desc limit 20;
--   (cron.job_run_details only shows that the request was queued; the HTTP status is in net._http_response.
--    pg_net keeps responses for 6 hours by default.)
--
-- Needs no application change: the endpoints already accept the same bearer. The GitHub workflow keeps only its
-- manual run (workflow_dispatch).
--
-- ROLLBACK:
--   select cron.unschedule(jobname) from cron.job where jobname like 'fw-sync-%';
--   drop schema cron_jobs cascade;
--   -- and put the `schedule:` block back in .github/workflows/cron.yml

BEGIN;

-- The extensions come from Supabase (installed in production). Fail loudly instead of creating them here.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron')
     OR NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_net')
     OR NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'supabase_vault') THEN
    RAISE EXCEPTION 'pg_cron, pg_net and supabase_vault must be installed first';
  END IF;
END $$;

CREATE SCHEMA IF NOT EXISTS cron_jobs;
REVOKE ALL ON SCHEMA cron_jobs FROM PUBLIC;

CREATE OR REPLACE FUNCTION cron_jobs.call_sync(p_path text, p_params jsonb DEFAULT '{}'::jsonb)
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_secret text;
BEGIN
  SELECT decrypted_secret INTO v_secret FROM vault.decrypted_secrets WHERE name = 'cron_secret' LIMIT 1;

  IF v_secret IS NULL OR v_secret = '' THEN
    RAISE WARNING 'cron_jobs.call_sync: Vault secret "cron_secret" is missing; nothing was sent to %', p_path;
    RETURN NULL;
  END IF;

  RETURN net.http_get(
    url := 'https://forestwork.vercel.app' || p_path,
    params := p_params,
    headers := jsonb_build_object('Authorization', 'Bearer ' || v_secret),
    timeout_milliseconds := 330000
  );
END;
$$;

REVOKE ALL ON FUNCTION cron_jobs.call_sync(text, jsonb) FROM PUBLIC, anon, authenticated;

COMMENT ON FUNCTION cron_jobs.call_sync(text, jsonb) IS
  'Queues a bearer-authenticated GET to the site (pg_net). Reads Vault secret cron_secret; sends nothing and warns if missing. Called by the fw-sync-* pg_cron jobs.';

SELECT cron.schedule('fw-sync-curse', '17 * * * *', $job$select cron_jobs.call_sync('/api/cron/sync-curse')$job$);
SELECT cron.schedule('fw-sync-members', '47 0-2,4-23 * * *', $job$select cron_jobs.call_sync('/api/cron/sync-members')$job$);
SELECT cron.schedule('fw-sync-members-left', '47 3 * * *', $job$select cron_jobs.call_sync('/api/cron/sync-members', '{"left":"1"}')$job$);
SELECT cron.schedule('fw-sync-xp', '52 * * * *', $job$select cron_jobs.call_sync('/api/cron/sync-xp')$job$);

-- Checks: any failure rolls the whole migration back
DO $$
BEGIN
  IF (SELECT count(*) FROM cron.job WHERE jobname LIKE 'fw-sync-%' AND active) <> 4 THEN
    RAISE EXCEPTION 'expected 4 active fw-sync-* cron jobs';
  END IF;
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname LIKE 'fw-sync-%' AND command ~* '(bearer|secret)') THEN
    RAISE EXCEPTION 'a cron command mentions a secret';
  END IF;
  IF has_function_privilege('anon', 'cron_jobs.call_sync(text,jsonb)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'cron_jobs.call_sync(text,jsonb)', 'EXECUTE') THEN
    RAISE EXCEPTION 'call_sync must not be executable by anon/authenticated';
  END IF;
END $$;

COMMIT;
