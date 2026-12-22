-- Invented cards for the local test stack (WL37a, #467). image_path names files in the bucket `cards`;
-- seeds cannot upload, so a spec that needs real bytes uploads them itself.
insert into public.cards (id, title, kind, image_path, fixed_finish, sort_order, created_at, updated_at)
values
  ('e2e-souvenir', 'Seed Souvenir', 'souvenir',   'e2e-souvenir.png', 'gold', 10, '2026-12-01 00:00+00', '2026-12-01 00:00+00'),
  ('e2e-ember',    'Ember Card',    'upgradable', 'e2e-ember.png',    null,   20, '2026-12-01 00:00+00', '2026-12-01 00:00+00'),
  ('e2e-moss',     'Moss Card',     'upgradable', 'e2e-moss.png',     null,   10, '2026-12-01 00:00+00', '2026-12-01 00:00+00'),
  ('e2e-unowned',  'Unowned Card',  'upgradable', 'e2e-unowned.png',  null,   30, '2026-12-01 00:00+00', '2026-12-01 00:00+00');

-- ember_fox: the souvenir, two copies of Ember Card (holo + gold: alphabetical max is holo, rank max is gold), one Moss Card. Nobody owns e2e-unowned.
insert into public.card_awards (discord_id, card_id, finish, reason, awarded_at)
values
  (900000000000000001, 'e2e-souvenir', 'gold',    'seed', '2026-12-02 00:00+00'),
  (900000000000000001, 'e2e-ember',    'holo',    'seed', '2026-12-02 00:00+00'),
  (900000000000000001, 'e2e-ember',    'gold',    'seed', '2026-12-03 00:00+00'),
  (900000000000000001, 'e2e-moss',     'plain',   'seed', '2026-12-02 00:00+00');
