-- #500, item 1: run the creator activity check once a day from the database scheduler (pg_cron + pg_net).
-- Same pattern as 20261214100000_cron_sync_schedule.sql: the job only calls cron_jobs.call_sync, which reads the
-- Vault secret 'cron_secret' itself; no secret is in this file or in cron.job.
--
-- 13:33 UTC = 21:33 in Taipei: evening, when a once-a-day look is most likely to catch a live stream. The minute is
-- no other job's (17, 47, 52, and fw-twitch-watch's multiples of 5).
--
-- THIS IS THE SWITCH. Apply it on prod LAST: after 20261225140000_creator_activity.sql and after the app version with
-- /api/cron/creator-activity is deployed there.
--
-- PAUSE:   select cron.alter_job(job_id := (select jobid from cron.job where jobname = 'fw-creator-activity'), active := false);
-- RESUME:  same with active := true
-- LAST RUNS:      select status, return_message, start_time from cron.job_run_details d join cron.job j using (jobid)
--                  where j.jobname = 'fw-creator-activity' order by start_time desc limit 20;
-- LAST RESPONSES: select id, status_code, error_msg, created from net._http_response order by created desc limit 20;
--
-- PRE-CHECK (read-only):
--   SELECT to_regprocedure('cron_jobs.call_sync(text,jsonb)');   -- not NULL
--   SELECT jobname FROM cron.job WHERE jobname = 'fw-creator-activity';   -- 0 rows the first time
--
-- ROLLBACK:
--   select cron.unschedule('fw-creator-activity');

BEGIN;

DO $$
BEGIN
  IF to_regprocedure('cron_jobs.call_sync(text,jsonb)') IS NULL THEN
    RAISE EXCEPTION 'cron_jobs.call_sync is missing: apply 20261214100000_cron_sync_schedule.sql first';
  END IF;
END $$;

SELECT cron.schedule('fw-creator-activity', '33 13 * * *', $job$select cron_jobs.call_sync('/api/cron/creator-activity')$job$);

DO $$
BEGIN
  IF (SELECT count(*) FROM cron.job WHERE jobname = 'fw-creator-activity' AND active) <> 1 THEN
    RAISE EXCEPTION 'expected one active fw-creator-activity cron job';
  END IF;
END $$;

COMMIT;
