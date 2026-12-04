-- Live yakuman list for a tournament (issue #363).
-- A round is listed when it has a yakuman yaku id (>= 35), or when its han
-- (sum of won_yaku values) reaches 13 with no such id (counted yakuman).
CREATE OR REPLACE FUNCTION mahjong.get_tournament_yakuman(t_id uuid, p_phase text DEFAULT NULL::text)
 RETURNS TABLE(match_id text, game_no smallint, played_on date, chang smallint, ju smallint, ben smallint, player_id integer, nickname text, avatar text, yaku_ids integer[], yaku_names text[], is_counted boolean, han_total integer, won_type text, points integer)
 LANGUAGE sql
 SET search_path TO 'mahjong', 'public'
AS $function$
  SELECT
    m.uuid,
    m.tag,
    -- Tournaments are played on China time; a UTC date would shift late games a day.
    (m.start_time AT TIME ZONE 'Asia/Shanghai')::date,
    pr.chang,
    pr.ju,
    pr.ben,
    v.player_id,
    p.nickname,
    pd.avatar_url,
    COALESCE(y.ids, '{}'::int[]),
    n.names,
    y.ids IS NULL,
    CASE WHEN y.ids IS NULL THEN y.total::int END,
    pr.won_type,
    (pr.delta_scores ->> v.seat_index)::int
  FROM mahjong.matches m
  JOIN mahjong.paipu_rounds pr ON m.uuid = pr.paipu_id
  CROSS JOIN LATERAL (
    VALUES
      (0, m.east_id),
      (1, m.south_id),
      (2, m.west_id),
      (3, m.north_id)
  ) AS v(seat_index, player_id)
  JOIN mahjong.participants p ON v.player_id = p.account_id
  LEFT JOIN public.discord_users pd ON p.discord_id = pd.discord_id
  CROSS JOIN LATERAL (
    SELECT
      array_agg(e.key::int ORDER BY e.key::int) FILTER (WHERE e.key::int >= 35) AS ids,
      sum(e.value::int) AS total
    FROM jsonb_each_text(CASE WHEN jsonb_typeof(pr.won_yaku) = 'object' THEN pr.won_yaku ELSE '{}'::jsonb END) e
    WHERE e.key ~ '^[0-9]{1,6}$' AND e.value ~ '^[0-9]{1,6}$'
  ) y
  CROSS JOIN LATERAL (
    SELECT COALESCE(array_agg(COALESCE(d.name_chs_t, '役滿 #' || i) ORDER BY i), '{}'::text[]) AS names
    FROM unnest(COALESCE(y.ids, '{}'::int[])) AS i
    LEFT JOIN mahjong.paipu_yaku_dict d ON d.id = i
  ) n
  WHERE m.tournament_bind_id = t_id
    AND (p_phase IS NULL OR m.group_tag = p_phase)
    AND v.player_id IS NOT NULL
    AND v.player_id != 1
    AND pr.won_seat = v.seat_index
    AND jsonb_typeof(pr.won_yaku) = 'object'
    AND (y.ids IS NOT NULL OR y.total >= 13)
  ORDER BY m.start_time, m.id, pr.id
$function$
;

-- The endpoint calls this with the service-role client only.
REVOKE ALL ON FUNCTION mahjong.get_tournament_yakuman(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION mahjong.get_tournament_yakuman(uuid, text) TO service_role;
