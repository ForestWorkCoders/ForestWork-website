-- #289 (WL18): who drew each UHC tournament's logo, shown on the tournament page.
--
-- The column is nullable with no default: NULL means "no artist to credit" and the page draws no line for it.
-- public.uhc_tournament() and public.uhc_tournaments() return to_jsonb of the row, so neither is redefined.
--
-- DEPLOY ORDER: this migration, then the data (the credits), then the code. Old code ignores the new key.
-- New code without the column or the data shows the page as before, without the credit.
-- ROLLBACK (after rolling the code back):
--   ALTER TABLE uhc.tournaments DROP COLUMN logo_credit;

BEGIN;

ALTER TABLE uhc.tournaments ADD COLUMN logo_credit text;

COMMENT ON COLUMN uhc.tournaments.logo_credit IS 'Artist of the tournament logo as shown on the page; NULL = no credit.';

COMMIT;
