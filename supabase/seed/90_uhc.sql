-- Invented UHC data for the local test stack. The three series come from the migration. Safe to run twice; it only adds
-- and updates its own rows (tournament codes test-*), so it can share a database with imported data.
-- Tournament ids 00000000-0000-4000-9000-*, players 00000000-0000-4000-8000-*. Elm and Fern have fake player uuids
-- (no Minecraft account), at the top of that range. Daisy is linked to a seed member (10_members.sql), so she shows as
-- MossKnight; Fern's Discord ID has no member.
-- test-muhc-1: teams, a captain and a spy, a missing date and placement, a disqualified team, rules, videos, images, awards,
-- a logo credit, a map seed (beyond 2^53), a 360 banner, an MvP picture, all four video kinds and every event type.
-- test-muhc-2: three rounds, a poll. test-linjian-1: a month-only date, solo (teams of one) with survival points and kills.
insert into uhc.tournaments (id, code, series_id, season, title, theme, played_on, played_on_month_only, mc_version, terrain, map_size, player_count, team_format, rules, videos, images, content_md)
values
  ('00000000-0000-4000-9000-000000000001', 'test-muhc-1', 'muhc', 1, 'Seed Cup 1', 'Meadow Test', null, false, '1.12.2', 'Invented plains', '1024', '6(+?)', 'Teams of 2',
    '[{"name": "Test Rule", "note": "An invented rule."}]',
    '[{"url": "https://example.com/seed-video", "title": "Seed stream", "kind": "stream", "embed": false},
      {"url": "https://example.com/seed-intro", "title": "Seed intro", "kind": "intro", "embed": true},
      {"url": "https://example.com/seed-archive", "title": "Seed archive", "kind": "archive", "embed": true},
      {"url": "https://example.com/seed-montage", "title": "Seed montage", "kind": "montage", "embed": false}]',
    '[{"path": "seed/cover.webp", "alt": "Invented cover"}]',
    'An invented story.'),
  ('00000000-0000-4000-9000-000000000002', 'test-muhc-2', 'muhc', 2, 'Seed Cup 2', null, '2001-02-03', false, null, null, null, null, 'Three rounds', '[]', '[]', '[]', null),
  ('00000000-0000-4000-9000-000000000011', 'test-linjian-1', 'linjian', 1, 'Seed Woods 1', null, '2002-03-01', true, '1.17.1', null, '2048', '3', 'FFA', '[]', '[]', '[]', null)
on conflict do nothing;

update uhc.tournaments set poll = '{"posted_on": "2001-01-27", "question": "Invented vote", "intro": null, "max_choices": 1,
  "options": [{"label": "Meadow rule", "text": "An invented mode.", "votes": 3, "won": true}, {"label": "Rain rule", "text": null, "votes": 1}]}'
where code = 'test-muhc-2';

-- One credit, long and partly unbroken, for the wrapping check. Every other tournament has none.
update uhc.tournaments set logo_credit = 'Invented Artist Mossfernwillowbrackenthistlecloverleaf'
where code = 'test-muhc-1';

update uhc.tournaments set banner = 'seed/banner.webp', banner_360 = true, mvp_image = 'seed/mvp.webp' where code = 'test-muhc-1';

update uhc.tournaments set map_seed = '-8123456789012345679' where code = 'test-muhc-1';

insert into uhc.players (player_uuid, display_name, minecraft_name, discord_id)
values
  ('00000000-0000-4000-8000-000000000001', 'Acorn', 'SeedAcorn', null),
  ('00000000-0000-4000-8000-000000000002', 'Birch', 'SeedBirch', null),
  ('00000000-0000-4000-8000-000000000003', 'Cedar', null, null),
  ('00000000-0000-4000-8000-000000000004', 'Daisy', 'SeedDaisy', 900000000000000002),
  ('00000000-0001-0001-0001-999999999901', 'Elm', null, null),
  ('00000000-0001-0001-0001-999999999902', 'Fern', null, 900000000000000099)
on conflict do nothing;

insert into uhc.teams (id, tournament_id, round, name, colour, placement, disqualified)
values
  ('test-muhc-1-red', '00000000-0000-4000-9000-000000000001', 1, null, 'red', 1, false),
  ('test-muhc-1-blue', '00000000-0000-4000-9000-000000000001', 1, null, 'blue', null, false),
  ('test-muhc-1-green', '00000000-0000-4000-9000-000000000001', 1, null, 'green', null, true),
  ('test-muhc-2-r1-red', '00000000-0000-4000-9000-000000000002', 1, null, 'red', 1, false),
  ('test-muhc-2-r2-blue', '00000000-0000-4000-9000-000000000002', 2, null, 'blue', 1, false),
  ('test-muhc-2-r3-red', '00000000-0000-4000-9000-000000000002', 3, null, 'red', 1, false),
  ('test-linjian-1-acorn', '00000000-0000-4000-9000-000000000011', 1, null, null, 1, false),
  ('test-linjian-1-birch', '00000000-0000-4000-9000-000000000011', 1, null, null, 2, false),
  ('test-linjian-1-cedar', '00000000-0000-4000-9000-000000000011', 1, null, null, 3, false)
