-- #365, step 1 of 2 (expand): public.discord_users.avatar holds the Discord avatar hash.
--
-- * adds `avatar` (hash or null, format checked) and backfills it from `avatar_url`
-- * adds public.discord_avatar_url(discord_id, avatar): the one place that builds an avatar URL in SQL
-- * the 3 Mahjong tournament functions and trpg.v_skill_leaderboard read `avatar` through that helper
-- * `avatar_url` stays, untouched, so the code that is deployed now keeps working
--
-- RELEASE ORDER: apply this BEFORE the website deploy that reads/writes `avatar`.
--   expand (this file)  ->  deploy  ->  20261211120000_member_avatar_hash_contract.sql
-- The new code selects and upserts `avatar`; deployed first it would fail on the missing column.
-- The old code only ever touches `avatar_url`, which this migration leaves alone, so applying this first is safe.
-- Between this migration and the deploy, an avatar changed through the old code lands in `avatar_url` only; the
-- Mahjong avatars show the old one until the next member sync (hourly, every in-guild member is rewritten) or login.
--
-- ROLLBACK (before the contract step; nothing is lost, `avatar_url` was never changed):
--   1. restore the 3 functions from 20261205140000_mahjong_phase_tag_list.sql and the view from
--      20261122000000_baseline.sql (trpg.v_skill_leaderboard, with the renamed discord_users columns)
--   2. ALTER TABLE public.discord_users DROP COLUMN avatar;  DROP FUNCTION public.discord_avatar_url(bigint, text);

BEGIN;

