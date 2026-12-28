-- #500, item 2: drop member_linked_accounts.creator_override, replaced by public.creator_overrides (20261226120000).
--
-- DEPLOY: apply to production ONLY AFTER the release that ships this file. The #500 item 1 app (on staging, not yet
-- released when this was written) resets the column whenever it saves a new or changed account link, so without
-- the column those links fail. The release before item 1 (main) never touches the column.
-- Note that a plain `db push` applies every pending file, this one included: hold it back until the release is live.
-- After this, do not roll the app back to the item 1 version without running the ROLLBACK first.
--
-- PRE-CHECK (read-only; must return 0, else move those rows into creator_overrides first):
--   SELECT count(*) FROM public.member_linked_accounts WHERE creator_override <> 'auto';
--
-- ROLLBACK (restores the column with everyone on 'auto'):
--   ALTER TABLE public.member_linked_accounts
--     ADD COLUMN creator_override text NOT NULL DEFAULT 'auto' CONSTRAINT member_linked_accounts_creator_override_check CHECK (creator_override IN ('auto', 'on', 'off'));
--   COMMENT ON COLUMN public.member_linked_accounts.creator_override IS 'Owner''s manual switch for creator tabs: auto | on | off. Set by hand, never by the job';

BEGIN;

-- A hand-set value must not vanish with the column
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.member_linked_accounts WHERE creator_override <> 'auto') THEN
    RAISE EXCEPTION 'creator_override is set on some rows: copy them into creator_overrides and reset them to auto first';
  END IF;
END $$;

ALTER TABLE public.member_linked_accounts DROP COLUMN creator_override;

COMMIT;
