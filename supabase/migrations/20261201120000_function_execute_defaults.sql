-- New functions in the game schemas start closed to the public API roles.
--
-- Postgres grants EXECUTE on every new function to PUBLIC, and anon and
-- authenticated inherit PUBLIC. On top of that, trpg, mahjong and plazmaburst
-- grant EXECUTE on new functions to anon and authenticated directly. So any
-- function created there, including a SECURITY DEFINER one, is callable through
-- the API until someone remembers to revoke it.
--
-- Existing functions keep their grants. A future function that the site calls
-- with the anon key needs an explicit GRANT EXECUTE ... TO anon, authenticated.
--
-- The PUBLIC revoke is global for the postgres role, so it also reaches roles
-- other than the three API roles, in every schema. For example,
-- supabase_auth_admin no longer inherits EXECUTE on a new postgres-created
-- function in public. A function another role must call (an Auth hook, say)
-- needs its own GRANT EXECUTE to that role, which Supabase's docs ask for anyway.

-- 1. Drop the PUBLIC default for functions the postgres role creates (all schemas).
--    public is unchanged for the API roles: its own defaults grant them EXECUTE.
ALTER DEFAULT PRIVILEGES FOR ROLE postgres REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;

-- 2. Drop the direct API-role defaults in the game schemas.
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA trpg, mahjong, plazmaburst
  REVOKE EXECUTE ON FUNCTIONS FROM anon, authenticated;

-- 3. The server (service role) keeps EXECUTE on new functions everywhere it had it.
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA trpg, mahjong, plazmaburst, smp, ctf
  GRANT EXECUTE ON FUNCTIONS TO service_role;

-- 4. Prove it: a function created now is closed to the API roles and open to the
--    service role in the game schemas, and still open to all three in public.
DO $$
DECLARE
  sch text;
  fn regprocedure;
BEGIN
  IF current_user <> 'postgres' THEN
    RAISE EXCEPTION 'run this migration as postgres (current_user = %)', current_user;
  END IF;

  FOREACH sch IN ARRAY ARRAY['trpg', 'mahjong', 'plazmaburst', 'smp', 'ctf', 'public'] LOOP
    EXECUTE format('CREATE FUNCTION %I.zz_default_acl_probe() RETURNS int LANGUAGE sql AS ''select 1''', sch);
    fn := format('%I.zz_default_acl_probe()', sch)::regprocedure;

    IF sch = 'public' THEN
      IF NOT (has_function_privilege('anon', fn, 'EXECUTE')
              AND has_function_privilege('authenticated', fn, 'EXECUTE')
              AND has_function_privilege('service_role', fn, 'EXECUTE')) THEN
        RAISE EXCEPTION 'public: new functions lost an API-role default';
      END IF;
    ELSIF has_function_privilege('anon', fn, 'EXECUTE')
       OR has_function_privilege('authenticated', fn, 'EXECUTE') THEN
      RAISE EXCEPTION '%: API roles can still execute new functions', sch;
    ELSIF NOT has_function_privilege('service_role', fn, 'EXECUTE') THEN
      RAISE EXCEPTION '%: service_role cannot execute new functions', sch;
    END IF;

    EXECUTE format('DROP FUNCTION %s', fn);
  END LOOP;
END $$;
