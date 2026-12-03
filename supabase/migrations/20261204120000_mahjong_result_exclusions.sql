-- Result exclusions: players whose month score was cancelled by a penalty ruling.
--
-- A row means "this player's result in this tournament does not count". The
-- monthly_player_ranks view skips them before it ranks, so everyone below moves
-- up one place. post_id points at the penalty notice that explains it.
--
-- Public read like the rest of the mahjong schema; writes only by the service
-- role or the table owner (the rows are inserted by hand).

CREATE TABLE mahjong.result_exclusions (
  tournament_id uuid NOT NULL REFERENCES mahjong.tournaments(id) ON DELETE CASCADE,
  account_id integer NOT NULL REFERENCES mahjong.participants(account_id),
  post_id uuid REFERENCES mahjong.posts(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tournament_id, account_id)
);

COMMENT ON TABLE mahjong.result_exclusions IS
  'Players whose result in a tournament was cancelled by a penalty ruling. monthly_player_ranks ignores them.';

ALTER TABLE mahjong.result_exclusions ENABLE ROW LEVEL SECURITY;

CREATE POLICY result_exclusions_public_read ON mahjong.result_exclusions
  FOR SELECT TO anon, authenticated USING (true);

REVOKE ALL ON mahjong.result_exclusions FROM anon, authenticated;
GRANT SELECT ON mahjong.result_exclusions TO anon, authenticated;
GRANT ALL ON mahjong.result_exclusions TO service_role;

-- Same view as the baseline, plus the NOT EXISTS in filtered_players.
CREATE OR REPLACE VIEW mahjong.monthly_player_ranks WITH (security_invoker=true) AS
 WITH match_players AS (
         SELECT m.tournament_bind_id,
            m.uuid,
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
            match_players.account_id,
            match_players.score,
            rank() OVER (PARTITION BY match_players.uuid ORDER BY match_players.score DESC) AS game_rank,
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
            pts.games_played
           FROM (player_tournament_stats pts
             JOIN mahjong.tournaments t ON ((pts.tournament_bind_id = t.id)))
          WHERE ((pts.account_id <> 1) AND (pts.games_played >= t."dnfThreshold")
            AND NOT EXISTS (SELECT 1 FROM mahjong.result_exclusions x
                             WHERE x.tournament_id = pts.tournament_bind_id AND x.account_id = pts.account_id))
        ), tournament_ranks AS (
         SELECT filtered_players.account_id,
            filtered_players.tournament_bind_id,
            filtered_players.total_pts,
            filtered_players.games_played,
            rank() OVER (PARTITION BY filtered_players.tournament_bind_id ORDER BY filtered_players.total_pts DESC) AS final_rank
           FROM filtered_players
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

-- Fail the migration if the table or the view is not what this file says.
DO $$
BEGIN
  IF to_regclass('mahjong.result_exclusions') IS NULL THEN
    RAISE EXCEPTION 'mahjong.result_exclusions is missing';
  END IF;
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'mahjong.result_exclusions'::regclass) THEN
    RAISE EXCEPTION 'row-level security is off on mahjong.result_exclusions';
  END IF;
  IF NOT has_table_privilege('anon', 'mahjong.result_exclusions', 'SELECT')
     OR NOT has_table_privilege('authenticated', 'mahjong.result_exclusions', 'SELECT') THEN
    RAISE EXCEPTION 'API roles cannot read mahjong.result_exclusions';
  END IF;
  IF has_table_privilege('anon', 'mahjong.result_exclusions', 'INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER, MAINTAIN')
     OR has_table_privilege('authenticated', 'mahjong.result_exclusions', 'INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER, MAINTAIN') THEN
    RAISE EXCEPTION 'API roles can write mahjong.result_exclusions';
  END IF;
  IF NOT (SELECT coalesce('security_invoker=true' = ANY (reloptions), false)
            FROM pg_class WHERE oid = 'mahjong.monthly_player_ranks'::regclass) THEN
    RAISE EXCEPTION 'monthly_player_ranks lost security_invoker';
  END IF;
  IF (SELECT string_agg(attname, ',' ORDER BY attnum) FROM pg_attribute
       WHERE attrelid = 'mahjong.monthly_player_ranks'::regclass AND attnum > 0 AND NOT attisdropped)
     <> 'account_id,tournament_bind_id,year,month,points,raw_score,played_rounds,month_rank' THEN
    RAISE EXCEPTION 'monthly_player_ranks columns changed';
  END IF;
END $$;
