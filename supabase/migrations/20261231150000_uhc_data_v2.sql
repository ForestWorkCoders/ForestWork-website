-- #289 (WL18): uuids for UHC tournaments and players, match events, banner and MvP picture, video kinds.
--
-- THIS MIGRATION DELETES DATA. IT DROPS AND RECREATES uhc.tournaments, uhc.players, uhc.teams, uhc.team_players AND
-- uhc.awards, SO EVERY TOURNAMENT, PLAYER, TEAM, SEAT AND AWARD IS LOST UNTIL THE PRIVATE IMPORT LOADS IT AGAIN.
-- ONLY uhc.series AND THE BUCKET `minecraft-uhc` ARE KEPT. Converting the rows here would put real names in a public file.
--
-- DEPLOY ORDER: this migration, then the private data import, then the code right after it. Until the code is out, the old
-- code still calls public.uhc_tournament with named JSON arguments, so a UUID address returns data. It then shows broken
-- logos and, with awards, one merged player row. An old readable-id address answers 500.
-- ROLLBACK (after rolling the code back), then load the previous private import again:
--   DROP FUNCTION public.uhc_tournament(uuid);
--   DROP FUNCTION public.uhc_tournaments();
--   DROP SCHEMA uhc CASCADE;
--   Then run by hand, in this order: 20261229120000_uhc_schema.sql, 20261230100000_uhc_list_player_names.sql and
--   20261231120000_uhc_logo_credit.sql. The migration history keeps them, so to re-apply run this file by hand too.

BEGIN;

-- 1. Tables --------------------------------------------------------------------------------------------
DROP FUNCTION public.uhc_tournament(text);
DROP TABLE uhc.awards, uhc.team_players, uhc.teams, uhc.players, uhc.tournaments;

CREATE TABLE uhc.tournaments (
  id uuid PRIMARY KEY,
  code text NOT NULL UNIQUE CHECK (code ~ '^[a-z0-9-]{1,64}$'),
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
  poll jsonb CHECK (poll IS NULL OR jsonb_typeof(poll) = 'object'),
  logo_credit text,
  banner text,
  mvp_image text,
  banner_360 boolean NOT NULL DEFAULT false CHECK (banner IS NOT NULL OR NOT banner_360)
);
COMMENT ON COLUMN uhc.tournaments.code IS 'Readable id, e.g. for the logo file logo/<code>.webp';
COMMENT ON COLUMN uhc.tournaments.played_on_month_only IS 'true: only year and month are known, the day in played_on is a placeholder (01)';
COMMENT ON COLUMN uhc.tournaments.player_count IS 'As the report states it: may be inexact, e.g. 12(+?)';
COMMENT ON COLUMN uhc.tournaments.rules IS '[{"name", "note"}]';
COMMENT ON COLUMN uhc.tournaments.videos IS '[{"url", "title", "kind", "embed"}], kind: intro, stream, archive or montage; embed: true when YouTube allows embedding';
COMMENT ON COLUMN uhc.tournaments.images IS '[{"path", "alt"}], path = file in the public bucket minecraft-uhc; the first is the cover';
COMMENT ON COLUMN uhc.tournaments.poll IS '{"posted_on", "question", "intro", "max_choices", "options": [{"label", "text", "votes", "won"}]}; won absent = false';
COMMENT ON COLUMN uhc.tournaments.logo_credit IS 'Artist of the tournament logo as shown on the page; NULL = no credit.';
COMMENT ON COLUMN uhc.tournaments.banner IS 'Path in the public bucket minecraft-uhc; NULL = none';
COMMENT ON COLUMN uhc.tournaments.mvp_image IS 'Path in the public bucket minecraft-uhc; NULL = none';
COMMENT ON COLUMN uhc.tournaments.banner_360 IS 'true: banner is an equirectangular 360 photo (2:1)';

CREATE TABLE uhc.players (
  player_uuid uuid PRIMARY KEY,
  display_name text NOT NULL,
  minecraft_name text,
  discord_id bigint UNIQUE
);
COMMENT ON COLUMN uhc.players.player_uuid IS 'Minecraft UUID. 00000000-0001-0001-0001- + 12 decimal digits = fake: no confirmed Minecraft account, default head, no name lookup';
COMMENT ON COLUMN uhc.players.discord_id IS 'No foreign key on purpose: the reads LEFT JOIN public.discord_users, so the link appears when the member is created';

