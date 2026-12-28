-- #294 (WL20 part 1): SMP seasons and the profile's Minecraft tab.
--
-- Additive only. smp.advancements and smp.player_advancements stay untouched (a later contract migration drops them),
-- and so does smp.player_stats.username. `smp` stays out of the exposed schemas: the site reads through
-- public.member_has_minecraft() and public.member_minecraft() (service role only).
--
-- DEPLOY ORDER: this migration first, then the data import, then the code that calls the two functions. Code before
-- the import shows already linked Season 1 players 0 km for all distances and 0 / 0 advancements.
-- PRE-CHECK: SELECT id, name, is_active FROM smp.seasons;  -- expects only season 1; its name and is_active are kept.
-- ROLLBACK (after rolling the code back):
--   DROP FUNCTION public.member_minecraft(bigint);
--   DROP FUNCTION public.member_has_minecraft(bigint);
--   DROP TABLE smp.season_unlocks, smp.season_advancements, smp.players;
--   ALTER TABLE smp.player_stats DROP COLUMN sprint_km, DROP COLUMN walk_km, DROP COLUMN elytra_km;
--   ALTER TABLE smp.seasons DROP COLUMN mc_version, DROP COLUMN pack_version, DROP COLUMN started_on, DROP COLUMN ended_on;
--   Seasons 2 and 3: delete only if no smp.player_stats row uses them (the delete cascades).

BEGIN;

-- 1. Seasons ------------------------------------------------------------------------------------------
ALTER TABLE smp.seasons
  ADD COLUMN mc_version text,
  ADD COLUMN pack_version text,
  ADD COLUMN started_on date,
  ADD COLUMN ended_on date;

INSERT INTO smp.seasons (id, name, is_active, mc_version, pack_version, started_on, ended_on)
VALUES
  (1, '第一季', false, '1.17.1', '1.12.4', '2021-09-10', '2021-11-27'),
  (2, '第二季', false, '1.18.2', '1.13.5 + Terralith', '2022-04-06', '2022-05-06'),
  (3, '第三季', false, '1.20.2', '1.16.3', '2023-10-05', '2023-11-27')
ON CONFLICT (id) DO UPDATE SET
  mc_version = EXCLUDED.mc_version,
  pack_version = EXCLUDED.pack_version,
  started_on = EXCLUDED.started_on,
  ended_on = EXCLUDED.ended_on;

-- 2. Players and stats ----------------------------------------------------------------------------------
CREATE TABLE smp.players (
  player_uuid uuid PRIMARY KEY,
  username text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE smp.players IS 'One row per Minecraft account: its current name.';

INSERT INTO smp.players (player_uuid, username)
SELECT DISTINCT ON (player_uuid) player_uuid, username
FROM smp.player_stats
ORDER BY player_uuid, season DESC;

ALTER TABLE smp.player_stats
  ADD COLUMN sprint_km numeric(10,2) NOT NULL DEFAULT 0,
  ADD COLUMN walk_km numeric(10,2) NOT NULL DEFAULT 0,
  ADD COLUMN elytra_km numeric(10,2) NOT NULL DEFAULT 0;

-- 3. Advancements, stored per season (each season played its own pack) ------------------------------------
CREATE TABLE smp.season_advancements (
  season integer NOT NULL REFERENCES smp.seasons (id) ON DELETE CASCADE,
  advancement_id text NOT NULL,
  newest_id text,
  tab text NOT NULL,
  parent_id text,
  frame text NOT NULL,
  icon text NOT NULL,
  is_hidden boolean NOT NULL DEFAULT false,
  title_en text NOT NULL DEFAULT '',
  title_zh_tw text NOT NULL DEFAULT '',
  title_zh_cn text NOT NULL DEFAULT '',
  description_en text NOT NULL DEFAULT '',
  description_zh_tw text NOT NULL DEFAULT '',
  description_zh_cn text NOT NULL DEFAULT '',
  PRIMARY KEY (season, advancement_id)
);
COMMENT ON COLUMN smp.season_advancements.newest_id IS 'Id of the same advancement in the newest pack, null when there is none';

CREATE TABLE smp.season_unlocks (
  season integer NOT NULL,
  player_uuid uuid NOT NULL REFERENCES smp.players (player_uuid) ON DELETE CASCADE,
  advancement_id text NOT NULL,
  unlocked_at timestamptz NOT NULL,
  PRIMARY KEY (season, player_uuid, advancement_id),
  FOREIGN KEY (season, advancement_id) REFERENCES smp.season_advancements (season, advancement_id) ON DELETE CASCADE
);
CREATE INDEX season_unlocks_player_uuid_idx ON smp.season_unlocks (player_uuid);

-- 4. Reads. Neither function returns a Discord id --------------------------------------------------------
CREATE FUNCTION public.member_has_minecraft(p_discord_id bigint)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM smp.player_bindings b
    JOIN smp.player_stats s ON s.player_uuid = b.player_uuid
    WHERE b.discord_id = p_discord_id
  );
