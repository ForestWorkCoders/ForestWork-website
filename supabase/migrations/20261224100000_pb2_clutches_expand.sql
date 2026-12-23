-- PB2 clutches, step 1 of 2 (expand): plazmaburst.match_game_stats.headshots always held clutches (1vN rounds won).
--
-- * renames the column `headshots` to `clutches`
-- * adds `headshots` back as a generated copy of `clutches`, so the code that is deployed now keeps reading it
-- * plazmaburst.get_tournament_player_stats reads `clutches` and emits BOTH jsonb keys, `clutches` and `headshots`
--   (same value); the rating formula is unchanged (10 * clutches, was 10 * headshots), no weight touched
--
-- RELEASE ORDER: apply this right BEFORE the website deploy that reads `clutches`.
--   lint PR merged  ->  expand (this file)  ->  deploy  ->  20261224100100_pb2_clutches_contract.sql
-- The new code selects `clutches`; deployed first it would fail on the missing column.
-- The old code only reads `headshots`, which this migration keeps (generated, read-only), so applying this first is safe.
-- Nothing writes the column from the website; a writer that inserted `headshots` would be refused (generated column).
--
-- ROLLBACK (before the contract step; no data is lost):
--   ALTER TABLE plazmaburst.match_game_stats DROP COLUMN headshots;
--   ALTER TABLE plazmaburst.match_game_stats RENAME COLUMN clutches TO headshots;
--   then restore the function from 20261122000000_baseline.sql

BEGIN;

ALTER TABLE plazmaburst.match_game_stats RENAME COLUMN headshots TO clutches;
ALTER TABLE plazmaburst.match_game_stats ADD COLUMN headshots smallint GENERATED ALWAYS AS (clutches) STORED;

CREATE OR REPLACE FUNCTION plazmaburst.get_tournament_player_stats(t_id uuid)
 RETURNS TABLE(player_id uuid, nickname text, avatar text, scores jsonb, details jsonb)
 LANGUAGE sql
 STABLE
 SET search_path TO 'plazmaburst', 'public'
AS $function$WITH 
-- 1. 提取有效数据并按玩家和模式分类聚合 (丢弃 snd)
player_category_raw AS (
    SELECT
        mgs.player_id,
        map.category,
        SUM(mgs.kills)::numeric AS kills,
        SUM(mgs.deaths)::numeric AS deaths,
        SUM(mgs.aces)::numeric AS aces,
        SUM(mgs.clutches)::numeric AS clutches,
        SUM(mgs.double_kills)::numeric AS double_kills,
        SUM(mgs.triple_kills)::numeric AS triple_kills,
        SUM(mgs.quad_kills)::numeric AS quad_kills,
        SUM(mgs.penta_kills)::numeric AS penta_kills
    FROM plazmaburst.match_game_stats mgs
    JOIN plazmaburst.match_games mg ON mgs.match_game_id = mg.id
    JOIN plazmaburst.matches m ON mg.match_id = m.id
    JOIN plazmaburst.maps map ON mg.map_id = map.id
    WHERE m.tournament_id = t_id
      AND map.category != 'snd'
      AND m.status = 'Completed' -- 确保只计算已完成的比赛
    GROUP BY mgs.player_id, map.category
),

-- 2. 套用你的该死的公式，并处理除零风险
category_scores AS (
    SELECT
        player_id,
        category,
        kills, deaths, aces, clutches, double_kills, triple_kills, quad_kills, penta_kills,
        (kills + 5.0 * aces + 1.2 * deaths + 10 * clutches) AS denominator,
        CASE
            WHEN (kills + 5.0 * aces + 1.2 * deaths) = 0 THEN 60.0
            ELSE 60.0 + 40.0 * ((kills + 5.0 * aces + 10 * clutches) / (kills + 5.0 * aces + 1.2 * deaths + 10 * clutches))
        END AS cat_score
    FROM player_category_raw
),

-- 3. 计算玩家的 Overall 总量与平均分要素
player_overall AS (
    SELECT
        player_id,
        SUM(kills) AS overall_kills,
        SUM(deaths) AS overall_deaths,
        SUM(aces) AS overall_aces,
        SUM(clutches) AS overall_clutches,
        SUM(double_kills) AS overall_double_kills,
        SUM(triple_kills) AS overall_triple_kills,
        SUM(quad_kills) AS overall_quad_kills,
        SUM(penta_kills) AS overall_penta_kills,
        SUM(cat_score) AS sum_cat_score,
        COUNT(category) AS played_categories_count
    FROM category_scores
    GROUP BY player_id
),

