-- Run by the Supabase CLI as `postgres` (not a superuser) before the migrations.
-- It sets up what the migrations assume of production and the CLI does not.

-- 1. The baseline runs `ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin`, which needs
--    membership of that role; the image does not give it to `postgres`, and only a
--    superuser may grant it. So reconnect as supabase_admin over TCP, with the CLI's
--    default local password `postgres`. That password is a public default, and CLI 3.6.0
--    publishes the ports on every network interface (no bind option), so use this stack
--    only on a trusted network (see the README).
create extension if not exists dblink schema extensions;
select extensions.dblink_exec(
  format('host=%s port=5432 dbname=postgres user=supabase_admin password=postgres', host(inet_server_addr())),
  'grant supabase_admin to postgres');
drop extension dblink;

-- 2. The cron migration refuses to create these itself.
create extension if not exists pg_cron;
create extension if not exists pg_net schema extensions;
