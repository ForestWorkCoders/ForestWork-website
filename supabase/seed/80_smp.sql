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

insert into smp.player_stats (season, player_uuid, username, play_time_hours, mob_kills, player_kills, deaths, sprint_km, walk_km, elytra_km, swim_km, boat_km, horse_km, pig_km, minecart_km, crouch_km, villager_trades, jumps, fish_caught, ender_dragon_kills, wither_kills, elder_guardian_kills, warden_kills, mined_diamond, mined_iron, mined_gold, mined_coal, mined_ancient_debris)
values
  (1, '00000000-0000-4000-8000-000000000001', 'EmberCrafter', 123.50, 4567,  8, 42, 321.00, 210.00,   0.00, 12.50,  30.10,  4.00, 0.00,  51.00,  6.20,  120,  8000,  14,  1, 0, 2, NULL, 31,  540,  62,  880,  0),
  (2, '00000000-0000-4000-8000-000000000001', 'EmberCrafter',  88.25, 2100,  3, 17, 150.75,  98.40,  12.30, 22.00,  41.00, 26.50, 0.40,   3.10,  4.00,  300,  6100,   9,  0, 1, 0, NULL, 55,  720,  90, 1024,  6),
  (3, '00000000-0000-4000-8000-000000000001', 'EmberCrafter', 201.00, 9800, 15, 60, 512.10, 305.00, 640.50, 18.25,  22.00,  3.90, 1.70,   1.60, 15.50, 1250, 21000,  47,  2, 3, 1,    0, 97, 1300, 210, 2048, 24),
  (2, '00000000-0000-4000-8000-000000000002', 'EmberAlt',       9.75,  140,  0,  5,  11.20,   8.60,   0.00,  0.80,   0.00,  0.00, 0.00,   0.00,  0.20,    0,   450,   0,  0, 0, 0, NULL,  2,   45,   3,   70,  0),
  (3, '00000000-0000-4000-8000-000000000003', 'MossBuilder',   54.00,  900,  1, 11,  72.00,  64.00,   5.00,  5.00,   9.00,  0.00, 0.00,   2.00,  1.10,   35,  2300,   6,  0, 0, 1,    2, 12,  260,  28,  410,  1);

insert into smp.season_advancements (season, advancement_id, tab, parent_id, frame, icon, title_en, title_zh_tw)
values
  (1, 'test:seed/a1', 'test:seed', null,           'task',      'minecraft:oak_log',   'Seed Start',    '種子起點'),
  (1, 'test:seed/a2', 'test:seed', 'test:seed/a1', 'goal',      'minecraft:stone',     'Seed Builder',  '種子建築師'),
  (1, 'test:seed/a3', 'test:seed', 'test:seed/a2', 'challenge', 'minecraft:torch',     'Seed Explorer', '種子探險家'),
  (2, 'test:seed/a1', 'test:seed', null,           'task',      'minecraft:oak_log',   'Seed Start',    '種子起點'),
  (2, 'test:seed/a4', 'test:seed', 'test:seed/a1', 'task',      'minecraft:bread',     'Seed Baker',    '種子烘焙師'),
  (3, 'test:seed/a1', 'test:seed', null,           'task',      'minecraft:oak_log',   'Seed Start',    '種子起點'),
  (3, 'test:seed/a5', 'test:seed', 'test:seed/a1', 'goal',      'minecraft:compass',   'Seed Voyager',  '種子旅人');

-- Season 3 trees: a branching root, all three frames, one hidden
insert into smp.season_advancements (season, advancement_id, tab, parent_id, frame, icon, is_hidden, title_en, title_zh_tw, description_en, description_zh_tw)
values
  (3, 'test:mining/root',   'test:mining',   null,               'task',      'minecraft:iron_pickaxe', false, 'Test Digging',     '測試挖掘', 'Invented mining root',    '虛構的挖掘起點'),
  (3, 'test:mining/dig',    'test:mining',   'test:mining/root', 'goal',      'minecraft:iron_ore',     false, 'Deeper Test',      '測試深處', 'Invented goal',           '虛構的目標'),
  (3, 'test:mining/gem',    'test:mining',   'test:mining/root', 'task',      'minecraft:emerald',      false, 'Shiny Test',       '測試寶石', 'Invented side branch',    ''),
  (3, 'test:mining/secret', 'test:mining',   'test:mining/dig',  'challenge', 'minecraft:diamond',      true,  'Secret Test',      '測試祕密', 'Invented hidden challenge', '虛構的隱藏挑戰'),
  (3, 'test:building/root', 'test:building', null,               'task',      'minecraft:bricks',       false, 'Test Building',    '測試建築', '',                        ''),
  (3, 'test:building/roof', 'test:building', 'test:building/root', 'challenge', 'minecraft:oak_stairs', false, 'Test Roof',        '',         'Invented roof',           ''),
  (3, 'test:bacap/root',    'test:bacap',    null,               'task',      'minecraft:book',         false, 'Test §mOld§r Overview', '測試§m舊版§r總覽', '',                        '');

insert into smp.season_unlocks (season, player_uuid, advancement_id, unlocked_at)
values
  (1, '00000000-0000-4000-8000-000000000001', 'test:seed/a1', '2021-09-11 12:00+00'),
  (1, '00000000-0000-4000-8000-000000000001', 'test:seed/a2', '2021-09-20 12:00+00'),
  (2, '00000000-0000-4000-8000-000000000001', 'test:seed/a1', '2022-04-07 12:00+00'),
  (3, '00000000-0000-4000-8000-000000000001', 'test:seed/a1', '2023-10-06 12:00+00'),
  (3, '00000000-0000-4000-8000-000000000001', 'test:seed/a5', '2023-10-09 12:00+00'),
  (2, '00000000-0000-4000-8000-000000000002', 'test:seed/a4', '2022-04-08 12:00+00'),
  (3, '00000000-0000-4000-8000-000000000003', 'test:seed/a1', '2023-10-07 12:00+00'),
  (3, '00000000-0000-4000-8000-000000000001', 'test:mining/root', '2023-10-06 12:00+00'),
  -- 20:00 UTC is already the next day in Taiwan
  (3, '00000000-0000-4000-8000-000000000001', 'test:mining/dig', '2023-10-10 20:00+00'),
  (3, '00000000-0000-4000-8000-000000000001', 'test:building/root', '2023-10-11 12:00+00'),
  (3, '00000000-0000-4000-8000-000000000003', 'test:mining/root', '2023-10-12 12:00+00');
