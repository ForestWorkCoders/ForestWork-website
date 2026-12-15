-- Fifteen matches in the 2026 11月 tournament: ten four-player and five three-player (north seat empty).
-- Ten four-player games give each player 8 of them, the minimum for the podium of a regular tournament.
-- Five players rotate through the seats so each player sits in every seat at least once.
-- Scores are rotated from a fixed pattern; uuids look like Mahjong Soul paipu ids but are invented.
insert into mahjong.matches (start_time, end_time, east_id, east_score, south_id, south_score, west_id, west_score, uuid, tag, north_id, north_score, tournament_bind_id, group_tag)
select '2026-11-04 12:00+00'::timestamptz + k * interval '1 day',
       '2026-11-04 13:00+00'::timestamptz + k * interval '1 day',
       10001 + (k) % 5,       (array[42000, 28000, 21000,  9000])[1 + (0 + k) % 4],
       10001 + (k + 1) % 5,   (array[42000, 28000, 21000,  9000])[1 + (1 + k) % 4],
       10001 + (k + 2) % 5,   (array[42000, 28000, 21000,  9000])[1 + (2 + k) % 4],
       'seed-4p-' || k, k + 1,
       10001 + (k + 3) % 5,   (array[42000, 28000, 21000,  9000])[1 + (3 + k) % 4],
       'ce54da96-2df6-433c-a0c8-1c684041ef3e', null
from generate_series(0, 9) as k;

insert into mahjong.matches (start_time, end_time, east_id, east_score, south_id, south_score, west_id, west_score, uuid, tag, north_id, north_score, tournament_bind_id, group_tag)
select '2026-11-14 12:00+00'::timestamptz + k * interval '1 day',
       '2026-11-14 13:00+00'::timestamptz + k * interval '1 day',
       10001 + (k) % 5,       (array[52000, 38000, -5000])[1 + (0 + k) % 3],
       10001 + (k + 1) % 5,   (array[52000, 38000, -5000])[1 + (1 + k) % 3],
       10001 + (k + 2) % 5,   (array[52000, 38000, -5000])[1 + (2 + k) % 3],
       'seed-3p-' || k, k + 11,
       null, null,
       'ce54da96-2df6-433c-a0c8-1c684041ef3e', null
from generate_series(0, 4) as k;

-- Rounds per match. Seat 0 = east. Four rows per table size: a tsumo win after riichi (with ura-dora),
-- a ron by south off west, a drawn hand, and a yakuman tsumo (yaku id 35). Arrays have one slot per seat.
insert into mahjong.paipu_rounds (paipu_id, chang, ju, ben, won_seat, won_type, win_turn, ron_seat, won_yaku, delta_scores, riichi_status, fulo_status, dora_indicators, draw_tenpai, babei_status)
select m.uuid, 0, v.ju, 0, v.won_seat, v.won_type, v.win_turn, v.ron_seat, v.won_yaku, v.delta, v.riichi, v.fulo, '[]'::jsonb, v.tenpai, null
from mahjong.matches m
join (values
  (false, 0::smallint, 0::smallint, 'zimo', 9::smallint,  null::smallint, '{"2": 1, "33": 1}'::jsonb, '[4000,-2000,-1000,-1000]'::jsonb, '[1,0,0,0]'::jsonb, '[0,0,0,0]'::jsonb, null::jsonb),
  (false, 1::smallint, 1::smallint, 'ron',  11::smallint, 2::smallint,    '{"1": 1}'::jsonb,           '[-2000,3900,-1900,0]'::jsonb,   '[0,0,0,0]'::jsonb, '[0,1,0,0]'::jsonb, null),
  (false, 2::smallint, null,        'draw', null,         null,           null,                         '[-1500,1500,0,0]'::jsonb,       '[0,0,0,0]'::jsonb, '[0,0,0,0]'::jsonb, '[0,1,0,0]'::jsonb),
  (false, 3::smallint, 0::smallint, 'zimo', 14::smallint, null,           '{"35": 1}'::jsonb,          '[48000,-16000,-16000,-16000]'::jsonb, '[0,0,0,0]'::jsonb, '[0,0,0,0]'::jsonb, null),
  (true,  0::smallint, 0::smallint, 'zimo', 9::smallint,  null,           '{"2": 1, "33": 1}'::jsonb, '[4000,-2000,-2000]'::jsonb,     '[1,0,0]'::jsonb,   '[0,0,0]'::jsonb,   null),
  (true,  1::smallint, 1::smallint, 'ron',  11::smallint, 2::smallint,    '{"1": 1}'::jsonb,           '[-2000,3900,-1900]'::jsonb,     '[0,0,0]'::jsonb,   '[0,1,0]'::jsonb,   null),
  (true,  2::smallint, null,        'draw', null,         null,           null,                         '[-1500,1500,0]'::jsonb,         '[0,0,0]'::jsonb,   '[0,0,0]'::jsonb,   '[0,1,0]'::jsonb),
  (true,  3::smallint, 0::smallint, 'zimo', 14::smallint, null,           '{"35": 1}'::jsonb,          '[32000,-16000,-16000]'::jsonb,  '[0,0,0]'::jsonb,   '[0,0,0]'::jsonb,   null)
) as v(sanma, ju, won_seat, won_type, win_turn, ron_seat, won_yaku, delta, riichi, fulo, tenpai)
  on v.sanma = (m.north_id is null);
