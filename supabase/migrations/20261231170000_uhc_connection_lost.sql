-- A round cut short by a lost connection ends in its own match event.
ALTER TABLE uhc.events
  DROP CONSTRAINT events_type_check,
  ADD CONSTRAINT events_type_check CHECK (type IN ('death', 'border_start', 'mobs_cleared', 'glowing', 'connection_lost'));
