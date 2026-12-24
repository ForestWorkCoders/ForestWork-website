-- #498 (WL39b), PR A: Twitch / YouTube accounts a member links to their profile.
--
-- A member's current account per provider is kept as one row (the app replaces the old row when the account changes);
-- the database only guarantees that one provider account belongs to one member. Proven through the Discord `connections` scope (source = 'discord').
-- Only verified connections are stored. Keyed on the provider's account id, never on the name (names change).
-- show_on_profile defaults to false: a connection hidden in Discord stays private unless the member opts in.
-- is_active / last_active_at / last_checked_at are filled by the later active-channel check; nothing writes is_active yet.
--
-- Purely additive (new table, nothing else touched).
--
-- ROLLBACK:
--   DROP TABLE public.member_linked_accounts;

BEGIN;

CREATE TABLE public.member_linked_accounts (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  discord_id bigint NOT NULL,
  provider text NOT NULL CHECK (provider IN ('twitch', 'youtube')),
  provider_account_id text NOT NULL,
  name text NOT NULL,
  verified boolean NOT NULL DEFAULT true,
  source text NOT NULL DEFAULT 'discord' CHECK (source IN ('discord', 'oauth')),
  show_on_profile boolean NOT NULL DEFAULT false,
  is_active boolean,
  last_active_at timestamptz,
  linked_at timestamptz NOT NULL DEFAULT now(),
  last_checked_at timestamptz,
  CONSTRAINT member_linked_accounts_account_unique UNIQUE (provider, provider_account_id)
);

CREATE INDEX member_linked_accounts_discord_id_idx ON public.member_linked_accounts (discord_id);

COMMENT ON TABLE public.member_linked_accounts IS 'Twitch / YouTube accounts a member linked (verified through Discord connections). Server-only; the API returns only the safe fields.';
COMMENT ON COLUMN public.member_linked_accounts.discord_id IS 'Member who linked the account (same key as member_profiles.discord_id)';
COMMENT ON COLUMN public.member_linked_accounts.provider IS 'twitch | youtube';
COMMENT ON COLUMN public.member_linked_accounts.provider_account_id IS 'The provider''s own account id (Twitch user id / YouTube channel id). One account belongs to one member';
COMMENT ON COLUMN public.member_linked_accounts.name IS 'Display name, refreshed on every link refresh';
COMMENT ON COLUMN public.member_linked_accounts.verified IS 'Always true for stored rows; kept for a future provider';
COMMENT ON COLUMN public.member_linked_accounts.source IS 'How the link was proven: discord (connections scope) | oauth (reserved)';
COMMENT ON COLUMN public.member_linked_accounts.show_on_profile IS 'Member opted in to show this account on their public profile. Default false';
COMMENT ON COLUMN public.member_linked_accounts.is_active IS 'Cached active-channel result; null until checked';
COMMENT ON COLUMN public.member_linked_accounts.last_active_at IS 'Latest stream / video seen by the active-channel check';
COMMENT ON COLUMN public.member_linked_accounts.linked_at IS 'When the member first linked it';
COMMENT ON COLUMN public.member_linked_accounts.last_checked_at IS 'Last refresh from Discord or last active-channel check';

-- Server-only, like member_xp_awards: RLS on, no policy, nothing for anon/authenticated
ALTER TABLE public.member_linked_accounts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.member_linked_accounts FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.member_linked_accounts TO service_role;

COMMIT;
