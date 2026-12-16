-- Invented members. Every Discord ID here is 9000000000000000NN, a range reserved here for invented members
-- (tests/seedData.test.ts enforces it). avatar stays null so no image is requested.
insert into public.discord_users (discord_id, username, global_name, server_nick, in_guild, synced_at, avatar, joined_at)
values
  (900000000000000001, 'ember_fox',   'Ember Fox',   'EmberFox',   true,  '2026-12-01 00:00+00', null, '2024-01-10 00:00+00'),
  (900000000000000002, 'moss_knight', 'Moss Knight', 'MossKnight', true,  '2026-12-01 00:00+00', null, '2024-01-11 00:00+00'),
  (900000000000000003, 'pine_scout',  'Pine Scout',  null,         true,  '2026-12-01 00:00+00', null, '2024-02-01 00:00+00'),
  (900000000000000004, 'fern_walker', 'Fern Walker', null,         false, null,                  null, '2024-02-02 00:00+00'),
  (900000000000000005, 'oak_warden',  null,          null,         false, null,                  null, '2024-03-03 00:00+00');

insert into public.member_profiles (discord_id, xp, is_currently_boosting, premium_since, historical_boost_months, created_at, updated_at, metadata, server_coins, reputation, twitch_coins, forest_coins, bond_status, intro)
values
  (900000000000000001, 1200, true,  '2025-06-01 00:00+00', 6, '2024-01-10 00:00+00', '2026-12-01 00:00+00', '{}'::jsonb, 50, 3, 0, 20, 'Wanderer', 'Invented profile for the local test stack.'),
  (900000000000000002,  300, false, null,                  0, '2024-01-11 00:00+00', '2026-12-01 00:00+00', '{}'::jsonb, 10, 0, 0,  5, null,       null),
  (900000000000000004,   40, false, null,                  0, '2024-02-02 00:00+00', '2026-11-01 00:00+00', '{}'::jsonb,  0, 0, 0,  0, null,       null);
