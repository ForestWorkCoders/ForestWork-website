-- #359 (WL14f): XP is the total of one-row-per-award rows; the level is computed from it, never stored.
--
-- Rules (decided 2026-12-11, posted on #359):
--   * no chat XP; the old backfilled chat XP is reset to 0
--   * level = floor(xp / 20) + 1, progress = xp % 20 of 20 (computed in the app, see server/utils/memberProfile.ts)
--   * automatic awards, both back-dated:
--       mahjong_regular : per tournament with mahjong.tournaments.format = 'regular', a player with >= 8 games
--                         gets min(games, 16) XP. games = mahjong.matches rows of that tournament_bind_id where the
--                         player's account id is east/south/west/north (null and 0 ignored).
--                         account -> Discord through mahjong.participants(account_id, discord_id).
--       ctf_solve       : 5 XP per ctf.solves row (account_id = Discord ID), once per (member, challenge)
--   * public.sync_xp_awards() produces both; it is idempotent and is called hourly by /api/cron/sync-xp.
--
-- member_profiles.xp stays a cached total, kept equal to sum(amount) by a trigger on member_xp_awards.
--
-- Drops (grep of server/, app/, scripts/, supabase/, e2e/, tests/, .github/ found no caller, only the
-- baseline/discord_users migrations and the generated types):
--   public.v_member_boost_summary (only view on member_profiles; also had the years-dropping boost-months bug),
--   member_profiles.level (+ idx_member_profiles_level), get_level_from_xp, increment_user_xp, sync_member_boost_status.
-- Plain DROP, no CASCADE: if anything else still depends on them the migration fails and rolls back.
--
-- Apply BEFORE the deploy that stops selecting member_profiles.level (the new code does not read it,
-- but the old code does: apply and deploy together, or deploy first and apply right after).
--
-- ROLLBACK (the awards table and the xp total are derived data and can be rebuilt by sync_xp_awards()):
--   DROP FUNCTION public.sync_xp_awards();
--   DROP TABLE public.member_xp_awards;               -- also drops its trigger
--   DROP FUNCTION public.recompute_member_xp(bigint);
--   DROP FUNCTION public.member_xp_awards_after_change();
--   ALTER TABLE public.member_profiles ADD COLUMN level integer NOT NULL DEFAULT 1;
--   CREATE INDEX idx_member_profiles_level ON public.member_profiles USING btree (level DESC);
--   The old chat XP and the three dropped functions/view are not restorable from here: take them from
--   20261122000000_baseline.sql / 20261128002952_discord_users.sql, and the old xp values from a backup.

BEGIN;

-- 1. The awards ledger -------------------------------------------------------------------------
CREATE TABLE public.member_xp_awards (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  discord_id bigint NOT NULL REFERENCES public.discord_users (discord_id),
  source text NOT NULL CHECK (source IN ('mahjong_regular', 'ctf_solve', 'manual')),
  source_ref text NOT NULL,
  amount integer NOT NULL CHECK (amount > 0),
  reason text,
  awarded_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT member_xp_awards_unique_award UNIQUE (discord_id, source, source_ref)
);

COMMENT ON TABLE public.member_xp_awards IS 'One row per XP award. A member''s XP is the sum of their rows (cached in member_profiles.xp by a trigger).';
COMMENT ON COLUMN public.member_xp_awards.discord_id IS 'Member who got the XP';
COMMENT ON COLUMN public.member_xp_awards.source IS 'mahjong_regular | ctf_solve | manual';
COMMENT ON COLUMN public.member_xp_awards.source_ref IS 'What the award is for: tournament uuid (mahjong_regular), challenge id (ctf_solve), free unique key (manual)';
COMMENT ON COLUMN public.member_xp_awards.amount IS 'XP, always > 0. A regular tournament month grows as the player''s games are added';
COMMENT ON COLUMN public.member_xp_awards.reason IS 'Short human-readable text';
COMMENT ON COLUMN public.member_xp_awards.awarded_at IS 'When it was earned (back-dated): last match end of the tournament, or the solve time';
COMMENT ON COLUMN public.member_xp_awards.created_at IS 'When the row was written';

CREATE INDEX member_xp_awards_discord_id_idx ON public.member_xp_awards (discord_id);

-- Server-only, like member_profiles: RLS on, no policy, nothing for anon/authenticated
ALTER TABLE public.member_xp_awards ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.member_xp_awards FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.member_xp_awards TO service_role;

-- 2. member_profiles.xp = sum of the member's awards --------------------------------------------
CREATE FUNCTION public.recompute_member_xp(p_discord_id bigint)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  INSERT INTO public.member_profiles (discord_id, xp)
  VALUES (
    p_discord_id,
    (SELECT COALESCE(SUM(a.amount), 0)::integer FROM public.member_xp_awards a WHERE a.discord_id = p_discord_id)
  )
  ON CONFLICT (discord_id) DO UPDATE
    SET xp = EXCLUDED.xp, updated_at = now()
    WHERE public.member_profiles.xp IS DISTINCT FROM EXCLUDED.xp;
$$;

CREATE FUNCTION public.member_xp_awards_after_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF TG_OP IN ('UPDATE', 'DELETE') THEN
    PERFORM public.recompute_member_xp(OLD.discord_id);
  END IF;
  IF TG_OP IN ('INSERT', 'UPDATE') AND (TG_OP = 'INSERT' OR NEW.discord_id IS DISTINCT FROM OLD.discord_id) THEN
    PERFORM public.recompute_member_xp(NEW.discord_id);
  END IF;
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.recompute_member_xp(bigint) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.member_xp_awards_after_change() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.recompute_member_xp(bigint) TO service_role;

CREATE TRIGGER member_xp_awards_recompute
  AFTER INSERT OR UPDATE OR DELETE ON public.member_xp_awards
  FOR EACH ROW EXECUTE FUNCTION public.member_xp_awards_after_change();

-- 3. The sync: writes the awards both automatic sources produce -----------------------------------
CREATE FUNCTION public.sync_xp_awards()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_mj_new integer;
  v_mj_upd integer;
  v_ctf_new integer;
  v_ctf_upd integer;
BEGIN
  -- Mahjong Soul, monthly regular tournaments only
  WITH played AS (
    -- one row per (match, seat account); DISTINCT so a player is counted once per match
    SELECT DISTINCT m.tournament_bind_id AS tournament_id, m.id AS match_id, s.account_id
    FROM mahjong.matches m
    JOIN mahjong.tournaments t ON t.id = m.tournament_bind_id AND t.format = 'regular'
    CROSS JOIN LATERAL (VALUES (m.east_id), (m.south_id), (m.west_id), (m.north_id)) AS s (account_id)
    WHERE s.account_id IS NOT NULL AND s.account_id <> 0
  ),
  games AS (
    SELECT tournament_id, account_id, count(*)::integer AS games
    FROM played
    GROUP BY tournament_id, account_id
    HAVING count(*) >= 8
  ),
  last_match AS (
    SELECT m.tournament_bind_id AS tournament_id, max(m.end_time) AS awarded_at
    FROM mahjong.matches m
    GROUP BY m.tournament_bind_id
  ),
  up AS (
    INSERT INTO public.member_xp_awards AS a (discord_id, source, source_ref, amount, reason, awarded_at)
    SELECT p.discord_id, 'mahjong_regular', g.tournament_id::text, LEAST(g.games, 16),
           'Mahjong Soul: ' || t.title || ' (' || g.games || ' games)', lm.awarded_at
    FROM games g
    JOIN mahjong.tournaments t ON t.id = g.tournament_id
    JOIN last_match lm ON lm.tournament_id = g.tournament_id
    JOIN mahjong.participants p ON p.account_id = g.account_id AND p.discord_id IS NOT NULL
    JOIN public.discord_users u ON u.discord_id = p.discord_id
    ON CONFLICT (discord_id, source, source_ref) DO UPDATE
      SET amount = EXCLUDED.amount, awarded_at = EXCLUDED.awarded_at, reason = EXCLUDED.reason
      WHERE a.amount IS DISTINCT FROM EXCLUDED.amount
    RETURNING (xmax = 0) AS inserted
  )
  SELECT count(*) FILTER (WHERE inserted), count(*) FILTER (WHERE NOT inserted)
  INTO v_mj_new, v_mj_upd
  FROM up;

  -- CTF: 5 XP per solved challenge (ctf.solves.account_id is the Discord ID)
  WITH up AS (
    INSERT INTO public.member_xp_awards AS a (discord_id, source, source_ref, amount, reason, awarded_at)
    SELECT DISTINCT ON (s.account_id, s.challenge_id)
           s.account_id, 'ctf_solve', s.challenge_id, 5, 'CTF: solved ' || s.challenge_id, s.solved_at
    FROM ctf.solves s
    JOIN public.discord_users u ON u.discord_id = s.account_id
    ORDER BY s.account_id, s.challenge_id, s.solved_at
    ON CONFLICT (discord_id, source, source_ref) DO UPDATE
      SET amount = EXCLUDED.amount, awarded_at = EXCLUDED.awarded_at, reason = EXCLUDED.reason
      WHERE a.amount IS DISTINCT FROM EXCLUDED.amount
    RETURNING (xmax = 0) AS inserted
  )
  SELECT count(*) FILTER (WHERE inserted), count(*) FILTER (WHERE NOT inserted)
  INTO v_ctf_new, v_ctf_upd
  FROM up;

  RETURN jsonb_build_object(
    'mahjong_regular', jsonb_build_object('inserted', v_mj_new, 'updated', v_mj_upd),
    'ctf_solve', jsonb_build_object('inserted', v_ctf_new, 'updated', v_ctf_upd)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.sync_xp_awards() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sync_xp_awards() TO service_role;

COMMENT ON FUNCTION public.sync_xp_awards() IS 'Writes the automatic XP awards (regular Mahjong Soul tournaments, CTF solves). Idempotent; called hourly by /api/cron/sync-xp. Returns counts.';

-- 4. Reset the old backfilled chat XP, then back-date the real awards ------------------------------
UPDATE public.member_profiles SET xp = 0 WHERE xp <> 0;
SELECT public.sync_xp_awards();

-- 5. Drop the stored level and the unused old objects -----------------------------------------------
DROP VIEW public.v_member_boost_summary;
ALTER TABLE public.member_profiles DROP COLUMN level; -- takes idx_member_profiles_level with it
DROP FUNCTION public.get_level_from_xp(bigint);
DROP FUNCTION public.increment_user_xp(text, integer);
DROP FUNCTION public.sync_member_boost_status(bigint, text, timestamp with time zone);

COMMENT ON COLUMN public.member_profiles.xp IS 'Cached sum of member_xp_awards.amount, kept by a trigger. Never write it directly. Level is computed: floor(xp / 20) + 1';

-- 6. Checks: any failure rolls the whole migration back ---------------------------------------------
DO $$
BEGIN
  IF to_regclass('public.member_xp_awards') IS NULL THEN
    RAISE EXCEPTION 'member_xp_awards missing';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid = 'public.member_xp_awards'::regclass AND tgname = 'member_xp_awards_recompute' AND NOT tgisinternal) THEN
    RAISE EXCEPTION 'trigger member_xp_awards_recompute missing';
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'member_profiles' AND column_name = 'level') THEN
    RAISE EXCEPTION 'member_profiles.level still exists';
  END IF;
  IF to_regclass('public.v_member_boost_summary') IS NOT NULL THEN
    RAISE EXCEPTION 'v_member_boost_summary still exists';
  END IF;
  IF has_function_privilege('anon', 'public.sync_xp_awards()', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.sync_xp_awards()', 'EXECUTE')
     OR NOT has_function_privilege('service_role', 'public.sync_xp_awards()', 'EXECUTE') THEN
    RAISE EXCEPTION 'sync_xp_awards() privileges wrong';
  END IF;
  IF has_table_privilege('anon', 'public.member_xp_awards', 'SELECT')
     OR has_table_privilege('authenticated', 'public.member_xp_awards', 'SELECT') THEN
    RAISE EXCEPTION 'member_xp_awards readable by anon/authenticated';
  END IF;
  IF (SELECT COALESCE(SUM(amount), 0) FROM public.member_xp_awards) IS DISTINCT FROM (SELECT COALESCE(SUM(xp), 0) FROM public.member_profiles) THEN
    RAISE EXCEPTION 'sum(amount) <> sum(xp)';
  END IF;
  RAISE NOTICE 'member_xp_awards: % awards, % XP in total', (SELECT count(*) FROM public.member_xp_awards), (SELECT COALESCE(SUM(amount), 0) FROM public.member_xp_awards);
END $$;

COMMIT;
