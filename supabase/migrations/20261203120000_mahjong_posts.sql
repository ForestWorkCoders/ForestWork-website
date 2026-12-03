-- Notices for the tournament pages (penalty notices, reports, news).
--
-- The row holds the metadata; the text itself is a Markdown file in storage
-- (content_url), like tournaments.content_url.
--
-- The table is server-only. The site reads it through the service role
-- (server/api/mahjong/tournaments/[id]/posts.get.ts), so anon and authenticated
-- get no privilege at all, stricter than the SELECT-only default of the mahjong
-- schema. Row-level security is on with no policy as a second lock.

CREATE TABLE mahjong.posts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- NULL = not tied to a tournament
  tournament_id uuid REFERENCES mahjong.tournaments(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('penalty', 'report', 'news')),
  published_on date NOT NULL,
  title text NOT NULL,
  content_url text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX posts_tournament_id_published_on_idx ON mahjong.posts (tournament_id, published_on);

COMMENT ON TABLE mahjong.posts IS
  'Tournament notices (penalty, report, news). Markdown lives at content_url. Server-only: read through the service role, no API-role grants.';

ALTER TABLE mahjong.posts ENABLE ROW LEVEL SECURITY;

-- The schema's default privileges gave anon and authenticated SELECT on this new
-- table; take everything back and state the service role's access explicitly.
REVOKE ALL ON mahjong.posts FROM anon, authenticated;
GRANT ALL ON mahjong.posts TO service_role;

-- Fail the migration if the table is not locked the way this file says.
DO $$
BEGIN
  IF has_table_privilege('anon', 'mahjong.posts', 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER, MAINTAIN')
     OR has_table_privilege('authenticated', 'mahjong.posts', 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER, MAINTAIN') THEN
    RAISE EXCEPTION 'API roles still have a privilege on mahjong.posts';
  END IF;
  IF NOT has_table_privilege('service_role', 'mahjong.posts', 'SELECT') THEN
    RAISE EXCEPTION 'service_role cannot read mahjong.posts';
  END IF;
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'mahjong.posts'::regclass) THEN
    RAISE EXCEPTION 'row-level security is off on mahjong.posts';
  END IF;
END $$;
