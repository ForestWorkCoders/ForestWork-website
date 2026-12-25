-- #499 (WL39c): a member claims the old StreamElements coins once, with the Twitch account they linked (#498).
--
-- What it adds (nothing existing is touched):
--   1. forest_coin_ledger: one row per balance change (who, how many, why, which source row, when). Server-only.
--      UNIQUE (reason, ref) means one source row can never be booked twice, whatever the code does.
--   2. streamelements_claim_status(member): read-only. Says whether the member can claim, and how many coins.
--   3. claim_streamelements_points(member): SECURITY DEFINER, service_role only, one transaction:
--      locks the matching unclaimed row (FOR UPDATE), sets claimed_by / claimed_at / twitch_user_id,
--      adds the coins to member_profiles.forest_coins, writes the ledger row, returns the result.
--
-- Both functions return one row: (status, row_id, coins, balance).
--   status: claimable (status only) | claimed (claim only) | already_claimed | no_link | no_match | conflict
--     conflict: the name matches a row without a stored Twitch id, but another row already holds the member's Twitch id,
--     so copying it would break the unique index. Nothing is written; the member is told to ask an admin.
--   coins:   the row's coins (null for no_link / no_match / conflict);  balance: the member's forest_coins now.
--
-- Matching, in the member's verified Twitch link:
--   - a row with twitch_user_id set matches on provider_account_id (names change, ids do not);
--   - otherwise a row matches case-insensitively on twitch_username = lower(link name).
--   Name-only matching for rows without a stored Twitch id is accepted as designed: the SE export has no Twitch ids.
--   claimed_by + the ledger row make a wrong claim traceable (and reversible by hand).
--   A row with 0 coins is never offered. A row claimed by another member reads as no_match (nothing leaks).
--   A member who already holds a claimed row gets already_claimed (one row per member, unique index).
--   Two parallel claims: the second waits on the row lock, then sees the row claimed by the same member
--   and returns already_claimed. One credit, one ledger row.
--
-- PRE-CHECK (read-only). The first two queries must return 0 rows / NULL (nothing of this migration exists yet);
-- the last two are informational counts only:
--   SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
--     WHERE n.nspname = 'public' AND p.proname IN ('claim_streamelements_points', 'streamelements_claim_status');  -- 0 rows
--   SELECT to_regclass('public.forest_coin_ledger');  -- NULL
--   SELECT count(*) FROM public.streamelements_points WHERE claimed_by IS NOT NULL;  -- info: rows claimed before the feature
--   SELECT count(*) FROM public.streamelements_points WHERE standardized_coins = 0;  -- info: rows that are never offered
--
-- Purely additive (one table, two functions). Existing claimed_* rows get no ledger row (none was credited by this code).
--
-- ROLLBACK: the claimed rows (claimed_by / claimed_at / twitch_user_id) and their ledger rows stay as they are, and coins
-- already credited stay in member_profiles.forest_coins (dropping the table does not take them back).
-- The ledger is the only record of who got what: export it first (COPY / pg_dump of forest_coin_ledger), then:
--   DROP FUNCTION public.claim_streamelements_points(bigint);
--   DROP FUNCTION public.streamelements_claim_status(bigint);
--   DROP TABLE public.forest_coin_ledger;

BEGIN;

CREATE TABLE public.forest_coin_ledger (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  discord_id bigint NOT NULL REFERENCES public.member_profiles (discord_id),
  delta integer NOT NULL CHECK (delta <> 0),
  reason text NOT NULL CHECK (reason IN ('streamelements_claim')),
  ref bigint NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT forest_coin_ledger_reason_ref_unique UNIQUE (reason, ref)
);

CREATE INDEX forest_coin_ledger_member_idx ON public.forest_coin_ledger (discord_id, created_at);

COMMENT ON TABLE public.forest_coin_ledger IS 'Every change to member_profiles.forest_coins made by server code: who, how many, why, which source row. Server-only.';
COMMENT ON COLUMN public.forest_coin_ledger.discord_id IS 'Member whose balance changed (member_profiles.discord_id)';
COMMENT ON COLUMN public.forest_coin_ledger.delta IS 'Coins added (positive) or removed (negative); never 0';
COMMENT ON COLUMN public.forest_coin_ledger.reason IS 'Why: streamelements_claim (more reasons later, add them to the CHECK)';
COMMENT ON COLUMN public.forest_coin_ledger.ref IS 'The source row for the reason: streamelements_points.id for streamelements_claim. (reason, ref) is unique: one source row is booked once';

-- Server-only, like member_linked_accounts: RLS on, no policy, nothing for anon/authenticated
ALTER TABLE public.forest_coin_ledger ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.forest_coin_ledger FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.forest_coin_ledger TO service_role;
REVOKE ALL ON SEQUENCE public.forest_coin_ledger_id_seq FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SEQUENCE public.forest_coin_ledger_id_seq TO service_role;

