-- Runs after the migrations on `supabase start` / `supabase db reset`.
-- Local safety: the cron jobs call https://forestwork.vercel.app with the Vault secret
-- `cron_secret`. Never create that secret here, and keep the jobs paused.
select cron.alter_job(jobid, active := false)
from cron.job
where jobname like 'fw-sync-%';