CREATE TABLE uhc.teams (
  id text PRIMARY KEY,
  tournament_id uuid NOT NULL REFERENCES uhc.tournaments (id) ON DELETE CASCADE,
  round integer NOT NULL DEFAULT 1 CHECK (round >= 1),
  name text,
  colour text,
  placement integer CHECK (placement >= 1),
  disqualified boolean NOT NULL DEFAULT false
);
CREATE INDEX teams_tournament_id_idx ON uhc.teams (tournament_id);

CREATE TABLE uhc.team_players (
  team_id text NOT NULL REFERENCES uhc.teams (id) ON DELETE CASCADE,
  player_uuid uuid NOT NULL REFERENCES uhc.players (player_uuid) ON UPDATE CASCADE,
  played_as text,
  survival_points integer,
  kills integer,
  role text CHECK (role IN ('captain', 'spy')),
  PRIMARY KEY (team_id, player_uuid)
);
CREATE INDEX team_players_player_uuid_idx ON uhc.team_players (player_uuid);

CREATE TABLE uhc.awards (
  tournament_id uuid NOT NULL REFERENCES uhc.tournaments (id) ON DELETE CASCADE,
  award text NOT NULL,
  player_uuid uuid NOT NULL REFERENCES uhc.players (player_uuid) ON UPDATE CASCADE,
  amount integer,
  detail text,
  PRIMARY KEY (tournament_id, award, player_uuid)
);
CREATE INDEX awards_player_uuid_idx ON uhc.awards (player_uuid);

CREATE TABLE uhc.events (
  tournament_id uuid NOT NULL REFERENCES uhc.tournaments (id) ON DELETE CASCADE,
  round integer NOT NULL DEFAULT 1 CHECK (round >= 1),
  position integer NOT NULL CHECK (position >= 0),
  type text NOT NULL CHECK (type IN ('death', 'border_start', 'mobs_cleared', 'glowing')),
  clock_s integer CHECK (clock_s >= 0),
  victim uuid REFERENCES uhc.players (player_uuid) ON UPDATE CASCADE,
  killer uuid REFERENCES uhc.players (player_uuid) ON UPDATE CASCADE,
  cause text,
  video_url text,
  video_s integer CHECK (video_s >= 0),
  PRIMARY KEY (tournament_id, round, position),
  CONSTRAINT events_victim_check CHECK ((victim IS NOT NULL) = (type = 'death')),
  CONSTRAINT events_killer_cause_check CHECK (victim IS NOT NULL OR (killer IS NULL AND cause IS NULL)),
  CONSTRAINT events_video_check CHECK (video_s IS NULL OR video_url IS NOT NULL)
);
CREATE INDEX events_victim_idx ON uhc.events (victim);
CREATE INDEX events_killer_idx ON uhc.events (killer);
COMMENT ON COLUMN uhc.events.clock_s IS 'Match clock in seconds; NULL = unknown';
COMMENT ON COLUMN uhc.events.video_s IS 'Seconds into video_url';

