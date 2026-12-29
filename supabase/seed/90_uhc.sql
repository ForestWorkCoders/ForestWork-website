-- Invented UHC data for the local test stack. The three series come from the migration. Safe to run twice.
-- test-muhc-1: teams, a captain and a spy, a missing date and placement, a disqualified team, rules, videos, images, awards,
-- a logo credit.
-- test-muhc-2: three rounds, a poll. test-linjian-1: a month-only date, solo (teams of one) with survival points and kills.
insert into uhc.tournaments (id, series_id, season, title, theme, played_on, played_on_month_only, mc_version, terrain, map_size, player_count, team_format, rules, videos, images, content_md)
values
  ('test-muhc-1', 'muhc', 1, 'Seed Cup 1', 'Meadow Test', null, false, '1.12.2', 'Invented plains', '1024', '6(+?)', 'Teams of 2',
    '[{"name": "Test Rule", "note": "An invented rule."}]',
    '[{"url": "https://example.com/seed-video", "title": "Seed stream"}]',
    '[{"path": "seed/cover.webp", "alt": "Invented cover"}]',
    'An invented story.'),
  ('test-muhc-2', 'muhc', 2, 'Seed Cup 2', null, '2001-02-03', false, null, null, null, null, 'Three rounds', '[]', '[]', '[]', null),
  ('test-linjian-1', 'linjian', 1, 'Seed Woods 1', null, '2002-03-01', true, '1.17.1', null, '2048', '3', 'FFA', '[]', '[]', '[]', null)
on conflict do nothing;

update uhc.tournaments set poll = '{"posted_on": "2001-01-27", "question": "Invented vote", "intro": null, "max_choices": 1,
  "options": [{"label": "Meadow rule", "text": "An invented mode.", "votes": 3, "won": true}, {"label": "Rain rule", "text": null, "votes": 1}]}'
where id = 'test-muhc-2';

-- One credit, long and partly unbroken, for the wrapping check. Every other tournament has none.
update uhc.tournaments set logo_credit = 'Invented Artist Mossfernwillowbrackenthistlecloverleaf'
where id = 'test-muhc-1';

insert into uhc.players (id, display_name, minecraft_name)
values
  ('test-acorn', 'Acorn', 'SeedAcorn'),
  ('test-birch', 'Birch', 'SeedBirch'),
  ('test-cedar', 'Cedar', null),
  ('test-daisy', 'Daisy', 'SeedDaisy'),
  ('test-elm', 'Elm', null),
  ('test-fern', 'Fern', null)
on conflict do nothing;

insert into uhc.teams (id, tournament_id, round, name, colour, placement, disqualified)
values
  ('test-muhc-1-red', 'test-muhc-1', 1, null, 'red', 1, false),
  ('test-muhc-1-blue', 'test-muhc-1', 1, null, 'blue', null, false),
  ('test-muhc-1-green', 'test-muhc-1', 1, null, 'green', null, true),
  ('test-muhc-2-r1-red', 'test-muhc-2', 1, null, 'red', 1, false),
  ('test-muhc-2-r2-blue', 'test-muhc-2', 2, null, 'blue', 1, false),
  ('test-muhc-2-r3-red', 'test-muhc-2', 3, null, 'red', 1, false),
  ('test-linjian-1-acorn', 'test-linjian-1', 1, null, null, 1, false),
  ('test-linjian-1-birch', 'test-linjian-1', 1, null, null, 2, false),
  ('test-linjian-1-cedar', 'test-linjian-1', 1, null, null, 3, false)
on conflict do nothing;

insert into uhc.team_players (team_id, player_id, played_as, survival_points, kills, role)
values
  ('test-muhc-1-red', 'test-acorn', 'OldAcorn', null, null, 'captain'),
  ('test-muhc-1-red', 'test-birch', null, null, null, null),
  ('test-muhc-1-blue', 'test-cedar', null, null, null, null),
  ('test-muhc-1-blue', 'test-daisy', null, null, null, 'spy'),
  ('test-muhc-1-green', 'test-elm', null, null, null, null),
  ('test-muhc-1-green', 'test-fern', null, null, null, null),
  ('test-muhc-2-r1-red', 'test-acorn', null, null, null, null),
  ('test-muhc-2-r2-blue', 'test-birch', null, null, null, null),
  ('test-muhc-2-r3-red', 'test-cedar', null, null, null, null),
  ('test-linjian-1-acorn', 'test-acorn', null, 3, 2, null),
  ('test-linjian-1-birch', 'test-birch', null, 2, 0, null),
  ('test-linjian-1-cedar', 'test-cedar', null, 1, 0, null)
