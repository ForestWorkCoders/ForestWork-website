-- #289 (WL18): the UHC tournament archive. Schema `uhc`, its two read functions and the image bucket.
--
-- One idea: a tournament has teams, a team has players, a placement belongs to the team. A solo game is teams of one.
-- The winner is placement 1 (not stored as an award). Additive only. `uhc` stays out of the exposed schemas: the site
-- reads through public.uhc_tournaments() and public.uhc_tournament() (service role only). The tournament data is
-- imported separately; only the three series rows live here.
--
-- DEPLOY ORDER: this migration first, then the image upload to the public bucket `minecraft-uhc` and the data import,
-- then the code that calls the two functions. Code before the migration answers 500 on /api/uhc.
-- ROLLBACK (after rolling the code back):
--   DROP FUNCTION public.uhc_tournament(text);
--   DROP FUNCTION public.uhc_tournaments();
--   DROP SCHEMA uhc CASCADE;   -- drops the imported data too
--   Then, in the dashboard or through the storage API, empty the bucket `minecraft-uhc` and delete it (SQL DELETE on
--   storage.buckets is blocked by storage.protect_delete).
--
-- Local stack: the bucket insert is skipped when the storage tables are absent; the local bucket comes from
-- [storage.buckets.minecraft-uhc] in supabase/config.toml.

BEGIN;

-- 1. Tables --------------------------------------------------------------------------------------------
CREATE SCHEMA uhc;

CREATE TABLE uhc.series (
  id text PRIMARY KEY,
  name text NOT NULL,
  description text,
  sort_order integer NOT NULL DEFAULT 0
);

INSERT INTO uhc.series (id, name, sort_order)
VALUES ('linjian', '林間UHC', 1), ('xingta', '星塔盃', 2), ('muhc', 'MUHC', 3);

CREATE TABLE uhc.tournaments (
  id text PRIMARY KEY CHECK (id ~ '^[a-z0-9-]{1,64}$'),
  series_id text NOT NULL REFERENCES uhc.series (id),
  season integer,
  title text NOT NULL,
  theme text,
  played_on date,
  played_on_month_only boolean NOT NULL DEFAULT false CHECK (played_on IS NOT NULL OR NOT played_on_month_only),
  mc_version text,
  terrain text,
  map_size text,
  player_count text,
  team_format text,
  rules jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(rules) = 'array'),
  videos jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(videos) = 'array'),
  images jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(images) = 'array'),
  content_md text,
  poll jsonb CHECK (poll IS NULL OR jsonb_typeof(poll) = 'object')
);
COMMENT ON COLUMN uhc.tournaments.played_on_month_only IS 'true: only year and month are known, the day in played_on is a placeholder (01)';
COMMENT ON COLUMN uhc.tournaments.player_count IS 'As the report states it: may be inexact, e.g. 12(+?)';
COMMENT ON COLUMN uhc.tournaments.rules IS '[{"name", "note"}]';
COMMENT ON COLUMN uhc.tournaments.videos IS '[{"url", "title"}]';
COMMENT ON COLUMN uhc.tournaments.images IS '[{"path", "alt"}], path = file in the public bucket minecraft-uhc; the first is the cover';
COMMENT ON COLUMN uhc.tournaments.poll IS '{"posted_on", "question", "intro", "max_choices", "options": [{"label", "text", "votes", "won"}]}; won absent = false';

CREATE TABLE uhc.players (
  id text PRIMARY KEY,
  display_name text NOT NULL,
  minecraft_name text,
  player_uuid uuid
);
COMMENT ON COLUMN uhc.players.player_uuid IS 'Filled later, for profiles. The read functions do not return it';

CREATE TABLE uhc.teams (
  id text PRIMARY KEY,
  tournament_id text NOT NULL REFERENCES uhc.tournaments (id) ON DELETE CASCADE,
  round integer NOT NULL DEFAULT 1 CHECK (round >= 1),
  name text,
  colour text,
  placement integer CHECK (placement >= 1),
  disqualified boolean NOT NULL DEFAULT false
);
CREATE INDEX teams_tournament_id_idx ON uhc.teams (tournament_id);

CREATE TABLE uhc.team_players (
  team_id text NOT NULL REFERENCES uhc.teams (id) ON DELETE CASCADE,
  player_id text NOT NULL REFERENCES uhc.players (id),
  played_as text,
  survival_points integer,
  kills integer,
  role text CHECK (role IN ('captain', 'spy')),
  PRIMARY KEY (team_id, player_id)
);

CREATE TABLE uhc.awards (
  tournament_id text NOT NULL REFERENCES uhc.tournaments (id) ON DELETE CASCADE,
  award text NOT NULL,
  player_id text NOT NULL REFERENCES uhc.players (id),
  amount integer,
  detail text,
  PRIMARY KEY (tournament_id, award, player_id)
);

