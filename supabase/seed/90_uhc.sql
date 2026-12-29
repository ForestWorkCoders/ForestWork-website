-- Invented UHC data for the local test stack. The three series come from the migration. Safe to run twice.
-- test-muhc-1: teams, a captain and a spy, a missing date and placement, a disqualified team, rules, videos, images, awards.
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