-- 2. Reads ----------------------------------------------------------------------------------------------
-- The name rule, once: server nickname, else global name, else the stored name. Person rows and the list search use it.
CREATE FUNCTION uhc.shown_name(p_nick text, p_global text, p_fallback text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT coalesce(nullif(p_nick, ''), nullif(p_global, ''), p_fallback);
$$;

-- One person as the page may see them; NULL for no player. profile_id only for a member: a Discord ID without one
-- never leaves the database.
CREATE FUNCTION uhc.person_json(p_uuid uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  SELECT jsonb_build_object(
    'player_uuid', p.player_uuid,
    'name', uhc.shown_name(d.server_nick, d.global_name, p.display_name),
    'minecraft_name', p.minecraft_name,
    'profile_id', d.discord_id::text
  )
  FROM uhc.players p LEFT JOIN public.discord_users d ON d.discord_id = p.discord_id
  WHERE p.player_uuid = p_uuid;
$$;

CREATE FUNCTION uhc.teams_json(p_id uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  SELECT coalesce(jsonb_agg(to_jsonb(m) || jsonb_build_object('players', (
    SELECT coalesce(jsonb_agg(x.person || jsonb_build_object(
      'played_as', tp.played_as, 'survival_points', tp.survival_points, 'kills', tp.kills, 'role', tp.role
    ) ORDER BY x.person->>'name', tp.player_uuid), '[]')
    FROM uhc.team_players tp CROSS JOIN LATERAL (SELECT uhc.person_json(tp.player_uuid) AS person) x
    WHERE tp.team_id = m.id
  )) ORDER BY m.round, m.placement NULLS LAST, m.id), '[]')
  FROM uhc.teams m WHERE m.tournament_id = p_id;
$$;

CREATE FUNCTION uhc.awards_json(p_id uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  SELECT coalesce(jsonb_agg(x.person || jsonb_build_object('award', a.award, 'amount', a.amount, 'detail', a.detail)
    ORDER BY a.award, x.person->>'name', a.player_uuid), '[]')
  FROM uhc.awards a CROSS JOIN LATERAL (SELECT uhc.person_json(a.player_uuid) AS person) x
  WHERE a.tournament_id = p_id;
$$;

CREATE FUNCTION uhc.events_json(p_id uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  SELECT coalesce(jsonb_agg(
    to_jsonb(e) - 'tournament_id'
      || jsonb_build_object('victim', uhc.person_json(e.victim), 'killer', uhc.person_json(e.killer))
    ORDER BY e.round, e.position
  ), '[]')
  FROM uhc.events e WHERE e.tournament_id = p_id;
$$;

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
        to_jsonb(t) - '{rules,videos,content_md,poll,banner,banner_360,mvp_image}'::text[] || jsonb_build_object('player_names', (
          -- Stored, played-as and shown name of every seat; DISTINCT drops repeats
          SELECT coalesce(jsonb_agg(DISTINCT n.name), '[]')
          FROM uhc.teams m
          JOIN uhc.team_players tp ON tp.team_id = m.id
          JOIN uhc.players p ON p.player_uuid = tp.player_uuid
          LEFT JOIN public.discord_users d ON d.discord_id = p.discord_id
          CROSS JOIN LATERAL (VALUES (p.display_name), (tp.played_as),
            (uhc.shown_name(d.server_nick, d.global_name, p.display_name))) n (name)
          WHERE m.tournament_id = t.id AND n.name IS NOT NULL
        )) ORDER BY s.sort_order, s.id, t.season, t.played_on, t.code
      ), '[]')
      FROM uhc.tournaments t JOIN uhc.series s ON s.id = t.series_id
    )
  );
$$;

-- NULL for an unknown id
CREATE FUNCTION public.uhc_tournament(p_id uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT to_jsonb(t) || jsonb_build_object(
    'series', to_jsonb(s),
    'teams', uhc.teams_json(t.id),
    'awards', uhc.awards_json(t.id),
    'events', uhc.events_json(t.id)
  )
  FROM uhc.tournaments t JOIN uhc.series s ON s.id = t.series_id
  WHERE t.id = p_id;
$$;
COMMENT ON FUNCTION public.uhc_tournament(uuid) IS 'One UHC tournament with teams, players, awards and events; NULL when unknown.';

-- 3. Server-only: RLS on, no policy, nothing for anon/authenticated --------------------------------------
ALTER TABLE uhc.tournaments ENABLE ROW LEVEL SECURITY;
ALTER TABLE uhc.players ENABLE ROW LEVEL SECURITY;
ALTER TABLE uhc.teams ENABLE ROW LEVEL SECURITY;
ALTER TABLE uhc.team_players ENABLE ROW LEVEL SECURITY;
ALTER TABLE uhc.awards ENABLE ROW LEVEL SECURITY;
ALTER TABLE uhc.events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA uhc FROM PUBLIC, anon, authenticated;
GRANT ALL ON ALL TABLES IN SCHEMA uhc TO service_role;
REVOKE ALL ON FUNCTION public.uhc_tournament(uuid), uhc.person_json(uuid), uhc.teams_json(uuid), uhc.awards_json(uuid),
  uhc.events_json(uuid), uhc.shown_name(text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.uhc_tournament(uuid), uhc.person_json(uuid), uhc.teams_json(uuid), uhc.awards_json(uuid),
  uhc.events_json(uuid), uhc.shown_name(text, text, text) TO service_role;

-- 4. Checks: any failure rolls the whole migration back ---------------------------------------------------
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
       unnest(ARRAY['public.uhc_tournaments()', 'public.uhc_tournament(uuid)', 'uhc.person_json(uuid)',
         'uhc.teams_json(uuid)', 'uhc.awards_json(uuid)', 'uhc.events_json(uuid)',
         'uhc.shown_name(text,text,text)']) AS f
  WHERE has_function_privilege(r, f, 'EXECUTE') <> (r = 'service_role');
  IF leftover IS NOT NULL THEN
    RAISE EXCEPTION 'uhc function privileges wrong: %', leftover;
  END IF;
END $$;

COMMIT;