on conflict do nothing;

insert into uhc.team_players (team_id, player_uuid, played_as, survival_points, kills, role)
values
  ('test-muhc-1-red', '00000000-0000-4000-8000-000000000001', 'OldAcorn', null, null, 'captain'),
  ('test-muhc-1-red', '00000000-0000-4000-8000-000000000002', null, null, null, null),
  ('test-muhc-1-blue', '00000000-0000-4000-8000-000000000003', null, null, null, null),
  ('test-muhc-1-blue', '00000000-0000-4000-8000-000000000004', null, null, null, 'spy'),
  ('test-muhc-1-green', '00000000-0001-0001-0001-999999999901', null, null, null, null),
  ('test-muhc-1-green', '00000000-0001-0001-0001-999999999902', null, null, null, null),
  ('test-muhc-2-r1-red', '00000000-0000-4000-8000-000000000001', null, null, null, null),
  ('test-muhc-2-r2-blue', '00000000-0000-4000-8000-000000000002', null, null, null, null),
  ('test-muhc-2-r3-red', '00000000-0000-4000-8000-000000000003', null, null, null, null),
  ('test-linjian-1-acorn', '00000000-0000-4000-8000-000000000001', null, 3, 2, null),
  ('test-linjian-1-birch', '00000000-0000-4000-8000-000000000002', null, 2, 0, null),
  ('test-linjian-1-cedar', '00000000-0000-4000-8000-000000000003', null, 1, 0, null)
on conflict do nothing;

insert into uhc.awards (tournament_id, award, player_uuid, amount, detail)
values
  ('00000000-0000-4000-9000-000000000001', 'miner', '00000000-0000-4000-8000-000000000003', 12, null),
  ('00000000-0000-4000-9000-000000000001', 'first_blood', '00000000-0000-4000-8000-000000000001', null, 'Invented reason'),
  ('00000000-0000-4000-9000-000000000011', 'pvp_god', '00000000-0000-4000-8000-000000000001', 2, null),
  ('00000000-0000-4000-9000-000000000011', 'mob_slayer', '00000000-0000-4000-8000-000000000002', null, null),
  ('00000000-0000-4000-9000-000000000011', 'gapple', '00000000-0000-4000-8000-000000000002', null, null),
  ('00000000-0000-4000-9000-000000000011', 'arrow', '00000000-0000-4000-8000-000000000002', null, null),
  ('00000000-0000-4000-9000-000000000011', 'blocker', '00000000-0000-4000-8000-000000000002', null, null)
on conflict do nothing;

insert into uhc.events (tournament_id, round, position, type, clock_s, victim, killer, cause, video_url, video_s)
values
  ('00000000-0000-4000-9000-000000000001', 1, 1, 'death', 100, '00000000-0001-0001-0001-999999999901', '00000000-0000-4000-8000-000000000001', null, 'https://example.com/seed-archive', 160),
  ('00000000-0000-4000-9000-000000000001', 1, 2, 'death', 200, '00000000-0000-4000-8000-000000000003', null, 'lava', null, null),
  ('00000000-0000-4000-9000-000000000001', 1, 3, 'border_start', 2400, null, null, null, null, null),
  ('00000000-0000-4000-9000-000000000001', 1, 4, 'mobs_cleared', 3000, null, null, null, null, null),
  ('00000000-0000-4000-9000-000000000001', 1, 5, 'glowing', null, null, null, null, null, null)
on conflict do nothing;

-- A rough time, and a video moment without a time. No deaths, so the winner line stays.
insert into uhc.events (tournament_id, round, position, type, clock_s, clock_approx, video_url, video_s)
values
  ('00000000-0000-4000-9000-000000000001', 1, 6, 'mobs_cleared', 2625, true, 'https://example.com/seed-archive', 2700),
  ('00000000-0000-4000-9000-000000000001', 1, 7, 'glowing', null, false, 'https://example.com/seed-archive', 2900)
on conflict do nothing;