-- Read-only: where does this member stand? (the GET endpoint, and the first step of the claim)
CREATE FUNCTION public.streamelements_claim_status(p_discord_id bigint)
  RETURNS TABLE (status text, row_id bigint, coins integer, balance integer)
  LANGUAGE plpgsql
  STABLE
  SET search_path = ''
AS $$
DECLARE
  v_link public.member_linked_accounts;
  v_row public.streamelements_points;
  v_balance integer;
BEGIN
  SELECT forest_coins INTO v_balance FROM public.member_profiles WHERE discord_id = p_discord_id;

  SELECT * INTO v_link FROM public.member_linked_accounts
    WHERE discord_id = p_discord_id AND provider = 'twitch' AND verified;
  IF NOT FOUND THEN
    RETURN QUERY SELECT 'no_link'::text, NULL::bigint, NULL::integer, v_balance;
    RETURN;
  END IF;

  SELECT * INTO v_row FROM public.streamelements_points WHERE claimed_by = p_discord_id;
  IF FOUND THEN
    RETURN QUERY SELECT 'already_claimed'::text, v_row.id, v_row.standardized_coins, v_balance;
    RETURN;
  END IF;

  SELECT * INTO v_row FROM public.streamelements_points r
    WHERE r.claimed_by IS NULL AND r.standardized_coins > 0
      AND CASE WHEN r.twitch_user_id IS NOT NULL
               THEN r.twitch_user_id = v_link.provider_account_id
               ELSE r.twitch_username = lower(v_link.name) END
    ORDER BY (r.twitch_user_id IS NOT NULL) DESC
    LIMIT 1;
  IF NOT FOUND THEN
    RETURN QUERY SELECT 'no_match'::text, NULL::bigint, NULL::integer, v_balance;
    RETURN;
  END IF;

  -- A name match would copy the link's Twitch id onto the row; if another row already holds that id the unique index would refuse it.
  IF v_row.twitch_user_id IS NULL AND EXISTS (
    SELECT 1 FROM public.streamelements_points r WHERE r.twitch_user_id = v_link.provider_account_id AND r.id <> v_row.id
  ) THEN
    RETURN QUERY SELECT 'conflict'::text, NULL::bigint, NULL::integer, v_balance;
    RETURN;
  END IF;

  RETURN QUERY SELECT 'claimable'::text, v_row.id, v_row.standardized_coins, v_balance;
END;
$$;

-- The claim: one transaction, one credit, one ledger row
CREATE FUNCTION public.claim_streamelements_points(p_discord_id bigint)
  RETURNS TABLE (status text, row_id bigint, coins integer, balance integer)
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path = ''
AS $$
DECLARE
  v_state record;
  v_locked bigint;
  v_balance integer;
BEGIN
  SELECT * INTO v_state FROM public.streamelements_claim_status(p_discord_id);
  IF v_state.status <> 'claimable' THEN
    RETURN QUERY SELECT v_state.status, v_state.row_id, v_state.coins, v_state.balance;
    RETURN;
  END IF;

  -- Lock the row. A parallel claim of the same row waits here; once it commits, claimed_by is set and this finds nothing.
  SELECT id INTO v_locked FROM public.streamelements_points WHERE id = v_state.row_id AND claimed_by IS NULL FOR UPDATE;
  IF NOT FOUND THEN
    RETURN QUERY SELECT * FROM public.streamelements_claim_status(p_discord_id);
    RETURN;
  END IF;

  UPDATE public.streamelements_points
    SET claimed_by = p_discord_id,
        claimed_at = now(),
        twitch_user_id = (SELECT provider_account_id FROM public.member_linked_accounts WHERE discord_id = p_discord_id AND provider = 'twitch')
    WHERE id = v_locked;

  UPDATE public.member_profiles SET forest_coins = forest_coins + v_state.coins
    WHERE discord_id = p_discord_id RETURNING forest_coins INTO v_balance;

  INSERT INTO public.forest_coin_ledger (discord_id, delta, reason, ref)
    VALUES (p_discord_id, v_state.coins, 'streamelements_claim', v_locked);

  RETURN QUERY SELECT 'claimed'::text, v_locked, v_state.coins, v_balance;
END;
$$;

COMMENT ON FUNCTION public.streamelements_claim_status(bigint) IS 'Read-only: can this member claim old StreamElements coins? status = claimable | already_claimed | no_link | no_match | conflict. service_role only.';
COMMENT ON FUNCTION public.claim_streamelements_points(bigint) IS 'Claims the member''s old StreamElements row once: sets claimed_*, adds the coins to forest_coins, writes the ledger row. Same result shape as streamelements_claim_status, with status claimed. service_role only.';

REVOKE ALL ON FUNCTION public.streamelements_claim_status(bigint) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.claim_streamelements_points(bigint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.streamelements_claim_status(bigint) TO service_role;
GRANT EXECUTE ON FUNCTION public.claim_streamelements_points(bigint) TO service_role;

COMMIT;
