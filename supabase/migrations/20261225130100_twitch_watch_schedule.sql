-- #515 (WL42): poll the live partner chats every 5 minutes from the database scheduler (pg_cron + pg_net).
-- Same pattern as 20261214100000_cron_sync_schedule.sql: the job only calls cron_jobs.call_sync, which reads the
-- Vault secret 'cron_secret' itself; no secret is in this file or in cron.job.
--
-- THIS IS THE SWITCH. Apply it on prod only AFTER the app version with /api/cron/twitch-watch is deployed there;
-- before that the job would call a missing route every 5 minutes (a 404, harmless but noisy). It is a separate file
-- from 20261225130000_twitch_watch.sql on purpose: the tables can go first, the schedule last.
--
-- The 5 in the cron expression and POLL_MINUTES in server/utils/twitchWatch.ts are the same number: change both together.
--
-- PAUSE:   select cron.alter_job(job_id := (select jobid from cron.job where jobname = 'fw-twitch-watch'), active := false);
-- RESUME:  same with active := true
-- LAST RUNS:      select status, return_message, start_time from cron.job_run_details d join cron.job j using (jobid)
--                  where j.jobname = 'fw-twitch-watch' order by start_time desc limit 20;
-- LAST RESPONSES: select id, status_code, error_msg, created from net._http_response order by created desc limit 20;
--
-- PRE-CHECK (read-only): cron_jobs.call_sync exists (from 20261214100000):
--   SELECT to_regprocedure('cron_jobs.call_sync(text,jsonb)');   -- not NULL
--   SELECT jobname FROM cron.job WHERE jobname = 'fw-twitch-watch';   -- 0 rows the first time
--
-- ROLLBACK:
--   select cron.unschedule('fw-twitch-watch');

BEGIN;

DO $$
BEGIN
  IF to_regprocedure('cron_jobs.call_sync(text,jsonb)') IS NULL THEN
    RAISE EXCEPTION 'cron_jobs.call_sync is missing: apply 20261214100000_cron_sync_schedule.sql first';
  END IF;
END $$;

SELECT cron.schedule('fw-twitch-watch', '*/5 * * * *', $job$select cron_jobs.call_sync('/api/cron/twitch-watch')$job$);

DO $$
BEGIN
  IF (SELECT count(*) FROM cron.job WHERE jobname = 'fw-twitch-watch' AND active) <> 1 THEN
    RAISE EXCEPTION 'expected one active fw-twitch-watch cron job';
  END IF;
END $$;

COMMIT;
