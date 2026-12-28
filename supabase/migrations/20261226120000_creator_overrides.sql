-- #500, item 2: the owner's manual creator switch, moved to its own table.
--
-- One row per provider account: setting 'on' shows the channel card even without creator_since, 'off' hides it
-- whatever else is true. No row = auto (creator_since decides). Set by hand; the app and the job only read it.
-- Keyed on the provider account, not on the link row, so it survives an unlink and re-link (and a move to another member).
--
-- Purely additive (new table). Server-only: RLS on, no policy, nothing for anon/authenticated.
-- member_linked_accounts.creator_override is dropped later, by 20261226120100_drop_creator_override.sql.
--
-- DEPLOY: apply BEFORE the merge / the app version that ships with it. That app shows no channel cards while the table
-- is missing (nothing else breaks). Old code ignores the table: applying early is safe.
--
-- PRE-CHECK (read-only; must return NULL):
--   SELECT to_regclass('public.creator_overrides');
--
-- ROLLBACK (roll the app back first; the settings are not recoverable, export them: SELECT * FROM public.creator_overrides;):
--   DROP TABLE public.creator_overrides;

BEGIN;

CREATE TABLE public.creator_overrides (
  provider text NOT NULL CHECK (provider IN ('twitch', 'youtube')),
  provider_account_id text NOT NULL,
  setting text NOT NULL CHECK (setting IN ('on', 'off')),
  PRIMARY KEY (provider, provider_account_id)
);

COMMENT ON TABLE public.creator_overrides IS 'Owner''s manual switch for a creator''s channel card. No row = auto. Set by hand. Server-only.';
COMMENT ON COLUMN public.creator_overrides.provider IS 'twitch | youtube';
COMMENT ON COLUMN public.creator_overrides.provider_account_id IS 'The provider''s own account id, as in member_linked_accounts';
COMMENT ON COLUMN public.creator_overrides.setting IS 'on = show the card without creator_since | off = never show it';

ALTER TABLE public.creator_overrides ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.creator_overrides FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.creator_overrides TO service_role;

-- Checks: any failure rolls the whole migration back
DO $$
BEGIN
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.creator_overrides'::regclass) THEN
    RAISE EXCEPTION 'creator_overrides must have RLS on';
  END IF;
  IF has_table_privilege('anon', 'public.creator_overrides', 'SELECT')
     OR has_table_privilege('authenticated', 'public.creator_overrides', 'SELECT') THEN
    RAISE EXCEPTION 'creator_overrides must not be readable by anon/authenticated';
  END IF;
END $$;

COMMIT;
