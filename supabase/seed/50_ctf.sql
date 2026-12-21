-- CTF: three invented challenges in two folders, as the terminal shows them (ids are "folder/name").
-- flag_hash is sha256 of a made-up flag, made with `node scripts/hash-flag.mjs`, which needs no secret.
-- The flags themselves are stored nowhere:
--   welcome-root/moss-gate : "seedflag-moss-0001", case-sensitive
--   week-1/fern-vault      : "seedflag-fern-0002", case-insensitive (hash of the lower-case text)
--   week-1/oak-lock        : "seedflag-oak-0003", needs fern-vault first, so guests do not see it
insert into ctf.challenges (id, title, category, prompt, flag_hash, initial_points, min_points, decay_solves, is_active, created_at, is_case_insensitive, files, prerequisite_id)
values
  ('welcome-root/moss-gate', 'Moss Gate',  'warmup', 'An invented warm-up challenge for the local test stack.',
   '405d84acc327e1acf0f8e7b5b5c61998e8532d5d9b9008bd86586be98502a2df', 100, 20, 30, true, '2026-01-01 00:00+00', false, '{}'::jsonb, null),
  ('week-1/fern-vault', 'Fern Vault', 'crypto', 'A second invented challenge.',
   'f03300efd81281b09112b9caecd6066be3e75093ceea96f381528a739c265f88', 200, 50, 30, true, '2026-01-02 00:00+00', true, '{}'::jsonb, null),
  ('week-1/oak-lock', 'Oak Lock', 'misc', 'A third invented challenge, unlocked by the second.',
   '36b353834a3177f1824e3b5b6489a0a68817b73e8caaf4b9d80927fcc2698129', 300, 60, 30, true, '2026-01-03 00:00+00', false, '{}'::jsonb, 'week-1/fern-vault');

-- Two members have solves: the leaderboard has two ranked rows.
insert into ctf.solves (challenge_id, account_id, solved_at)
values
  ('welcome-root/moss-gate', 900000000000000001, '2026-02-01 10:00+00'),
  ('week-1/fern-vault',      900000000000000001, '2026-02-02 10:00+00'),
  ('welcome-root/moss-gate', 900000000000000002, '2026-02-03 10:00+00');