-- Page states. test-muhc-3: solo, no placement at all (no winner). test-xingta-1: named teams (one without a colour), a
-- disqualified team, team survival points (0 included), a YouTube link, Markdown with a table and script/onerror strings that must be sanitised away.
-- test-linjian-2: story only, no teams (Information is the only tab).
insert into uhc.tournaments (id, code, series_id, season, title, played_on, mc_version, team_format, videos, content_md)
values
  ('00000000-0000-4000-9000-000000000003', 'test-muhc-3', 'muhc', 3, 'Seed Cup 3', '2003-04-05', '1.12.2', 'FFA', '[]', 'Nobody won this invented cup.'),
  ('00000000-0000-4000-9000-000000000021', 'test-xingta-1', 'xingta', null, 'Seed Star Cup', '2004-05-06', null, null,
    '[{"url": "https://youtu.be/AAAAAAAAAAA", "title": ""}]',
    $md$### Invented schedule

| Minute | Event |
| --- | --- |
| 5 | Invented heal |
| 40 | Invented border |

<script>window.__uhcSeedXss = true</script>
<img src="https://example.invalid/x.png" alt="Invented picture" onerror="window.__uhcSeedXss = true">$md$),
  ('00000000-0000-4000-9000-000000000012', 'test-linjian-2', 'linjian', 2, 'Seed Woods 2', null, null, null, '[]', 'A story with no teams.')
on conflict do nothing;

insert into uhc.teams (id, tournament_id, round, name, colour, placement, disqualified)
values
  ('test-muhc-3-acorn', '00000000-0000-4000-9000-000000000003', 1, null, null, null, false),
  ('test-muhc-3-birch', '00000000-0000-4000-9000-000000000003', 1, null, null, null, false),
  ('test-xingta-1-owls', '00000000-0000-4000-9000-000000000021', 1, 'Seed Owls', 'purple', 1, false),
  ('test-xingta-1-otters', '00000000-0000-4000-9000-000000000021', 1, 'Seed Otters', null, 2, false),
  ('test-xingta-1-moles', '00000000-0000-4000-9000-000000000021', 1, 'Seed Moles', 'gray', null, true)
on conflict do nothing;

-- Team survival points, the lower-placed team with the higher number. No kills, so no total.
update uhc.teams set survival_points = 4 where id = 'test-xingta-1-owls';
update uhc.teams set survival_points = 9 where id = 'test-xingta-1-otters';
update uhc.teams set survival_points = 0 where id = 'test-xingta-1-moles';

insert into uhc.team_players (team_id, player_uuid)
values
  ('test-muhc-3-acorn', '00000000-0000-4000-8000-000000000001'),
  ('test-muhc-3-birch', '00000000-0000-4000-8000-000000000002'),
  ('test-xingta-1-owls', '00000000-0000-4000-8000-000000000001'),
  ('test-xingta-1-owls', '00000000-0000-4000-8000-000000000002'),
  ('test-xingta-1-otters', '00000000-0000-4000-8000-000000000003'),
  ('test-xingta-1-otters', '00000000-0000-4000-8000-000000000004'),
  ('test-xingta-1-moles', '00000000-0001-0001-0001-999999999901'),
  ('test-xingta-1-moles', '00000000-0001-0001-0001-999999999902')
on conflict do nothing;

-- List paging and search. test-muhc-4..6 make nine tournaments, two pages: Acorn is on both pages, test-Gorse and the
-- name played under, test-Heath, only in test-muhc-4.
insert into uhc.tournaments (id, code, series_id, season, title, played_on, mc_version, player_count)
values
  ('00000000-0000-4000-9000-000000000004', 'test-muhc-4', 'muhc', 4, 'Seed Cup 4', '2005-06-07', '1.16.5', '2'),
  ('00000000-0000-4000-9000-000000000005', 'test-muhc-5', 'muhc', 5, 'Seed Cup 5', '2006-07-08', null, null),
  ('00000000-0000-4000-9000-000000000006', 'test-muhc-6', 'muhc', 6, 'Seed Cup 6', null, '1.20.1', null)
on conflict do nothing;

insert into uhc.players (player_uuid, display_name)
values ('00000000-0000-4000-8000-000000000005', 'test-Gorse')
on conflict do nothing;

insert into uhc.teams (id, tournament_id, placement)
values
  ('test-muhc-4-gorse', '00000000-0000-4000-9000-000000000004', 1),
  ('test-muhc-5-acorn', '00000000-0000-4000-9000-000000000005', 1)
on conflict do nothing;

insert into uhc.team_players (team_id, player_uuid, played_as)
values
  ('test-muhc-4-gorse', '00000000-0000-4000-8000-000000000005', 'test-Heath'),
  ('test-muhc-5-acorn', '00000000-0000-4000-8000-000000000001', null)
on conflict do nothing;
