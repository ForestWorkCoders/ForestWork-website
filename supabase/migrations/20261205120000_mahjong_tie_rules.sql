-- Mahjong tie rules (WL25c, #402).
--
-- A. Seat order inside a game. Equal final scores rank by seat, east > south > west > north
--    (earlier seat first), as Mahjong Soul does. RANK() gave equal scores the same place, so
--    uma no longer summed to zero. A 3-player game has a NULL north: that seat is not a row.
--    Changes get_player_recent_ranks, get_tournament_match_stats and monthly_player_ranks.
--    (mahjongResults.ts and players/[id]/sanma.get.ts do the same in TypeScript.)
--
-- B. Standings tie-break, regular tournaments only (tournaments.format = 'regular'). Players level on
--    total points are ordered by:
--      1. more games played
--      2. lower average game rank over all their games in the tournament
--      3. head-to-head: lower average rank over only the games where both sat at the same table
--      4. lower rank in the most recent game where both sat at the same table
--      5. lower rank in each player's own most recent game
--    still level: they share the place.
--    Steps 3-4 run only on a group that is exactly 2 players after step 2 (a 3-way head-to-head can
--    loop); a group of 3 or more still level after step 2 goes straight to step 5.
--    DNF and result_exclusions rows are not ranked, so they never take part. Other formats keep ordering
--    by total points only.
--
-- Signatures and grants are unchanged (CREATE OR REPLACE keeps them). The view keeps its columns.
-- "Most recent" = start_time, then tag, then uuid (the same order in mahjongResults.ts).
-- Averages are compared as sums: players in one tie group have played the same number of games
-- (step 2), and the two players of a head-to-head pair share the same set of games (step 3).

-- 1. get_player_recent_ranks: seat order on equal scores
CREATE OR REPLACE FUNCTION mahjong.get_player_recent_ranks(p_player_id integer, matches_count integer DEFAULT 20)
 RETURNS integer[]
 LANGUAGE plpgsql
 SET search_path TO 'mahjong', 'public'
AS $function$
DECLARE
    result_ranks integer[];
BEGIN
    WITH recent_matches AS (
        -- 1. 快速索引定位：先按时间倒序锁定该玩家参与的最近 N 场比赛
        SELECT id, start_time, east_id, east_score, south_id, south_score, west_id, west_score, north_id, north_score
        FROM mahjong.matches
        WHERE p_player_id IN (east_id, south_id, west_id, north_id)
        ORDER BY start_time DESC
        LIMIT matches_count
    ),
    unpivoted_scores AS (
        -- 2. 解表：优雅展开为选手-得分对，自动过滤人机与三麻空北位
        --    同分時依座位順序 (東 > 南 > 西 > 北) 排名
        SELECT 
            m.id AS match_id,
            m.start_time,
            p.player_id,
            p.score,
            ROW_NUMBER() OVER (PARTITION BY m.id ORDER BY p.score DESC, p.seat)::integer AS calculated_rank
        FROM recent_matches m
        CROSS JOIN LATERAL (
            VALUES 
                (1, m.east_id, m.east_score),
                (2, m.south_id, m.south_score),
                (3, m.west_id, m.west_score),
                (4, m.north_id, m.north_score)
        ) AS p(seat, player_id, score)
        WHERE p.player_id IS NOT NULL AND p.score IS NOT NULL
    )
    -- 3. 提取目标玩家在该批对局中的顺位，按时间倒序聚合成数组
    SELECT ARRAY_AGG(calculated_rank ORDER BY start_time DESC)
    INTO result_ranks
    FROM unpivoted_scores
    WHERE player_id = p_player_id;

    RETURN COALESCE(result_ranks, ARRAY[]::integer[]);
END;
$function$
;

-- 2. get_tournament_match_stats: seat order on equal scores (rest of the body as in discord_users.sql)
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
    AND (p_phase IS NULL OR m.group_tag = p_phase)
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

-- 3. monthly_player_ranks: seat order in a game, tie-break between players level on points.
--    Same columns as 20261204120000_mahjong_result_exclusions.sql.
CREATE OR REPLACE VIEW mahjong.monthly_player_ranks WITH (security_invoker=true) AS
 WITH match_players AS (
         SELECT m.tournament_bind_id,
            m.uuid,
            m.start_time,
            m.tag,
            1 AS seat,
            m.east_id AS account_id,
            m.east_score AS score,
            r.basepts,
            r.uma1,
            r.uma2,
            r.uma3,
            r.uma4
           FROM (mahjong.matches m
             LEFT JOIN mahjong.rules r ON ((m.tournament_bind_id = r.id)))
        UNION ALL
         SELECT m.tournament_bind_id,
            m.uuid,
            m.start_time,
            m.tag,
            2 AS seat,
            m.south_id AS account_id,
            m.south_score AS score,
            r.basepts,
            r.uma1,
            r.uma2,
            r.uma3,
            r.uma4
           FROM (mahjong.matches m
             LEFT JOIN mahjong.rules r ON ((m.tournament_bind_id = r.id)))
        UNION ALL
         SELECT m.tournament_bind_id,
            m.uuid,
            m.start_time,
            m.tag,
            3 AS seat,
            m.west_id AS account_id,
            m.west_score AS score,
            r.basepts,
            r.uma1,
            r.uma2,
            r.uma3,
            r.uma4
           FROM (mahjong.matches m
             LEFT JOIN mahjong.rules r ON ((m.tournament_bind_id = r.id)))
        UNION ALL
         SELECT m.tournament_bind_id,
            m.uuid,
            m.start_time,
            m.tag,
            4 AS seat,
            m.north_id AS account_id,
            m.north_score AS score,
            r.basepts,
            r.uma1,
            r.uma2,
            r.uma3,
            r.uma4
           FROM (mahjong.matches m
             LEFT JOIN mahjong.rules r ON ((m.tournament_bind_id = r.id)))
          WHERE (m.north_id IS NOT NULL)
        ), game_ranks AS (
         SELECT match_players.tournament_bind_id,
            match_players.uuid,
            match_players.start_time,
            match_players.tag,
            match_players.account_id,
            match_players.score,
            row_number() OVER (PARTITION BY match_players.uuid ORDER BY match_players.score DESC, match_players.seat) AS game_rank,
            match_players.basepts,
            match_players.uma1,
            match_players.uma2,
            match_players.uma3,
            match_players.uma4
           FROM match_players
        ), game_points AS (
         SELECT game_ranks.tournament_bind_id,
            game_ranks.account_id,
            ((((game_ranks.score)::numeric - COALESCE(game_ranks.basepts, (25000)::numeric)) / 1000.00) +
                CASE game_ranks.game_rank
                    WHEN 1 THEN COALESCE(game_ranks.uma1, (15)::numeric)
                    WHEN 2 THEN COALESCE(game_ranks.uma2, (5)::numeric)
                    WHEN 3 THEN COALESCE(game_ranks.uma3, ('-5'::integer)::numeric)
                    WHEN 4 THEN COALESCE(game_ranks.uma4, ('-15'::integer)::numeric)
                    ELSE (0)::numeric
                END) AS pts
           FROM game_ranks
        ), player_tournament_stats AS (
         SELECT game_points.account_id,
            game_points.tournament_bind_id,
            round(sum(game_points.pts), 2) AS total_pts,
            count(*) AS games_played
           FROM game_points
          GROUP BY game_points.account_id, game_points.tournament_bind_id
        ), filtered_players AS (
         SELECT pts.account_id,
            pts.tournament_bind_id,
            pts.total_pts,
            pts.games_played,
            (t.format = 'regular') AS is_regular
           FROM (player_tournament_stats pts
             JOIN mahjong.tournaments t ON ((pts.tournament_bind_id = t.id)))
          WHERE ((pts.account_id <> 1) AND (pts.games_played >= t."dnfThreshold")
            AND NOT EXISTS (SELECT 1 FROM mahjong.result_exclusions x
                             WHERE x.tournament_id = pts.tournament_bind_id AND x.account_id = pts.account_id))
        ), tie_own AS (
         -- Steps 2 and 5 (own games), one pass. Only regular tournaments need them; the others stay NULL = level.
         SELECT g.tournament_bind_id,
            g.account_id,
            sum(g.game_rank) AS sum_rank,
            (array_agg(g.game_rank ORDER BY g.start_time DESC, g.tag DESC, g.uuid COLLATE "C" DESC))[1] AS last_rank
           FROM game_ranks g
             JOIN mahjong.tournaments t ON t.id = g.tournament_bind_id AND t.format = 'regular'
          GROUP BY g.tournament_bind_id, g.account_id
        ), tie_stats AS (
         SELECT fp.account_id,
            fp.tournament_bind_id,
            fp.total_pts,
            fp.games_played,
            fp.is_regular,
            o.sum_rank,
            o.last_rank
           FROM filtered_players fp
             LEFT JOIN tie_own o ON o.tournament_bind_id = fp.tournament_bind_id AND o.account_id = fp.account_id
        ), tie_groups AS (
         -- Players level after steps 1-2. Only a group of exactly 2 gets head-to-head.
         SELECT ts.*,
            count(*) OVER (PARTITION BY ts.tournament_bind_id, ts.total_pts, ts.games_played, ts.sum_rank) AS group_size
           FROM tie_stats ts
        ), tie_pairs AS (
         SELECT tg.*,
            o.account_id AS partner_id
           FROM tie_groups tg
             LEFT JOIN tie_groups o ON tg.is_regular AND tg.group_size = 2 AND o.group_size = 2
              AND o.tournament_bind_id = tg.tournament_bind_id AND o.total_pts = tg.total_pts
              AND o.games_played = tg.games_played AND o.sum_rank = tg.sum_rank
              AND o.account_id <> tg.account_id
        ), tie_h2h AS (
         -- Steps 3-4: the pair's shared games (same uuid), from this player's side. No row if they never shared a table.
         SELECT p.tournament_bind_id,
            p.account_id,
            sum(a.game_rank) AS h2h_sum,
            (array_agg(a.game_rank ORDER BY a.start_time DESC, a.tag DESC, a.uuid COLLATE "C" DESC))[1] AS h2h_last
           FROM tie_pairs p
             JOIN game_ranks a ON a.tournament_bind_id = p.tournament_bind_id AND a.account_id = p.account_id
             JOIN game_ranks b ON b.uuid = a.uuid AND b.account_id = p.partner_id
          WHERE p.partner_id IS NOT NULL
          GROUP BY p.tournament_bind_id, p.account_id
        ), tie_keys AS (
         SELECT tp.*,
            h.h2h_sum,
            h.h2h_last
           FROM tie_pairs tp
             LEFT JOIN tie_h2h h ON h.tournament_bind_id = tp.tournament_bind_id AND h.account_id = tp.account_id
        ), tournament_ranks AS (
         SELECT tk.account_id,
            tk.tournament_bind_id,
            tk.total_pts,
            tk.games_played,
            rank() OVER (PARTITION BY tk.tournament_bind_id
                ORDER BY tk.total_pts DESC,
                  CASE WHEN tk.is_regular THEN tk.games_played END DESC,
                  tk.sum_rank,
                  tk.h2h_sum,
                  tk.h2h_last,
                  tk.last_rank) AS final_rank
           FROM tie_keys tk
        )
 SELECT tr.account_id,
    tr.tournament_bind_id,
    fc.year,
    fc.month,
    COALESCE(((fc.points_map ->> (tr.final_rank)::text))::integer, 0) AS points,
    tr.total_pts AS raw_score,
    tr.games_played AS played_rounds,
    tr.final_rank AS month_rank
   FROM (tournament_ranks tr
     JOIN mahjong.fwmp_configs fc ON ((tr.tournament_bind_id = fc.tournament_bind_id)))
  WHERE (COALESCE(((fc.points_map ->> (tr.final_rank)::text))::integer, 0) > 0);

GRANT SELECT ON TABLE mahjong.monthly_player_ranks TO anon;
GRANT SELECT ON TABLE mahjong.monthly_player_ranks TO authenticated;
GRANT SELECT ON TABLE mahjong.monthly_player_ranks TO service_role;

-- Fail the migration if a signature, a grant or the view's shape changed.
DO $$
BEGIN
  IF NOT (SELECT coalesce('security_invoker=true' = ANY (reloptions), false)
            FROM pg_class WHERE oid = 'mahjong.monthly_player_ranks'::regclass) THEN
    RAISE EXCEPTION 'monthly_player_ranks lost security_invoker';
  END IF;
  IF (SELECT string_agg(attname, ',' ORDER BY attnum) FROM pg_attribute
       WHERE attrelid = 'mahjong.monthly_player_ranks'::regclass AND attnum > 0 AND NOT attisdropped)
     <> 'account_id,tournament_bind_id,year,month,points,raw_score,played_rounds,month_rank' THEN
    RAISE EXCEPTION 'monthly_player_ranks columns changed';
  END IF;
  IF to_regprocedure('mahjong.get_player_recent_ranks(integer,integer)') IS NULL
     OR to_regprocedure('mahjong.get_tournament_match_stats(uuid,text)') IS NULL THEN
    RAISE EXCEPTION 'a mahjong stats function lost its signature';
  END IF;
END $$;
