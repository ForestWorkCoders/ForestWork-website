-- #498 (WL39b), PR B: two constraints on member_linked_accounts that PR A left to the application.
--
--   1. UNIQUE (discord_id, provider): a member has at most one account per provider. The app already replaced the old row
--      when the account changed; now the database guarantees it. The app saves a link with single UPDATE / INSERT statements
--      that rely on both unique constraints (see upsertLinks), so a race ends in a 23505 instead of a lost or double row.
--   2. FOREIGN KEY discord_id -> member_profiles(discord_id): a link belongs to a member, the same key every member table
--      uses (streamelements_points.claimed_by does the same). Default ON DELETE (no action): a member with links cannot be deleted by accident.
--
-- DEPLOY: ship the code (upsertLinks relies on these unique constraints) and this migration together; old code would fail when a member changes account.
--
-- PRE-CHECK (read-only; both must return 0 rows, otherwise this migration fails and nothing changes):
--   SELECT discord_id, provider, count(*) FROM public.member_linked_accounts GROUP BY 1, 2 HAVING count(*) > 1;
--   SELECT l.discord_id FROM public.member_linked_accounts l LEFT JOIN public.member_profiles m USING (discord_id) WHERE m.discord_id IS NULL;
--
-- Purely additive: two constraints, no data change.
--
-- ROLLBACK:
--   ALTER TABLE public.member_linked_accounts DROP CONSTRAINT member_linked_accounts_member_fk;
--   ALTER TABLE public.member_linked_accounts DROP CONSTRAINT member_linked_accounts_member_provider_unique;
--   CREATE INDEX member_linked_accounts_discord_id_idx ON public.member_linked_accounts (discord_id);

BEGIN;

ALTER TABLE public.member_linked_accounts
  ADD CONSTRAINT member_linked_accounts_member_provider_unique UNIQUE (discord_id, provider),
  ADD CONSTRAINT member_linked_accounts_member_fk FOREIGN KEY (discord_id) REFERENCES public.member_profiles (discord_id);

-- The unique constraint covers the lookups the old plain index served
DROP INDEX public.member_linked_accounts_discord_id_idx;

COMMENT ON CONSTRAINT member_linked_accounts_member_provider_unique ON public.member_linked_accounts IS 'One account per provider per member';

COMMIT;
