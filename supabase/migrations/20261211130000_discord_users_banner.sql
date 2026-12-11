-- #357 (WL14d): public.discord_users.banner / guild_banner hold the Discord banner hashes.
--
-- * banner       = the user's own profile banner (null = none)
-- * guild_banner = the per-server banner shown in this guild (null = none)
-- The profile page builds the CDN URL from the hash (server/utils/discordAvatar.ts); the sync fills both columns.
-- Same hash shape and CHECK as `avatar`. No grants change: the table stays server-only.
--
-- Additive (two nullable columns, nothing else touched). Apply BEFORE the deploy that selects/upserts them.
-- ROLLBACK: ALTER TABLE public.discord_users DROP COLUMN banner, DROP COLUMN guild_banner;

BEGIN;

ALTER TABLE public.discord_users
  ADD COLUMN IF NOT EXISTS banner text,
  ADD COLUMN IF NOT EXISTS guild_banner text;

ALTER TABLE public.discord_users
  ADD CONSTRAINT discord_users_banner_hash_check CHECK (banner IS NULL OR banner ~ '^(a_)?[0-9a-f]{32}$'),
  ADD CONSTRAINT discord_users_guild_banner_hash_check CHECK (guild_banner IS NULL OR guild_banner ~ '^(a_)?[0-9a-f]{32}$');

COMMENT ON COLUMN public.discord_users.banner IS 'Discord user banner hash (a_ prefix = animated), NULL = none';
COMMENT ON COLUMN public.discord_users.guild_banner IS 'Discord per-server banner hash for this guild (a_ prefix = animated), NULL = none';

COMMIT;
