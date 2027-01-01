-- Survival points a team scored as a whole; NULL = the sum of its players'. uhc.teams_json() sends the column through to_jsonb.
ALTER TABLE uhc.teams
  ADD COLUMN survival_points integer,
  ADD CONSTRAINT teams_survival_points_check CHECK (survival_points >= 0);
COMMENT ON COLUMN uhc.teams.survival_points IS 'Survival points of the team itself; NULL = the sum of its players'' points';
