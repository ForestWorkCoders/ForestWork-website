-- A relay tournament (2026 10月 月賽 becomes format 'relay', so it has a Teams tab) with two teams, plus a few matches in 2026 9月.
-- The matches go to the regular 2026 9月 tournament (a relay tournament shows teams, not match cards); the 2026 11月
-- tournament, the one most specs open, is untouched.

update mahjong.tournaments set format = 'relay' where title = '2026 10月 月賽';

insert into mahjong.tourney_teams (id, tournament_id, name, logo, notes, created_at)
select v.id, t.id, v.name, null, v.notes, v.created_at
from mahjong.tournaments t
cross join (values
  ('00000000-0000-4000-8000-0000000000a1'::uuid, 'Seed Team Alpha', 'Invented team', '2026-10-01 00:00+00'::timestamptz),
  ('00000000-0000-4000-8000-0000000000b2'::uuid, 'Seed Team Beta',  null,            '2026-10-01 00:01+00'::timestamptz)
) as v(id, name, notes, created_at)
where t.title = '2026 10月 月賽';

insert into mahjong.tourney_players (player_id, team_id, role)
values
  (10001, '00000000-0000-4000-8000-0000000000a1', 'Senpo'),
  (10003, '00000000-0000-4000-8000-0000000000a1', 'Jiho'),
  (10004, '00000000-0000-4000-8000-0000000000a1', 'Chuken'),
  (10002, '00000000-0000-4000-8000-0000000000b2', 'Senpo'),
  (10005, '00000000-0000-4000-8000-0000000000b2', 'Jiho');

-- Three four-player tables; FernWalker sits at every one, EmberFox and MossKnight at two each.
insert into mahjong.matches (start_time, end_time, east_id, east_score, south_id, south_score, west_id, west_score, uuid, tag, north_id, north_score, tournament_bind_id, group_tag)
select '2026-09-04 12:00+00'::timestamptz + k * interval '1 day',
       '2026-09-04 13:00+00'::timestamptz + k * interval '1 day',
       t.e, 42000, t.s, 28000, t.w, 21000, 'seed-relay-' || k, k + 1, t.n, 9000,
       (select id from mahjong.tournaments where title = '2026 9月 月賽'), null
from (values
  (0, 10001, 10002, 10003, 10004),
  (1, 10004, 10001, 10005, 10002),
  (2, 10003, 10004, 10005, 10001)
) as t(k, e, s, w, n);