-- 2. Reads ----------------------------------------------------------------------------------------------
CREATE FUNCTION public.uhc_tournaments()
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
        to_jsonb(t) - '{rules,videos,content_md,poll}'::text[] ORDER BY s.sort_order, s.id, t.season, t.played_on, t.id
      ), '[]')
      FROM uhc.tournaments t JOIN uhc.series s ON s.id = t.series_id
    )
  );
$$;
COMMENT ON FUNCTION public.uhc_tournaments() IS 'Every UHC series and tournament, without rosters and long texts.';

-- NULL for an unknown id
CREATE FUNCTION public.uhc_tournament(p_id text)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT to_jsonb(t) || jsonb_build_object(
    'series', to_jsonb(s),
    'teams', (
      SELECT coalesce(jsonb_agg(to_jsonb(m) || jsonb_build_object('players', (
        SELECT coalesce(jsonb_agg(jsonb_build_object(
          'id', p.id, 'name', p.display_name, 'minecraft_name', p.minecraft_name,
          'played_as', tp.played_as, 'survival_points', tp.survival_points, 'kills', tp.kills, 'role', tp.role
        ) ORDER BY p.display_name, p.id), '[]')
        FROM uhc.team_players tp JOIN uhc.players p ON p.id = tp.player_id
        WHERE tp.team_id = m.id
      )) ORDER BY m.round, m.placement NULLS LAST, m.id), '[]')
      FROM uhc.teams m WHERE m.tournament_id = t.id
    ),
    'awards', (
      SELECT coalesce(jsonb_agg(jsonb_build_object(
        'award', a.award, 'player_id', p.id, 'player_name', p.display_name, 'amount', a.amount, 'detail', a.detail
      ) ORDER BY a.award, p.display_name, p.id), '[]')
      FROM uhc.awards a JOIN uhc.players p ON p.id = a.player_id
      WHERE a.tournament_id = t.id
    )
  )
  FROM uhc.tournaments t JOIN uhc.series s ON s.id = t.series_id
  WHERE t.id = p_id;
$$;
COMMENT ON FUNCTION public.uhc_tournament(text) IS 'One UHC tournament with teams, players and awards; NULL when unknown.';

-- 3. Server-only: RLS on, no policy, nothing for anon/authenticated --------------------------------------
ALTER TABLE uhc.series ENABLE ROW LEVEL SECURITY;
ALTER TABLE uhc.tournaments ENABLE ROW LEVEL SECURITY;
ALTER TABLE uhc.players ENABLE ROW LEVEL SECURITY;
ALTER TABLE uhc.teams ENABLE ROW LEVEL SECURITY;
ALTER TABLE uhc.team_players ENABLE ROW LEVEL SECURITY;
ALTER TABLE uhc.awards ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON SCHEMA uhc FROM PUBLIC, anon, authenticated;
REVOKE ALL ON ALL TABLES IN SCHEMA uhc FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA uhc TO service_role;
GRANT ALL ON ALL TABLES IN SCHEMA uhc TO service_role;
REVOKE ALL ON FUNCTION public.uhc_tournaments(), public.uhc_tournament(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.uhc_tournaments(), public.uhc_tournament(text) TO service_role;

-- 4. Public bucket for the WebP images ------------------------------------------------------------------
DO $$
BEGIN
  IF to_regclass('storage.buckets') IS NOT NULL THEN
    INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    VALUES ('minecraft-uhc', 'minecraft-uhc', true, 2097152, ARRAY['image/webp'])
    ON CONFLICT (id) DO NOTHING;
  END IF;
END $$;

-- 5. Checks: any failure rolls the whole migration back ---------------------------------------------------
DO $$
DECLARE leftover text;
BEGIN
  SELECT string_agg(format('%s %s', r, c.relname), ', ') INTO leftover
  FROM unnest(ARRAY['anon', 'authenticated']) AS r, pg_class c
  WHERE c.relnamespace = 'uhc'::regnamespace AND c.relkind = 'r'
    AND (NOT c.relrowsecurity OR has_table_privilege(r, c.oid, 'SELECT, INSERT, UPDATE, DELETE')
      OR has_schema_privilege(r, 'uhc', 'USAGE, CREATE'));
  IF leftover IS NOT NULL THEN
    RAISE EXCEPTION 'uhc tables open to API roles: %', leftover;
  END IF;
  SELECT string_agg(format('%s %s', r, f), ', ') INTO leftover
  FROM unnest(ARRAY['anon', 'authenticated', 'service_role']) AS r,
       unnest(ARRAY['public.uhc_tournaments()', 'public.uhc_tournament(text)']) AS f
  WHERE has_function_privilege(r, f, 'EXECUTE') <> (r = 'service_role');
  IF leftover IS NOT NULL THEN
    RAISE EXCEPTION 'uhc function privileges wrong: %', leftover;
  END IF;
  IF to_regclass('storage.buckets') IS NOT NULL AND NOT EXISTS (SELECT 1 FROM storage.buckets WHERE id = 'minecraft-uhc' AND public) THEN
    RAISE EXCEPTION 'public bucket minecraft-uhc missing';
  END IF;
END $$;

COMMIT;
