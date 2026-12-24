-- Invented StreamElements rows for the local test stack (WL39a, #497). The real rows are private and never seeded.
-- seed_claimed_fox is claimed by ember_fox (see 10_members.sql); the rest are unclaimed.
insert into public.streamelements_points (twitch_username, raw_points, standardized_coins, twitch_user_id, claimed_by, claimed_at)
values
  ('seed_viewer_top',   10000, 500, null,        null,                null),
  ('seed_viewer_mid',    2500, 260, null,        null,                null),
  ('seed_viewer_tail',     12,  36, null,        null,                null),
  ('seed_claimed_fox',    900, 164, '99000001',  900000000000000001,  '2026-12-05 00:00+00');
