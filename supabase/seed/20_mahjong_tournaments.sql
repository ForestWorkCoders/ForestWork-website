-- Mahjong Soul: 41 past monthly tournaments (2023-07 .. 2026-11), no ongoing or upcoming one (the list opens on PAST).
-- The newest by created_at is the fully seeded one and carries the id six specs hard-code, because the specs
-- open the first tournament on the list page.
-- Titles are "<year> <month>月 月賽": the redirect specs look up 2024 sep and 2025 apr by title or start date,
-- and MJ-02 searches for 7月 (every title with it contains it, as it asserts).
-- content_url is a static file of this site, so no request leaves the local stack.
insert into mahjong.tournaments (id, title, tier, region, created_at, updates_at, icon, organizer, "dnfThreshold", format, phase_configs, content_url)
select gen_random_uuid(),
       to_char(m, 'YYYY') || ' ' || extract(month from m)::int || '月 月賽',
       '2', 'TW', m, m + interval '27 days', '/android-chrome-192x192.png', 'Seed Organizer', 8, 'regular', null,
       '/e2e/tournament-info.md'
from generate_series('2023-07-01 00:00+00'::timestamptz, '2026-10-01 00:00+00', interval '1 month') as m;

insert into mahjong.tournaments (id, title, tier, region, created_at, updates_at, icon, organizer, "dnfThreshold", format, phase_configs, content_url)
values ('ce54da96-2df6-433c-a0c8-1c684041ef3e', '2026 11月 月賽', '1', 'TW', '2026-11-01 00:00+00', '2026-11-28 00:00+00',
        '/android-chrome-192x192.png', 'Seed Organizer', 8, 'regular', null, '/e2e/tournament-info.md');

insert into mahjong.rules (id, basepts, uma1, uma2, uma3, uma4, returnpts, oka)
values ('ce54da96-2df6-433c-a0c8-1c684041ef3e', 25000, 15, 5, -5, -15, 25000, 0);

-- Players. 10001 is linked to a seeded member (discord_id) and 10002 to another; the rest have no Discord link.
-- e2e (SAN-03) relies on 10001 sitting with linked 10002 in the matches below: keep both linked to a discord_users row.
-- Account ids avoid 1, which the stats functions treat as a placeholder.
insert into mahjong.participants (discord_id, nickname, account_id)
values
  (900000000000000001, 'EmberFox',   10001),
  (900000000000000002, 'MossKnight', 10002),
  (null,               'PineScout',  10003),
  (null,               'FernWalker', 10004),
  (null,               'OakWarden',  10005);

insert into mahjong.player_yearly_mr (account_id, year, mr_points, matches_played)
select a, y, 1000 + (a - 10000) * 25, 5
from unnest(array[10001, 10002, 10003, 10004, 10005]) as a, unnest(array[2024, 2026]) as y;

-- Yakuman name looked up by the sanma and yakuman views (id 35 is in the yakuman range 35..45).
insert into mahjong.paipu_yaku_dict (id, name_chs, name_chs_t, name_en, name_jp, name_kr, fan)
values (35, '四暗刻', '四暗刻', 'Four Concealed Triplets', '四暗刻', '쓰안커', null);
