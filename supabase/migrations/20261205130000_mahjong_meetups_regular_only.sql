-- Meet-up and seat frequency count regular (monthly league) tournaments only.
--
-- Seating spreads players by how often they already met in the monthly league.
-- Invitational, relay, event and external tournaments are not league play, so
-- their games must not push two players apart (or toward a seat) at the next
-- league draw. Both functions now inner-join mahjong.tournaments and keep
-- format = 'regular'. matches.tournament_bind_id is NOT NULL, so the join drops
-- no regular-tournament game.
--
-- CREATE OR REPLACE keeps signatures, search_path and existing grants.

CREATE OR REPLACE FUNCTION mahjong.get_player_meetup_frequency(p_start_time timestamp with time zone DEFAULT '2026-07-01 00:00:00+00'::timestamp with time zone, p_tournament_id uuid DEFAULT NULL::uuid)
 RETURNS TABLE(player1 integer, player1_name text, player2 integer, player2_name text, meet_up_count bigint)
 LANGUAGE plpgsql
 SET search_path TO 'mahjong', 'public'
AS $function$
BEGIN
    RETURN QUERY
    WITH match_players AS (
        -- 将 matches 横向的 (east, south, west, north) 展平为纵向，自动过滤 NULL 与人机
        SELECT m.id AS match_id, m.east_id AS player_id FROM mahjong.matches m JOIN mahjong.tournaments t ON t.id = m.tournament_bind_id AND t.format = 'regular'
        WHERE (p_tournament_id IS NULL OR m.tournament_bind_id = p_tournament_id)
          AND (p_start_time IS NULL OR m.start_time >= p_start_time)
          AND m.east_id IS NOT NULL AND m.east_id <> 1
        UNION ALL
        SELECT m.id AS match_id, m.south_id AS player_id FROM mahjong.matches m JOIN mahjong.tournaments t ON t.id = m.tournament_bind_id AND t.format = 'regular'
        WHERE (p_tournament_id IS NULL OR m.tournament_bind_id = p_tournament_id)
          AND (p_start_time IS NULL OR m.start_time >= p_start_time)
          AND m.south_id IS NOT NULL AND m.south_id <> 1
        UNION ALL
        SELECT m.id AS match_id, m.west_id AS player_id FROM mahjong.matches m JOIN mahjong.tournaments t ON t.id = m.tournament_bind_id AND t.format = 'regular'
        WHERE (p_tournament_id IS NULL OR m.tournament_bind_id = p_tournament_id)
          AND (p_start_time IS NULL OR m.start_time >= p_start_time)
          AND m.west_id IS NOT NULL AND m.west_id <> 1
        UNION ALL
        SELECT m.id AS match_id, m.north_id AS player_id FROM mahjong.matches m JOIN mahjong.tournaments t ON t.id = m.tournament_bind_id AND t.format = 'regular'
        WHERE (p_tournament_id IS NULL OR m.tournament_bind_id = p_tournament_id)
          AND (p_start_time IS NULL OR m.start_time >= p_start_time)
          AND m.north_id IS NOT NULL AND m.north_id <> 1
    ),
    player_pairs AS (
        -- 优雅自连接：a.player_id < b.player_id 自动保证无序二元组唯一，不漏掉任何一家
        SELECT 
            a.player_id AS p1,
            b.player_id AS p2
        FROM match_players a
        JOIN match_players b 
          ON a.match_id = b.match_id 
         AND a.player_id < b.player_id
    )
    SELECT
        pp.p1 AS player1,
        COALESCE(part1.nickname, 'Unknown_' || pp.p1::text) AS player1_name,
        pp.p2 AS player2,
        COALESCE(part2.nickname, 'Unknown_' || pp.p2::text) AS player2_name,
        COUNT(*) AS meet_up_count
    FROM player_pairs pp
    LEFT JOIN mahjong.participants part1 ON pp.p1 = part1.account_id
    LEFT JOIN mahjong.participants part2 ON pp.p2 = part2.account_id
    GROUP BY pp.p1, part1.nickname, pp.p2, part2.nickname
    ORDER BY meet_up_count DESC;
END;
$function$
;

CREATE OR REPLACE FUNCTION mahjong.get_seat_frequency(p_start_time timestamp with time zone DEFAULT '2026-07-01 00:00:00+00'::timestamp with time zone, p_tournament_id uuid DEFAULT NULL::uuid)
 RETURNS TABLE(account_id integer, mahjong_username text, east bigint, south bigint, west bigint, north bigint)
 LANGUAGE plpgsql
 SET search_path TO 'mahjong', 'public'
AS $function$
BEGIN
    RETURN QUERY
    WITH seat_actions AS (
        -- 单次解表，将 4 个座位展平为 (player_id, seat_name)
        SELECT 
            p.player_id,
            p.seat_name
        FROM mahjong.matches m
        JOIN mahjong.tournaments t ON t.id = m.tournament_bind_id AND t.format = 'regular'
        CROSS JOIN LATERAL (
            VALUES 
                (m.east_id, 'east'),
                (m.south_id, 'south'),
                (m.west_id, 'west'),
                (m.north_id, 'north')
        ) AS p(player_id, seat_name)
        WHERE (p_tournament_id IS NULL OR m.tournament_bind_id = p_tournament_id)
          AND (p_start_time IS NULL OR m.start_time >= p_start_time)
          AND p.player_id IS NOT NULL 
          AND p.player_id <> 1 -- 过滤掉系统占位/人机账号
    )
    SELECT 
        sa.player_id AS account_id,
        COALESCE(part.nickname, 'Unknown_' || sa.player_id::text) AS mahjong_username,
        COUNT(*) FILTER (WHERE sa.seat_name = 'east') AS east,
        COUNT(*) FILTER (WHERE sa.seat_name = 'south') AS south,
        COUNT(*) FILTER (WHERE sa.seat_name = 'west') AS west,
        COUNT(*) FILTER (WHERE sa.seat_name = 'north') AS north
    FROM seat_actions sa
    LEFT JOIN mahjong.participants part ON sa.player_id = part.account_id
    GROUP BY sa.player_id, part.nickname
    ORDER BY sa.player_id;
END;
$function$
;

-- Fail the migration if either function lost the filter, its search_path or its API grants.
DO $$
DECLARE
  fn regprocedure;
BEGIN
  FOREACH fn IN ARRAY ARRAY[
    'mahjong.get_player_meetup_frequency(timestamptz, uuid)'::regprocedure,
    'mahjong.get_seat_frequency(timestamptz, uuid)'::regprocedure
  ] LOOP
    IF position('format = ''regular''' IN (SELECT prosrc FROM pg_proc WHERE oid = fn)) = 0 THEN
      RAISE EXCEPTION '% does not filter on regular tournaments', fn;
    END IF;
    IF (SELECT proconfig FROM pg_proc WHERE oid = fn) IS DISTINCT FROM ARRAY['search_path=mahjong, public'] THEN
      RAISE EXCEPTION '% lost its search_path', fn;
    END IF;
    IF NOT (has_function_privilege('anon', fn, 'EXECUTE')
            AND has_function_privilege('authenticated', fn, 'EXECUTE')
            AND has_function_privilege('service_role', fn, 'EXECUTE')) THEN
      RAISE EXCEPTION '% lost an API-role EXECUTE grant', fn;
    END IF;
  END LOOP;
END $$;
