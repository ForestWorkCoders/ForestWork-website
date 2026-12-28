-- #294 (WL20 part 2): the advancement tree of one SMP season, and one account's unlocks in it.
--
-- Additive only: two read functions. `smp` stays out of the exposed schemas (service role only). No Discord id in
-- any answer. No bucket is created here.
--
-- DEPLOY ORDER: this migration first, then the code that calls the two functions.
-- PRE-CHECK: SELECT to_regclass('smp.season_advancements'), to_regclass('smp.season_unlocks');  -- both not null (part 1)
-- ROLLBACK (after rolling the code back):
--   DROP FUNCTION public.smp_season_tree(integer);
--   DROP FUNCTION public.member_smp_unlocks(bigint, uuid, integer);

BEGIN;

-- `nodes` are in byte order of the id: that is the fixed child order of the tree
CREATE FUNCTION public.smp_season_tree(p_season integer)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT jsonb_build_object(
    'players', (SELECT count(*) FROM smp.player_stats WHERE season = p_season),
    'nodes', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
          'id', a.advancement_id, 'tab', a.tab, 'parent', a.parent_id, 'frame', a.frame, 'icon', a.icon,
          'hidden', a.is_hidden, 'title_en', a.title_en, 'title_zh', a.title_zh_tw,
          'description_en', a.description_en, 'description_zh', a.description_zh_tw,
          'players', coalesce(u.players, 0)
        ) ORDER BY a.advancement_id COLLATE "C")
      FROM smp.season_advancements a
      LEFT JOIN (
        SELECT advancement_id, count(*) AS players FROM smp.season_unlocks WHERE season = p_season GROUP BY advancement_id
      ) u ON u.advancement_id = a.advancement_id
      WHERE a.season = p_season
    ), '[]'::jsonb)
  );
$$;
COMMENT ON FUNCTION public.smp_season_tree(integer) IS 'A season''s advancements with the number of players who earned each, and the season''s player count.';

-- NULL when the account is not bound to this member
CREATE FUNCTION public.member_smp_unlocks(p_discord_id bigint, p_uuid uuid, p_season integer)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT CASE WHEN EXISTS (
    SELECT 1 FROM smp.player_bindings WHERE discord_id = p_discord_id AND player_uuid = p_uuid
  ) THEN coalesce((
    SELECT jsonb_agg(jsonb_build_array(advancement_id, unlocked_at) ORDER BY advancement_id COLLATE "C")
    FROM smp.season_unlocks
    WHERE season = p_season AND player_uuid = p_uuid
  ), '[]'::jsonb) END;
$$;
COMMENT ON FUNCTION public.member_smp_unlocks(bigint, uuid, integer) IS 'A member''s bound account''s unlocks in a season as [id, time] pairs; NULL when the account is not theirs.';

REVOKE ALL ON FUNCTION public.smp_season_tree(integer), public.member_smp_unlocks(bigint, uuid, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.smp_season_tree(integer), public.member_smp_unlocks(bigint, uuid, integer) TO service_role;

DO $$
DECLARE leftover text;
BEGIN
  SELECT string_agg(format('%s %s', r, f), ', ') INTO leftover
  FROM unnest(ARRAY['anon', 'authenticated', 'service_role']) AS r,
       unnest(ARRAY['public.smp_season_tree(integer)', 'public.member_smp_unlocks(bigint, uuid, integer)']) AS f
  WHERE has_function_privilege(r, f, 'EXECUTE') <> (r = 'service_role');
  IF leftover IS NOT NULL THEN
    RAISE EXCEPTION 'smp tree function privileges wrong: %', leftover;
  END IF;
END $$;

COMMIT;
