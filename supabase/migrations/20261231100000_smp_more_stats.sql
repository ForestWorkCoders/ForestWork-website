-- #294 (WL20): 13 more SMP figures on the profile's Minecraft tab: six distances, villager trades, jumps,
-- fish caught and four boss kill counts.
--
-- The columns are nullable with no default: NULL means "no figure" and the site draws no tile for it. That covers
-- rows before the data load, and the Warden in seasons 1 and 2 (it was not in the game yet).
--
-- DEPLOY ORDER: this migration, then the data (smp-more-stats.sql), then the code. Old code ignores the new keys.
-- New code without the data shows the tab as before, without the new tiles.
-- ROLLBACK (after rolling the code back):
--   1. Run the "CREATE FUNCTION public.member_minecraft" statement of 20261228120000_smp_seasons_profile.sql
--      as CREATE OR REPLACE FUNCTION (grants are kept).
--   2. ALTER TABLE smp.player_stats
--        DROP COLUMN swim_km, DROP COLUMN boat_km, DROP COLUMN horse_km, DROP COLUMN pig_km, DROP COLUMN minecart_km, DROP COLUMN crouch_km,
--        DROP COLUMN villager_trades, DROP COLUMN jumps, DROP COLUMN fish_caught,
--        DROP COLUMN ender_dragon_kills, DROP COLUMN wither_kills, DROP COLUMN elder_guardian_kills, DROP COLUMN warden_kills;

BEGIN;

ALTER TABLE smp.player_stats
  ADD COLUMN swim_km numeric(10,2),
  ADD COLUMN boat_km numeric(10,2),
  ADD COLUMN horse_km numeric(10,2),
  ADD COLUMN pig_km numeric(10,2),
  ADD COLUMN minecart_km numeric(10,2),
  ADD COLUMN crouch_km numeric(10,2),
  ADD COLUMN villager_trades integer,
  ADD COLUMN jumps integer,
  ADD COLUMN fish_caught integer,
  ADD COLUMN ender_dragon_kills integer,
  ADD COLUMN wither_kills integer,
  ADD COLUMN elder_guardian_kills integer,
  ADD COLUMN warden_kills integer;

-- Accounts by total play time, each with the seasons it played
CREATE OR REPLACE FUNCTION public.member_minecraft(p_discord_id bigint)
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
        'swim_km', r.swim_km, 'boat_km', r.boat_km, 'horse_km', r.horse_km, 'pig_km', r.pig_km, 'minecart_km', r.minecart_km, 'crouch_km', r.crouch_km,
        'villager_trades', r.villager_trades, 'jumps', r.jumps, 'fish_caught', r.fish_caught,
        'ender_dragon_kills', r.ender_dragon_kills, 'wither_kills', r.wither_kills, 'elder_guardian_kills', r.elder_guardian_kills, 'warden_kills', r.warden_kills,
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
REVOKE ALL ON FUNCTION public.member_minecraft(bigint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.member_minecraft(bigint) TO service_role;

COMMIT;
