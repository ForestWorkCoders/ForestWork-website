-- public.uhc_tournaments() also returns each tournament's player_names (display names and the names played under), so
-- the list page can search by player (#289). CREATE OR REPLACE keeps the grants: service role only.
--
-- DEPLOY ORDER: this migration before the code. Old code ignores the new key; new code without it finds titles only.
-- ROLLBACK (after rolling the code back): run the SQL below, the function as 20261229120000_uhc_schema.sql made it.
-- The migration history keeps this version, so to re-apply run this file again by hand.
--   CREATE OR REPLACE FUNCTION public.uhc_tournaments()
--   RETURNS jsonb
--   LANGUAGE sql
--   STABLE
--   SECURITY DEFINER
--   SET search_path = ''
--   AS $$
--     SELECT jsonb_build_object(
--       'series', (SELECT coalesce(jsonb_agg(to_jsonb(s) ORDER BY s.sort_order, s.id), '[]') FROM uhc.series s),
--       'tournaments', (
--         SELECT coalesce(jsonb_agg(
--           to_jsonb(t) - '{rules,videos,content_md,poll}'::text[] ORDER BY s.sort_order, s.id, t.season, t.played_on, t.id
--         ), '[]')
--         FROM uhc.tournaments t JOIN uhc.series s ON s.id = t.series_id
--       )
--     );
--   $$;
--   COMMENT ON FUNCTION public.uhc_tournaments() IS 'Every UHC series and tournament, without rosters and long texts.';

CREATE OR REPLACE FUNCTION public.uhc_tournaments()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT jsonb_build_object(
    'series', (SELECT coalesce(jsonb_agg(to_jsonb(s) ORDER BY s.sort_order, s.id), '[]') FROM uhc.series s),
    'tournaments', (
      SELECT coalesce(jsonb_agg(
        to_jsonb(t) - '{rules,videos,content_md,poll}'::text[] || jsonb_build_object('player_names', (
          -- Both names of every seat; DISTINCT drops repeats
          SELECT coalesce(jsonb_agg(DISTINCT n.name), '[]')
          FROM uhc.teams m
          JOIN uhc.team_players tp ON tp.team_id = m.id
          JOIN uhc.players p ON p.id = tp.player_id
          CROSS JOIN LATERAL (VALUES (p.display_name), (tp.played_as)) n (name)
          WHERE m.tournament_id = t.id AND n.name IS NOT NULL
        )) ORDER BY s.sort_order, s.id, t.season, t.played_on, t.id
      ), '[]')
      FROM uhc.tournaments t JOIN uhc.series s ON s.id = t.series_id
    )
  );
$$;
COMMENT ON FUNCTION public.uhc_tournaments() IS 'Every UHC series and tournament with its player names, without rosters and long texts.';
