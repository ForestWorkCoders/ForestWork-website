-- p_phase takes a comma list of group tags (WL25a).
--
-- A multi-table phase (A1, A2, ...) has one group_tag per table, so its stats tab asks for all of them at once:
-- p_phase = 'A1,A2,A3,A4'. One tag and NULL behave exactly as before; the only change in each function is the filter
--   group_tag = p_phase   ->   group_tag = ANY(string_to_array(p_phase, ','))
-- Applies to get_tournament_match_stats, get_tournament_playstyle_stats and get_tournament_yakuman (the Player Stats tab
-- calls all three with the same phase).
--
-- Bodies are the latest definitions: match_stats from 20261205120000_mahjong_tie_rules.sql (seat-order ROW_NUMBER),
-- playstyle_stats from 20261128002952_discord_users.sql, yakuman from 20261204130000_mahjong_yakuman_rpc.sql.
-- Signatures (uuid, text) are unchanged, so app/types/database.types.ts needs no regeneration.
-- CREATE OR REPLACE keeps search_path and existing grants; the check at the end fails the migration if either moved.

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
  pd.avatar_url AS avatar,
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
GROUP BY u.player_id, p.nickname, pd.avatar_url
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
    pd.avatar_url AS avatar,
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
  GROUP BY u.player_id, p.nickname, pd.avatar_url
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
    pd.avatar_url,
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

-- Fail the migration if a function lost the list filter, its search_path or its grants.
DO $$
DECLARE
  fn regprocedure;
BEGIN
  FOREACH fn IN ARRAY ARRAY[
    'mahjong.get_tournament_match_stats(uuid, text)'::regprocedure,
    'mahjong.get_tournament_playstyle_stats(uuid, text)'::regprocedure,
    'mahjong.get_tournament_yakuman(uuid, text)'::regprocedure
  ] LOOP
    IF position('string_to_array(p_phase' IN (SELECT prosrc FROM pg_proc WHERE oid = fn)) = 0 THEN
      RAISE EXCEPTION '% does not take a tag list', fn;
    END IF;
    IF (SELECT proconfig FROM pg_proc WHERE oid = fn) IS DISTINCT FROM ARRAY['search_path=mahjong, public'] THEN
      RAISE EXCEPTION '% lost its search_path', fn;
    END IF;
    IF NOT has_function_privilege('service_role', fn, 'EXECUTE') THEN
      RAISE EXCEPTION '% lost the service_role EXECUTE grant', fn;
    END IF;
  END LOOP;
  -- match and playstyle stats are also open to the API roles (baseline grants); yakuman stays service_role only
  IF NOT (has_function_privilege('anon', 'mahjong.get_tournament_match_stats(uuid, text)'::regprocedure, 'EXECUTE')
          AND has_function_privilege('authenticated', 'mahjong.get_tournament_match_stats(uuid, text)'::regprocedure, 'EXECUTE')
          AND has_function_privilege('anon', 'mahjong.get_tournament_playstyle_stats(uuid, text)'::regprocedure, 'EXECUTE')
          AND has_function_privilege('authenticated', 'mahjong.get_tournament_playstyle_stats(uuid, text)'::regprocedure, 'EXECUTE')) THEN
    RAISE EXCEPTION 'a stats function lost an API-role EXECUTE grant';
  END IF;
  IF has_function_privilege('anon', 'mahjong.get_tournament_yakuman(uuid, text)'::regprocedure, 'EXECUTE') THEN
    RAISE EXCEPTION 'get_tournament_yakuman became callable by anon';
  END IF;
END $$;
