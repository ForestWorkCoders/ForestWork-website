-- Invented Minecraft data for the local test stack. Seasons 1 to 3 come from the migration.
-- ember_fox has two accounts, moss_knight one, pine_scout a binding without stats (no Minecraft tab).
insert into smp.players (player_uuid, username)
values
  ('00000000-0000-4000-8000-000000000001', 'EmberCrafter'),
  ('00000000-0000-4000-8000-000000000002', 'EmberAlt'),
  ('00000000-0000-4000-8000-000000000003', 'MossBuilder');

insert into smp.player_bindings (player_uuid, discord_id)
values
  ('00000000-0000-4000-8000-000000000001', 900000000000000001),
  ('00000000-0000-4000-8000-000000000002', 900000000000000001),
  ('00000000-0000-4000-8000-000000000003', 900000000000000002),
  ('00000000-0000-4000-8000-000000000004', 900000000000000003);

insert into smp.player_stats (season, player_uuid, username, play_time_hours, mob_kills, player_kills, deaths, sprint_km, walk_km, elytra_km, mined_diamond, mined_iron, mined_gold, mined_coal, mined_ancient_debris)
values
  (1, '00000000-0000-4000-8000-000000000001', 'EmberCrafter', 123.50, 4567,  8, 42, 321.00, 210.00,   0.00, 31,  540,  62,  880,  0),
  (2, '00000000-0000-4000-8000-000000000001', 'EmberCrafter',  88.25, 2100,  3, 17, 150.75,  98.40,  12.30, 55,  720,  90, 1024,  6),
  (3, '00000000-0000-4000-8000-000000000001', 'EmberCrafter', 201.00, 9800, 15, 60, 512.10, 305.00, 640.50, 97, 1300, 210, 2048, 24),
  (2, '00000000-0000-4000-8000-000000000002', 'EmberAlt',       9.75,  140,  0,  5,  11.20,   8.60,   0.00,  2,   45,   3,   70,  0),
  (3, '00000000-0000-4000-8000-000000000003', 'MossBuilder',   54.00,  900,  1, 11,  72.00,  64.00,   5.00, 12,  260,  28,  410,  1);

insert into smp.season_advancements (season, advancement_id, tab, parent_id, frame, icon, title_en, title_zh_tw)
values
  (1, 'test:seed/a1', 'test:seed', null,           'task',      'minecraft:oak_log',   'Seed Start',    '種子起點'),
  (1, 'test:seed/a2', 'test:seed', 'test:seed/a1', 'goal',      'minecraft:stone',     'Seed Builder',  '種子建築師'),
  (1, 'test:seed/a3', 'test:seed', 'test:seed/a2', 'challenge', 'minecraft:torch',     'Seed Explorer', '種子探險家'),
  (2, 'test:seed/a1', 'test:seed', null,           'task',      'minecraft:oak_log',   'Seed Start',    '種子起點'),
  (2, 'test:seed/a4', 'test:seed', 'test:seed/a1', 'task',      'minecraft:bread',     'Seed Baker',    '種子烘焙師'),
  (3, 'test:seed/a1', 'test:seed', null,           'task',      'minecraft:oak_log',   'Seed Start',    '種子起點'),
  (3, 'test:seed/a5', 'test:seed', 'test:seed/a1', 'goal',      'minecraft:compass',   'Seed Voyager',  '種子旅人');

insert into smp.season_unlocks (season, player_uuid, advancement_id, unlocked_at)
values
  (1, '00000000-0000-4000-8000-000000000001', 'test:seed/a1', '2021-09-11 12:00+00'),
  (1, '00000000-0000-4000-8000-000000000001', 'test:seed/a2', '2021-09-20 12:00+00'),
  (2, '00000000-0000-4000-8000-000000000001', 'test:seed/a1', '2022-04-07 12:00+00'),
  (3, '00000000-0000-4000-8000-000000000001', 'test:seed/a1', '2023-10-06 12:00+00'),
  (3, '00000000-0000-4000-8000-000000000001', 'test:seed/a5', '2023-10-09 12:00+00'),
  (2, '00000000-0000-4000-8000-000000000002', 'test:seed/a4', '2022-04-08 12:00+00'),
  (3, '00000000-0000-4000-8000-000000000003', 'test:seed/a1', '2023-10-07 12:00+00');