-- 1. The URL helper. Same rule as discordAvatarUrl() in server/utils/discordAvatar.ts.
--    No row (NULL id) gives NULL, so a LEFT JOIN without a match still shows no avatar.
--    A row without a hash gets Discord's default avatar, picked by (id >> 22) % 6.
CREATE FUNCTION public.discord_avatar_url(p_discord_id bigint, p_avatar text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  SELECT CASE
    WHEN p_discord_id IS NULL THEN NULL
    WHEN p_avatar IS NULL THEN
      'https://cdn.discordapp.com/embed/avatars/' || ((p_discord_id >> 22) % 6) || '.png'
    ELSE
      'https://cdn.discordapp.com/avatars/' || p_discord_id || '/' || p_avatar
        || CASE WHEN starts_with(p_avatar, 'a_') THEN '.gif' ELSE '.png' END
  END
$function$;

REVOKE ALL ON FUNCTION public.discord_avatar_url(bigint, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.discord_avatar_url(bigint, text) TO anon, authenticated, service_role;

COMMENT ON FUNCTION public.discord_avatar_url(bigint, text) IS
  'Discord CDN avatar URL from the user ID and the stored hash (.gif for a_ hashes); NULL hash = default avatar; NULL ID = NULL';

-- 2. The hash column. Only the user's own CDN URL is accepted; default-avatar URLs and empty strings become NULL.
ALTER TABLE public.discord_users
  ADD COLUMN avatar text,
  ADD CONSTRAINT discord_users_avatar_hash_check CHECK (avatar IS NULL OR avatar ~ '^(a_)?[0-9a-f]{32}$');

UPDATE public.discord_users
SET avatar = substring(
  avatar_url FROM '^https://cdn\.discordapp\.com/avatars/' || discord_id || '/((?:a_)?[0-9a-f]{32})\.(?:png|gif)$'
)
WHERE avatar_url IS NOT NULL;

-- Stop here if a real avatar URL was not understood (a default-avatar URL or an empty string is fine to lose).
DO $$
DECLARE
  bad bigint;
BEGIN
  SELECT count(*) INTO bad
  FROM public.discord_users
  WHERE avatar IS NULL
    AND avatar_url IS NOT NULL
    AND avatar_url <> ''
    AND avatar_url !~ '^https://cdn\.discordapp\.com/embed/avatars/[0-5]\.png$';
  IF bad > 0 THEN
    RAISE EXCEPTION 'discord_users: % avatar_url values are not a hash URL, a default avatar or empty', bad;
  END IF;
END $$;

COMMENT ON COLUMN public.discord_users.avatar IS 'Discord avatar hash (a_ prefix = animated), NULL = default avatar. URL: public.discord_avatar_url()';
COMMENT ON COLUMN public.discord_users.avatar_url IS 'Deprecated, replaced by avatar. Dropped by 20261211120000_member_avatar_hash_contract.sql';

-- 3. Mahjong stats: bodies are the ones in 20261205140000_mahjong_phase_tag_list.sql; only the avatar expression
--    (select list and GROUP BY) changes. CREATE OR REPLACE keeps search_path and grants; the check at the end proves it.
CREATE OR REPLACE FUNCTION mahjong.get_tournament_match_stats(t_id uuid, p_phase text DEFAULT NULL::text)
 RETURNS TABLE(player_id integer, nickname text, avatar text, play_count integer, avg_rank numeric, east_count integer, avg_rank_east numeric, south_count integer, avg_rank_south numeric, west_count integer, avg_rank_west numeric, north_count integer, avg_rank_north numeric, rank_1_count integer, top_rate_pct numeric, rank_2_count integer, top2_rate_pct numeric, rank_3_count integer, avoid_last_rate_pct numeric, rank_4_count integer, busting_rate numeric, avg_score numeric, highest_point numeric, lowest_point numeric)
 LANGUAGE sql
 SET search_path TO 'mahjong', 'public'
AS $function$
WITH unpivoted_matches AS (
  SELECT
    m.id AS match_id,
    v.player_id,
    v.score,
    v.seat_name,
    ROW_NUMBER() OVER (PARTITION BY m.id ORDER BY v.score DESC, v.seat_no) as rank
  FROM mahjong.matches m
  CROSS JOIN LATERAL (
    VALUES
      (1, 'East', m.east_id, m.east_score),
      (2, 'South', m.south_id, m.south_score),
      (3, 'West', m.west_id, m.west_score),
      (4, 'North', m.north_id, m.north_score)
  ) AS v(seat_no, seat_name, player_id, score)
  WHERE m.tournament_bind_id = t_id
    AND (p_phase IS NULL OR m.group_tag = ANY(string_to_array(p_phase, ',')))
    AND v.player_id IS NOT NULL -- 过滤掉三麻的空北风位
    AND v.player_id != 1
)
SELECT
  u.player_id,
  p.nickname,
  public.discord_avatar_url(pd.discord_id, pd.avatar) AS avatar,
  COUNT(score) AS play_count,
  ROUND(AVG(u.rank)::numeric, 2) AS avg_rank,
  COUNT(CASE WHEN u.seat_name = 'East' THEN 1 END) AS east_count,
  ROUND(AVG(CASE WHEN u.seat_name = 'East' THEN u.rank END)::numeric, 2) AS avg_rank_east,
  COUNT(CASE WHEN u.seat_name = 'South' THEN 1 END) AS south_count,
  ROUND(AVG(CASE WHEN u.seat_name = 'South' THEN u.rank END)::numeric, 2) AS avg_rank_south,
  COUNT(CASE WHEN u.seat_name = 'West' THEN 1 END) AS west_count,
  ROUND(AVG(CASE WHEN u.seat_name = 'West' THEN u.rank END)::numeric, 2) AS avg_rank_west,
  COUNT(CASE WHEN u.seat_name = 'North' THEN 1 END) AS north_count,
  ROUND(AVG(CASE WHEN u.seat_name = 'North' THEN u.rank END)::numeric, 2) AS avg_rank_north,
  COUNT(CASE WHEN rank = 1 THEN 1 END) AS rank_1_count,
  ROUND(COUNT(CASE WHEN u.rank = 1 THEN 1 END) * 100.0 / COUNT(u.score), 2) AS top_rate_pct,
  COUNT(CASE WHEN rank = 2 THEN 1 END) AS rank_2_count,
  ROUND(COUNT(CASE WHEN u.rank IN (1, 2) THEN 1 END) * 100.0 / COUNT(u.score), 2) AS top2_rate_pct,
  COUNT(CASE WHEN rank = 3 THEN 1 END) AS rank_3_count,
  ROUND(COUNT(CASE WHEN u.rank != 4 THEN 1 END) * 100.0 / COUNT(u.score), 2) AS avoid_last_rate_pct,
  COUNT(CASE WHEN rank = 4 THEN 1 END) AS rank_4_count,
  ROUND(COUNT(CASE WHEN u.score < 0 THEN 1 END) * 100.0 / COUNT(u.score), 2) AS busting_rate_pct,
  ROUND((AVG(u.score)::numeric - 35000)/1000, 1) AS avg_score,
  ROUND(MAX((score::numeric - 35000)/1000), 1) AS highest_point,
  ROUND(MIN((score::numeric - 35000)/1000), 1) AS lowest_point
FROM unpivoted_matches u
JOIN mahjong.participants p ON u.player_id = p.account_id
LEFT JOIN public.discord_users pd ON p.discord_id = pd.discord_id
GROUP BY u.player_id, p.nickname, pd.discord_id, pd.avatar
ORDER BY avg_rank ASC;
$function$
;

CREATE OR REPLACE FUNCTION mahjong.get_tournament_playstyle_stats(t_id uuid, p_phase text DEFAULT NULL::text)
 RETURNS TABLE(player_id integer, nickname text, avatar text, total_rounds bigint, win_rate numeric, deal_in_rate numeric, tsumo_rate numeric, dama_rate numeric, exhaustive_draw_rate numeric, draw_tenpai_rate numeric, call_rate numeric, riichi_rate numeric, avg_turns numeric, avg_win_score numeric, avg_deal_in_score numeric, avg_baopai numeric, li_baopai_rate_pct numeric, babei_rate_pct numeric)
 LANGUAGE sql
 SET search_path TO 'mahjong', 'public'
AS $function$
WITH player_rounds AS (
    SELECT
      m.id AS match_id,
      pr.id AS round_id,
      v.seat_index,
      v.player_id,
      pr.won_seat,
      pr.ron_seat,
      pr.won_type,
      pr.win_turn,
      (pr.delta_scores ->> v.seat_index)::numeric AS delta_score,
      (pr.riichi_status ->> v.seat_index)::int AS is_riichi,
      (pr.fulo_status ->> v.seat_index)::int AS is_fulo,
      (pr.draw_tenpai ->> v.seat_index)::int AS is_tenpai,
      COALESCE((pr.won_yaku ->> '31')::int, 0) AS count_dora,
      COALESCE((pr.won_yaku ->> '32')::int, 0) AS count_akadora,
      COALESCE((pr.won_yaku ->> '33')::int, 0) AS count_uradora,
      COALESCE((pr.won_yaku ->> '34')::int, 0) AS count_kitadora,
      COALESCE((pr.babei_status ->> v.seat_index)::int, 0) AS babei_count
    FROM mahjong.matches m
    JOIN mahjong.paipu_rounds pr ON m.uuid = pr.paipu_id
    CROSS JOIN LATERAL (
      VALUES
        (0, m.east_id),
        (1, m.south_id),
        (2, m.west_id),
        (3, m.north_id)
    ) AS v(seat_index, player_id)
    WHERE m.tournament_bind_id = t_id
      AND (p_phase IS NULL OR m.group_tag = ANY(string_to_array(p_phase, ',')))
      AND v.player_id IS NOT NULL
      AND v.player_id != 1
  )
  SELECT
    u.player_id,
    p.nickname,
    public.discord_avatar_url(pd.discord_id, pd.avatar) AS avatar,
    COUNT(u.round_id) AS total_rounds,
    ROUND(COUNT(CASE WHEN u.won_seat = u.seat_index THEN 1 END) * 100.0 / COUNT(u.round_id), 2) AS win_rate,
    ROUND(COUNT(CASE WHEN u.ron_seat = u.seat_index THEN 1 END) * 100.0 / COUNT(u.round_id), 2) AS deal_in_rate,
    ROUND(COUNT(CASE WHEN u.won_seat = u.seat_index AND u.won_type = 'zimo' THEN 1 END) * 100.0 /
          NULLIF(COUNT(CASE WHEN u.won_seat = u.seat_index THEN 1 END), 0), 2) AS tsumo_rate,
    ROUND(COUNT(CASE WHEN u.won_seat = u.seat_index AND u.is_riichi = 0 AND u.is_fulo = 0 THEN 1 END) * 100.0 /
          NULLIF(COUNT(CASE WHEN u.won_seat = u.seat_index THEN 1 END), 0), 2) AS dama_rate,
    ROUND(COUNT(CASE WHEN u.won_type = 'draw' THEN 1 END) * 100.0 / COUNT(u.round_id), 2) AS exhaustive_draw_rate,
    ROUND(COUNT(CASE WHEN u.won_type = 'draw' AND u.is_tenpai = 1 THEN 1 END) * 100.0 /
          NULLIF(COUNT(CASE WHEN u.won_type = 'draw' THEN 1 END), 0), 2) AS draw_tenpai_rate,
    ROUND(COUNT(CASE WHEN u.is_fulo = 1 THEN 1 END) * 100.0 / COUNT(u.round_id), 2) AS call_rate,
    ROUND(COUNT(CASE WHEN u.is_riichi = 1 THEN 1 END) * 100.0 / COUNT(u.round_id), 2) AS riichi_rate,
    ROUND(AVG(CASE WHEN u.won_seat = u.seat_index THEN u.win_turn END)::numeric, 2) AS avg_turns,
    ROUND(AVG(CASE WHEN u.won_seat = u.seat_index THEN u.delta_score END)::numeric, 0) AS avg_win_score,
    ROUND(AVG(CASE WHEN u.ron_seat = u.seat_index THEN ABS(u.delta_score) END)::numeric, 0) AS avg_deal_in_score,
    ROUND(AVG(CASE WHEN u.won_seat = u.seat_index
                   THEN u.count_dora + u.count_akadora + u.count_uradora + u.count_kitadora
              END)::numeric, 2) AS avg_baopai,
    ROUND(COUNT(CASE WHEN u.won_seat = u.seat_index AND u.is_riichi = 1 AND u.count_uradora > 0 THEN 1 END) * 100.0 /
          NULLIF(COUNT(CASE WHEN u.won_seat = u.seat_index AND u.is_riichi = 1 THEN 1 END), 0), 2) AS li_baopai_rate_pct,
    ROUND(COUNT(CASE WHEN u.babei_count > 0 THEN 1 END) * 100.0 / COUNT(u.round_id), 2) AS babei_rate_pct
  FROM player_rounds u
  JOIN mahjong.participants p ON u.player_id = p.account_id
  LEFT JOIN public.discord_users pd ON p.discord_id = pd.discord_id
  GROUP BY u.player_id, p.nickname, pd.discord_id, pd.avatar
  ORDER BY total_rounds DESC;
$function$
;

CREATE OR REPLACE FUNCTION mahjong.get_tournament_yakuman(t_id uuid, p_phase text DEFAULT NULL::text)
 RETURNS TABLE(match_id text, game_no smallint, played_on date, chang smallint, ju smallint, ben smallint, player_id integer, nickname text, avatar text, yaku_ids integer[], yaku_names text[], is_counted boolean, han_total integer, won_type text, points integer)
 LANGUAGE sql
 SET search_path TO 'mahjong', 'public'
AS $function$
  SELECT
    m.uuid,
    m.tag,
    -- Tournaments are played on China time; a UTC date would shift late games a day.
    (m.start_time AT TIME ZONE 'Asia/Shanghai')::date,
    pr.chang,
    pr.ju,
    pr.ben,
    v.player_id,
    p.nickname,
    public.discord_avatar_url(pd.discord_id, pd.avatar),
    COALESCE(y.ids, '{}'::int[]),
    n.names,
    y.ids IS NULL,
    CASE WHEN y.ids IS NULL THEN y.total::int END,
    pr.won_type,
    (pr.delta_scores ->> v.seat_index)::int
  FROM mahjong.matches m
  JOIN mahjong.paipu_rounds pr ON m.uuid = pr.paipu_id
  CROSS JOIN LATERAL (
    VALUES
      (0, m.east_id),
      (1, m.south_id),
      (2, m.west_id),
      (3, m.north_id)
  ) AS v(seat_index, player_id)
  JOIN mahjong.participants p ON v.player_id = p.account_id
  LEFT JOIN public.discord_users pd ON p.discord_id = pd.discord_id
  CROSS JOIN LATERAL (
    SELECT
      array_agg(e.key::int ORDER BY e.key::int) FILTER (WHERE e.key::int >= 35) AS ids,
      sum(e.value::int) AS total
    FROM jsonb_each_text(CASE WHEN jsonb_typeof(pr.won_yaku) = 'object' THEN pr.won_yaku ELSE '{}'::jsonb END) e
    WHERE e.key ~ '^[0-9]{1,6}$' AND e.value ~ '^[0-9]{1,6}$'
  ) y
  CROSS JOIN LATERAL (
    SELECT COALESCE(array_agg(COALESCE(d.name_chs_t, '役滿 #' || i) ORDER BY i), '{}'::text[]) AS names
    FROM unnest(COALESCE(y.ids, '{}'::int[])) AS i
    LEFT JOIN mahjong.paipu_yaku_dict d ON d.id = i
  ) n
  WHERE m.tournament_bind_id = t_id
    AND (p_phase IS NULL OR m.group_tag = ANY(string_to_array(p_phase, ',')))
    AND v.player_id IS NOT NULL
    AND v.player_id != 1
    AND pr.won_seat = v.seat_index
    AND jsonb_typeof(pr.won_yaku) = 'object'
    AND (y.ids IS NOT NULL OR y.total >= 13)
  ORDER BY m.start_time, m.id, pr.id
$function$
;

-- 4. The TRPG skill leaderboard. Same columns, names and order as the baseline view; the avatar now comes from the
--    helper (a player without a hash gets their own default avatar instead of always embed/avatars/0.png).
--    The view's output column keeps the name `avatar_url`: it is a URL, and the leaderboard API and page read it.
CREATE OR REPLACE VIEW trpg.v_skill_leaderboard WITH (security_invoker=true) AS
 WITH ranked_attempts AS (
         SELECT skill_test_attempts.id,
            skill_test_attempts.discord_id,
            skill_test_attempts.module_id,
            skill_test_attempts.score,
            skill_test_attempts.rating,
            skill_test_attempts.metrics,
            skill_test_attempts.created_at,
            row_number() OVER (PARTITION BY skill_test_attempts.module_id, skill_test_attempts.discord_id ORDER BY skill_test_attempts.score DESC, skill_test_attempts.created_at) AS rank_order
           FROM trpg.skill_test_attempts
        ), best_per_player AS (
         SELECT ranked_attempts.id,
            ranked_attempts.discord_id,
            ranked_attempts.module_id,
            ranked_attempts.score,
            ranked_attempts.rating,
            ranked_attempts.metrics,
            ranked_attempts.created_at,
            ranked_attempts.rank_order
           FROM ranked_attempts
          WHERE (ranked_attempts.rank_order = 1)
        )
 SELECT b.module_id,
    dense_rank() OVER (PARTITION BY b.module_id ORDER BY b.score DESC, b.created_at) AS global_rank,
    (b.discord_id)::text AS discord_id,
    COALESCE(p.username, ('Operator_'::text || "right"((b.discord_id)::text, 4))) AS operator_name,
    public.discord_avatar_url(b.discord_id, p.avatar) AS avatar_url,
    b.score,
    b.rating,
    b.metrics,
    b.created_at
   FROM (best_per_player b
     LEFT JOIN public.discord_users p ON ((b.discord_id = p.discord_id)));

-- 5. Fail the migration if a function lost its search_path or grants, or the view lost security_invoker.
DO $$
DECLARE
  fn regprocedure;
BEGIN
  FOREACH fn IN ARRAY ARRAY[
    'mahjong.get_tournament_match_stats(uuid, text)'::regprocedure,
    'mahjong.get_tournament_playstyle_stats(uuid, text)'::regprocedure,
    'mahjong.get_tournament_yakuman(uuid, text)'::regprocedure
  ] LOOP
    IF position('discord_avatar_url' IN (SELECT prosrc FROM pg_proc WHERE oid = fn)) = 0 THEN
      RAISE EXCEPTION '% does not use the avatar helper', fn;
    END IF;
    IF (SELECT proconfig FROM pg_proc WHERE oid = fn) IS DISTINCT FROM ARRAY['search_path=mahjong, public'] THEN
      RAISE EXCEPTION '% lost its search_path', fn;
    END IF;
    IF NOT has_function_privilege('service_role', fn, 'EXECUTE') THEN
      RAISE EXCEPTION '% lost the service_role EXECUTE grant', fn;
    END IF;
  END LOOP;
  IF NOT (has_function_privilege('anon', 'mahjong.get_tournament_match_stats(uuid, text)'::regprocedure, 'EXECUTE')
          AND has_function_privilege('authenticated', 'mahjong.get_tournament_match_stats(uuid, text)'::regprocedure, 'EXECUTE')
          AND has_function_privilege('anon', 'mahjong.get_tournament_playstyle_stats(uuid, text)'::regprocedure, 'EXECUTE')
          AND has_function_privilege('authenticated', 'mahjong.get_tournament_playstyle_stats(uuid, text)'::regprocedure, 'EXECUTE')) THEN
    RAISE EXCEPTION 'a stats function lost an API-role EXECUTE grant';
  END IF;
  IF has_function_privilege('anon', 'mahjong.get_tournament_yakuman(uuid, text)'::regprocedure, 'EXECUTE') THEN
    RAISE EXCEPTION 'get_tournament_yakuman became callable by anon';
  END IF;
  IF NOT (SELECT coalesce('security_invoker=true' = ANY(reloptions), false) FROM pg_class WHERE oid = 'trpg.v_skill_leaderboard'::regclass) THEN
    RAISE EXCEPTION 'trpg.v_skill_leaderboard lost security_invoker';
  END IF;
  -- the helper: hash, animated hash, default avatar, no row
  IF public.discord_avatar_url(1, 'a_' || repeat('0', 32)) <> 'https://cdn.discordapp.com/avatars/1/a_' || repeat('0', 32) || '.gif'
     OR public.discord_avatar_url(1, repeat('f', 32)) <> 'https://cdn.discordapp.com/avatars/1/' || repeat('f', 32) || '.png'
     OR public.discord_avatar_url(4194304 * 7 + 5, NULL) <> 'https://cdn.discordapp.com/embed/avatars/1.png'
     OR public.discord_avatar_url(NULL, NULL) IS NOT NULL THEN
    RAISE EXCEPTION 'public.discord_avatar_url returns a wrong URL';
  END IF;
END $$;

COMMIT;