-- 4. 将分类数据聚合成 JSON 对象，方便前端直接使用
player_json_build AS (
    SELECT
        player_id,
        jsonb_object_agg(
            category,
            jsonb_build_object(
                'kills', kills, 'deaths', deaths, 'aces', aces, 
                'clutches', clutches, 'headshots', clutches, 'double_kills', double_kills, 
                'triple_kills', triple_kills, 'quad_kills', quad_kills, 
                'penta_kills', penta_kills
            )
        ) AS cat_details,
        jsonb_object_agg(category, cat_score) AS cat_scores
    FROM category_scores
    GROUP BY player_id
)

-- 5. 组装最终结果：拼接玩家信息，填充未玩过模式的默认值 (0)
SELECT
    p.id AS player_id,
    p.nickname,
    COALESCE(p.profile_img, p.profile_url, '') AS avatar,
    
    -- Scores JSON
    jsonb_build_object(
        'overall', CASE 
            WHEN po.played_categories_count = 0 THEN 0 
            ELSE po.sum_cat_score / GREATEST(3, po.played_categories_count) 
        END,
        'arena', COALESCE((pjb.cat_scores->>'arena')::numeric, 0),
        'rails', COALESCE((pjb.cat_scores->>'rails')::numeric, 0),
        'snipers', COALESCE((pjb.cat_scores->>'snipers')::numeric, 0),
        'rockets', COALESCE((pjb.cat_scores->>'rockets')::numeric, 0),
        'rays', COALESCE((pjb.cat_scores->>'rays')::numeric, 0)
    ) AS scores,
    
    -- Details JSON
    jsonb_build_object(
        'overall', jsonb_build_object(
            'kills', COALESCE(po.overall_kills, 0), 'deaths', COALESCE(po.overall_deaths, 0), 
            'aces', COALESCE(po.overall_aces, 0), 'clutches', COALESCE(po.overall_clutches, 0), 'headshots', COALESCE(po.overall_clutches, 0), 
            'double_kills', COALESCE(po.overall_double_kills, 0), 'triple_kills', COALESCE(po.overall_triple_kills, 0), 
            'quad_kills', COALESCE(po.overall_quad_kills, 0), 'penta_kills', COALESCE(po.overall_penta_kills, 0)
        ),
        'arena', COALESCE(pjb.cat_details->'arena', '{"kills":0,"deaths":0,"aces":0,"clutches":0,"headshots":0,"double_kills":0,"triple_kills":0,"quad_kills":0,"penta_kills":0}'::jsonb),
        'rails', COALESCE(pjb.cat_details->'rails', '{"kills":0,"deaths":0,"aces":0,"clutches":0,"headshots":0,"double_kills":0,"triple_kills":0,"quad_kills":0,"penta_kills":0}'::jsonb),
        'snipers', COALESCE(pjb.cat_details->'snipers', '{"kills":0,"deaths":0,"aces":0,"clutches":0,"headshots":0,"double_kills":0,"triple_kills":0,"quad_kills":0,"penta_kills":0}'::jsonb),
        'rockets', COALESCE(pjb.cat_details->'rockets', '{"kills":0,"deaths":0,"aces":0,"clutches":0,"headshots":0,"double_kills":0,"triple_kills":0,"quad_kills":0,"penta_kills":0}'::jsonb),
        'rays', COALESCE(pjb.cat_details->'rays', '{"kills":0,"deaths":0,"aces":0,"clutches":0,"headshots":0,"double_kills":0,"triple_kills":0,"quad_kills":0,"penta_kills":0}'::jsonb)
    ) AS details

FROM player_overall po
JOIN plazmaburst.players p ON p.id = po.player_id
JOIN player_json_build pjb ON p.id = pjb.player_id
ORDER BY (po.sum_cat_score / GREATEST(3, po.played_categories_count)) DESC;$function$
;

REVOKE ALL ON FUNCTION plazmaburst.get_tournament_player_stats(t_id uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION plazmaburst.get_tournament_player_stats(t_id uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION plazmaburst.get_tournament_player_stats(t_id uuid) TO service_role;
GRANT EXECUTE ON FUNCTION plazmaburst.get_tournament_player_stats(t_id uuid) TO anon;
GRANT EXECUTE ON FUNCTION plazmaburst.get_tournament_player_stats(t_id uuid) TO PUBLIC;

COMMIT;
