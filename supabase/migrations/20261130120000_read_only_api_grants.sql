-- The public API roles (anon, authenticated) only read the game schemas.
--
-- Every write already goes through the service role (server/utils/supabase.ts)
-- or a SECURITY DEFINER function, and no table in these schemas has a write
-- policy, so row-level security already stops API-role writes. This makes the
-- grants say the same thing, so a future write policy can't open a table by
-- accident, and new tables start read-only.

-- 1. Existing tables and views: keep SELECT, drop every write privilege.
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER, MAINTAIN
  ON ALL TABLES IN SCHEMA trpg, plazmaburst, smp, mahjong
  FROM anon, authenticated;

-- Sequences: reading is enough (only trpg granted UPDATE).
REVOKE UPDATE ON ALL SEQUENCES IN SCHEMA trpg FROM anon, authenticated;

-- 2. Tables created later get SELECT only (mahjong already works this way).
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA trpg, plazmaburst, smp
  REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER, MAINTAIN
  ON TABLES FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA trpg
  REVOKE UPDATE ON SEQUENCES FROM anon, authenticated;

-- 3. /card switch is the only caller of activate_character, and it runs as the
--    service role.
REVOKE EXECUTE ON FUNCTION trpg.activate_character(bigint, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION trpg.activate_character(bigint, text) TO service_role;

-- 4. Fail the migration if any API-role write privilege is left.
DO $$
DECLARE leftover text;
BEGIN
  SELECT string_agg(format('%s (%s)', c.oid::regclass, r.rolname), ', ')
    INTO leftover
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    CROSS JOIN (VALUES ('anon'), ('authenticated')) AS r(rolname)
   WHERE n.nspname IN ('trpg', 'plazmaburst', 'smp', 'mahjong')
     AND ((c.relkind IN ('r', 'v', 'm', 'p', 'f')
           AND has_table_privilege(r.rolname, c.oid,
                 'INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER, MAINTAIN'))
       OR (c.relkind = 'S' AND n.nspname = 'trpg'
           AND has_sequence_privilege(r.rolname, c.oid, 'UPDATE')));
  IF leftover IS NOT NULL THEN
    RAISE EXCEPTION 'API roles can still write: %', leftover;
  END IF;
  IF has_function_privilege('anon', 'trpg.activate_character(bigint, text)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'trpg.activate_character(bigint, text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'API roles can still execute trpg.activate_character';
  END IF;
END $$;