$$;
COMMENT ON FUNCTION public.member_has_minecraft(bigint) IS 'True when a bound Minecraft account of this member has season stats.';

-- Accounts by total play time, each with the seasons it played
CREATE FUNCTION public.member_minecraft(p_discord_id bigint)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  WITH played AS (
    SELECT s.*, z.mc_version, z.pack_version, z.started_on, z.ended_on,
      (SELECT count(*) FROM smp.season_unlocks u WHERE u.season = s.season AND u.player_uuid = s.player_uuid) AS earned,
      (SELECT count(*) FROM smp.season_advancements a WHERE a.season = s.season) AS total
    FROM smp.player_bindings b
    JOIN smp.player_stats s ON s.player_uuid = b.player_uuid
    JOIN smp.seasons z ON z.id = s.season
    WHERE b.discord_id = p_discord_id
  ), accounts AS (
    SELECT r.player_uuid,
      coalesce(max(p.username), (array_agg(r.username ORDER BY r.season DESC))[1]) AS name,
      sum(r.play_time_hours) AS hours,
      jsonb_agg(jsonb_build_object(
        'season', r.season, 'mc_version', r.mc_version, 'pack_version', r.pack_version,
        'started_on', r.started_on, 'ended_on', r.ended_on,
        'play_time_hours', r.play_time_hours, 'mob_kills', r.mob_kills, 'player_kills', r.player_kills, 'deaths', r.deaths,
        'sprint_km', r.sprint_km, 'walk_km', r.walk_km, 'elytra_km', r.elytra_km,
        'mined_diamond', r.mined_diamond, 'mined_iron', r.mined_iron, 'mined_gold', r.mined_gold,
        'mined_coal', r.mined_coal, 'mined_ancient_debris', r.mined_ancient_debris,
        'advancements_earned', r.earned, 'advancements_total', r.total
      ) ORDER BY r.season) AS smp
    FROM played r
    LEFT JOIN smp.players p ON p.player_uuid = r.player_uuid
    GROUP BY r.player_uuid
  )
  SELECT coalesce(jsonb_agg(jsonb_build_object('uuid', player_uuid, 'name', name, 'smp', smp) ORDER BY hours DESC, player_uuid), '[]'::jsonb)
  FROM accounts;
$$;
COMMENT ON FUNCTION public.member_minecraft(bigint) IS 'A member''s Minecraft accounts with stats per season, most play time first.';

-- 5. Server-only: RLS on, no policy, nothing for anon/authenticated (smp default privileges give them SELECT) -----
ALTER TABLE smp.players ENABLE ROW LEVEL SECURITY;
ALTER TABLE smp.season_advancements ENABLE ROW LEVEL SECURITY;
ALTER TABLE smp.season_unlocks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE smp.players, smp.season_advancements, smp.season_unlocks FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE smp.players, smp.season_advancements, smp.season_unlocks TO service_role;
REVOKE ALL ON FUNCTION public.member_has_minecraft(bigint), public.member_minecraft(bigint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.member_has_minecraft(bigint), public.member_minecraft(bigint) TO service_role;

-- 6. Checks: any failure rolls the whole migration back ---------------------------------------------------
DO $$
DECLARE leftover text;
BEGIN
  IF (SELECT count(*) FROM smp.seasons WHERE id IN (1, 2, 3) AND started_on IS NOT NULL) <> 3 THEN
    RAISE EXCEPTION 'smp seasons 1 to 3 are not set';
  END IF;
  SELECT string_agg(format('%s %s', r, t), ', ') INTO leftover
  FROM unnest(ARRAY['anon', 'authenticated']) AS r,
       unnest(ARRAY['smp.players', 'smp.season_advancements', 'smp.season_unlocks']) AS t
  WHERE has_table_privilege(r, t, 'SELECT, INSERT, UPDATE, DELETE');
  IF leftover IS NOT NULL THEN
    RAISE EXCEPTION 'smp tables open to API roles: %', leftover;
  END IF;
  SELECT string_agg(format('%s %s', r, f), ', ') INTO leftover
  FROM unnest(ARRAY['anon', 'authenticated', 'service_role']) AS r,
       unnest(ARRAY['public.member_has_minecraft(bigint)', 'public.member_minecraft(bigint)']) AS f
  WHERE has_function_privilege(r, f, 'EXECUTE') <> (r = 'service_role');
  IF leftover IS NOT NULL THEN
    RAISE EXCEPTION 'minecraft function privileges wrong: %', leftover;
  END IF;
END $$;

COMMIT;
