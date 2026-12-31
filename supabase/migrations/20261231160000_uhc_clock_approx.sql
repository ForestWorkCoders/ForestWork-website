-- A match time known only roughly, shown as "~43 min". uhc.events_json sends the column through to_jsonb.
ALTER TABLE uhc.events
  ADD COLUMN clock_approx boolean NOT NULL DEFAULT false,
  ADD CONSTRAINT events_clock_approx_check CHECK (NOT clock_approx OR clock_s IS NOT NULL);
COMMENT ON COLUMN uhc.events.clock_approx IS 'clock_s is only a rough time';
