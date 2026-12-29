-- joined_at may be unknown: rows made by login or the activities API for people the member sync never saw in the server
-- used to get DEFAULT now(), which read as a real join date. The hourly sync writes the real date for members.
ALTER TABLE public.discord_users
  ALTER COLUMN joined_at DROP NOT NULL,
  ALTER COLUMN joined_at DROP DEFAULT;

COMMENT ON COLUMN public.discord_users.joined_at IS 'Latest date the user joined the ForestWork server; NULL = never seen in the server, or join date unknown';
