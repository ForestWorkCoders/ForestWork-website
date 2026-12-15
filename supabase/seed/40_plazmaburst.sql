-- Plazma Burst 2: one tournament (id fixed, a spec hard-codes it) with four teams, eight players,
-- two group-stage matches (one completed with a game and per-player stats, one upcoming) and a
-- three-round bracket whose phase_tag is the round title the page shows.
-- Dates are in the past, so the tournament lands in the PAST tab.
insert into plazmaburst.tournaments (id, title, tier, region, created_at, updates_at, icon, organizer, format, phase_configs, content_url)
values ('11111111-1111-4111-8111-111111111111', '模擬 PB2 聯賽', '1', 'TW', '2026-09-01 00:00+00', '2026-11-30 00:00+00',
        '/android-chrome-192x192.png', 'Seed Organizer', 'regular', null, '/brand/BRAND_GUIDELINES.md');

insert into plazmaburst.teams (id, tournament_id, name, logo, notes, colour, short_sign)
values
  ('22222222-0000-4000-8000-000000000001', '11111111-1111-4111-8111-111111111111', 'Red Pines',   null, null, '#d94b4b', 'RP'),
  ('22222222-0000-4000-8000-000000000002', '11111111-1111-4111-8111-111111111111', 'Blue Ferns',  null, null, '#4b7bd9', 'BF'),
  ('22222222-0000-4000-8000-000000000003', '11111111-1111-4111-8111-111111111111', 'Green Moss',  null, null, '#4bd97b', 'GM'),
  ('22222222-0000-4000-8000-000000000004', '11111111-1111-4111-8111-111111111111', 'Gold Oaks',   null, null, '#d9b84b', 'GO');

insert into plazmaburst.players (id, nickname, discord_id, profile_url, profile_img)
select ('33333333-0000-4000-8000-00000000000' || n)::uuid, 'seed_player_' || n, null, null, null
from generate_series(1, 8) as n;

-- Two players per team: player n belongs to team (n+1)/2.
insert into plazmaburst.team_members (team_id, player_id, role)
select ('22222222-0000-4000-8000-00000000000' || ((n + 1) / 2))::text::uuid,
       ('33333333-0000-4000-8000-00000000000' || n)::uuid,
       case when n % 2 = 1 then 'manager'::plazmaburst.role else 'player'::plazmaburst.role end
from generate_series(1, 8) as n;

insert into plazmaburst.maps (id, pb2_map_id, name, thumbnail_url, category)
values ('44444444-0000-4000-8000-000000000001', 'seed-map-1', 'Seed Arena', '/android-chrome-192x192.png', 'arena');

-- Bracket first (the group matches do not point at it): finals, semi-finals, quarter-finals.
insert into plazmaburst.matches (id, tournament_id, phase_tag, red_team_id, blue_team_id, red_team_score, blue_team_score, scheduled_at, completed_at, status, format, next_match_id, next_loser_match_id, bracket_position)
values
  ('55555555-0000-4000-8000-000000000013', '11111111-1111-4111-8111-111111111111', 'FINALS',         '22222222-0000-4000-8000-000000000001', '22222222-0000-4000-8000-000000000002', null, null, '2026-11-28 12:00+00', null, 'Upcoming', 'BO5', null, null, 'UB_R3_M1'),
  ('55555555-0000-4000-8000-000000000012', '11111111-1111-4111-8111-111111111111', 'SEMI-FINALS',    '22222222-0000-4000-8000-000000000001', '22222222-0000-4000-8000-000000000003', null, null, '2026-11-21 12:00+00', null, 'Upcoming', 'BO3', '55555555-0000-4000-8000-000000000013', null, 'UB_R2_M1'),
  ('55555555-0000-4000-8000-000000000011', '11111111-1111-4111-8111-111111111111', 'QUARTER-FINALS', '22222222-0000-4000-8000-000000000001', '22222222-0000-4000-8000-000000000004', 2, 1, '2026-11-14 12:00+00', '2026-11-14 13:00+00', 'Completed', 'BO3', '55555555-0000-4000-8000-000000000012', null, 'UB_R1_M1');

-- Group stage (no bracket_position): week 1.
insert into plazmaburst.matches (id, tournament_id, phase_tag, red_team_id, blue_team_id, red_team_score, blue_team_score, scheduled_at, completed_at, status, format, next_match_id, next_loser_match_id, bracket_position)
values
  ('55555555-0000-4000-8000-000000000001', '11111111-1111-4111-8111-111111111111', 'Week 1', '22222222-0000-4000-8000-000000000001', '22222222-0000-4000-8000-000000000002', 1, 0, '2026-09-05 12:00+00', '2026-09-05 13:00+00', 'Completed', 'BO1', null, null, null),
  ('55555555-0000-4000-8000-000000000002', '11111111-1111-4111-8111-111111111111', 'Week 1', '22222222-0000-4000-8000-000000000003', '22222222-0000-4000-8000-000000000004', null, null, '2026-09-06 12:00+00', null, 'Upcoming', 'BO1', null, null, null);

insert into plazmaburst.match_games (id, match_id, game_number, map_id, red_team_score, blue_team_score, round_history, status)
values ('66666666-0000-4000-8000-000000000001', '55555555-0000-4000-8000-000000000001', 1, '44444444-0000-4000-8000-000000000001', 5, 3, '{1,0,1,1,0,1,0,1}', 'Completed');

-- Players 1-4 (red teams' side: team 1 = players 1,2) ... stats for all eight so the table has rows.
-- Red = Red Pines (players 1,2), blue = Blue Ferns (players 3,4); players 5-8 get a line too
-- so the stats tab has enough rows for its podium.
insert into plazmaburst.match_game_stats (match_game_id, player_id, team_id, kills, deaths, headshots, double_kills, triple_kills, quad_kills, penta_kills, aces)
select '66666666-0000-4000-8000-000000000001',
       ('33333333-0000-4000-8000-00000000000' || n)::uuid,
       ('22222222-0000-4000-8000-00000000000' || ((n + 1) / 2))::text::uuid,
       20 - n, 8 + n, n, n % 3, n % 2, 0, 0, 0
from generate_series(1, 8) as n;