on conflict do nothing;

insert into uhc.awards (tournament_id, award, player_id, amount, detail)
values
  ('test-muhc-1', 'miner', 'test-cedar', 12, null),
  ('test-muhc-1', 'first_blood', 'test-acorn', null, 'Invented reason'),
  ('test-linjian-1', 'mvp', 'test-acorn', 2, null)
on conflict do nothing;

-- Page states. test-muhc-3: solo, no placement at all (no winner). test-xingta-1: named teams (one without a colour), a
-- disqualified team, a YouTube link, Markdown with a table and script/onerror strings that must be sanitised away.
-- test-linjian-2: story only, no teams (Information is the only tab).
insert into uhc.tournaments (id, series_id, season, title, played_on, mc_version, team_format, videos, content_md)
values
  ('test-muhc-3', 'muhc', 3, 'Seed Cup 3', '2003-04-05', '1.12.2', 'FFA', '[]', 'Nobody won this invented cup.'),
  ('test-xingta-1', 'xingta', null, 'Seed Star Cup', '2004-05-06', null, null,
    '[{"url": "https://youtu.be/AAAAAAAAAAA", "title": ""}]',
    $md$### Invented schedule

| Minute | Event |
| --- | --- |
| 5 | Invented heal |
| 40 | Invented border |

<script>window.__uhcSeedXss = true</script>
<img src="https://example.invalid/x.png" alt="Invented picture" onerror="window.__uhcSeedXss = true">$md$),
  ('test-linjian-2', 'linjian', 2, 'Seed Woods 2', null, null, null, '[]', 'A story with no teams.')
on conflict do nothing;

insert into uhc.teams (id, tournament_id, round, name, colour, placement, disqualified)
values
  ('test-muhc-3-acorn', 'test-muhc-3', 1, null, null, null, false),
  ('test-muhc-3-birch', 'test-muhc-3', 1, null, null, null, false),
  ('test-xingta-1-owls', 'test-xingta-1', 1, 'Seed Owls', 'purple', 1, false),
  ('test-xingta-1-otters', 'test-xingta-1', 1, 'Seed Otters', null, 2, false),
  ('test-xingta-1-moles', 'test-xingta-1', 1, 'Seed Moles', 'gray', null, true)
on conflict do nothing;

insert into uhc.team_players (team_id, player_id)
values
  ('test-muhc-3-acorn', 'test-acorn'),
  ('test-muhc-3-birch', 'test-birch'),
  ('test-xingta-1-owls', 'test-acorn'),
  ('test-xingta-1-owls', 'test-birch'),
  ('test-xingta-1-otters', 'test-cedar'),
  ('test-xingta-1-otters', 'test-daisy'),
  ('test-xingta-1-moles', 'test-elm'),
  ('test-xingta-1-moles', 'test-fern')
on conflict do nothing;

-- List paging and search. test-muhc-4..6 make nine tournaments, two pages: Acorn is on both pages, test-Gorse and the
-- name played under, test-Heath, only in test-muhc-4.
insert into uhc.tournaments (id, series_id, season, title, played_on, mc_version, player_count)
values
  ('test-muhc-4', 'muhc', 4, 'Seed Cup 4', '2005-06-07', '1.16.5', '2'),
  ('test-muhc-5', 'muhc', 5, 'Seed Cup 5', '2006-07-08', null, null),
  ('test-muhc-6', 'muhc', 6, 'Seed Cup 6', null, '1.20.1', null)
on conflict do nothing;

insert into uhc.players (id, display_name)
values ('test-gorse', 'test-Gorse')
on conflict do nothing;

insert into uhc.teams (id, tournament_id, placement)
values
  ('test-muhc-4-gorse', 'test-muhc-4', 1),
  ('test-muhc-5-acorn', 'test-muhc-5', 1)
on conflict do nothing;

insert into uhc.team_players (team_id, player_id, played_as)
values
  ('test-muhc-4-gorse', 'test-gorse', 'test-Heath'),
  ('test-muhc-5-acorn', 'test-acorn', null)
on conflict do nothing;
