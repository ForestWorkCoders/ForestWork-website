-- The Minecraft world seed of a tournament. Text: a seed is 64-bit and a JavaScript number cannot hold it.
-- public.uhc_tournament() sends the column through to_jsonb.
ALTER TABLE uhc.tournaments
  ADD COLUMN map_seed text,
  ADD CONSTRAINT tournaments_map_seed_check CHECK (map_seed ~ '^-?[0-9]+$');
COMMENT ON COLUMN uhc.tournaments.map_seed IS 'Minecraft world seed, as digits';
