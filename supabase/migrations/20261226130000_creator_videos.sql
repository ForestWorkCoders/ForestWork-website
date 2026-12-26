-- #500, item 3: each linked channel's video list, stored by the daily creator activity job for "recent streams".
--
-- One row per provider video. listed = false once the video is no longer in the provider's answer (deleted or expired).
-- Rows belong to the linked ACCOUNT: unlinking deletes them (FK cascade), switching to another account deletes the old
-- account's rows (trigger), and a job that saves after either gets 23503, so nothing is ever attached to the new account.
-- ON UPDATE stays NO ACTION on purpose: a cascade would hand the old account's videos to the new one.
--
-- LOCK ORDER: every path that touches both tables locks the member_linked_accounts row before any creator_videos row.
-- Unlink and switch do so by nature. The job's upsert would not (the foreign key is checked after the statement has
-- already locked the stored rows: deadlock), so a BEFORE INSERT trigger takes FOR KEY SHARE on the link row first. It fires
-- for every proposed row, conflicting ones too, before the conflict check. No link row = no lock, and the FK raises 23503.
--
-- Additive (new table, one trigger on it and one on member_linked_accounts). Server-only: RLS on, no policy, nothing for
-- anon/authenticated.
--
-- DEPLOY: apply BEFORE the merge / the app version that ships with it. While the table is missing that app shows the
-- channel cards without videos and the job counts every list as failed. Old code ignores the table: applying early is safe.
--
-- PRE-CHECK (read-only; must return NULL and 0 rows):
--   SELECT to_regclass('public.creator_videos');
--   SELECT tgname FROM pg_trigger WHERE tgname IN ('member_linked_accounts_drop_old_videos', 'creator_videos_lock_account');
--
-- ROLLBACK (roll the app back first; the daily job fills the table again, only videos Twitch has since dropped are lost):
--   DROP TRIGGER member_linked_accounts_drop_old_videos ON public.member_linked_accounts;
--   DROP FUNCTION public.drop_old_creator_videos();
--   DROP TABLE public.creator_videos;   -- takes creator_videos_lock_account with it
--   DROP FUNCTION public.lock_creator_video_account();

BEGIN;

CREATE TABLE public.creator_videos (
  provider text NOT NULL CHECK (provider IN ('twitch', 'youtube')),
  provider_account_id text NOT NULL,
  video_id text NOT NULL,
  title text NOT NULL,
  started_at timestamptz NOT NULL,
  duration_seconds int NOT NULL,
  kind text NOT NULL CHECK (kind IN ('archive', 'upload')),
  thumbnail_url text,
  listed boolean NOT NULL DEFAULT true,
  PRIMARY KEY (provider, video_id),
  CONSTRAINT creator_videos_account_fk FOREIGN KEY (provider, provider_account_id)
    REFERENCES public.member_linked_accounts (provider, provider_account_id) ON DELETE CASCADE ON UPDATE NO ACTION
);

CREATE INDEX creator_videos_account_idx ON public.creator_videos (provider, provider_account_id, started_at DESC);

COMMENT ON TABLE public.creator_videos IS 'Videos of a linked channel, as last seen by the daily creator activity job. Server-only.';
COMMENT ON COLUMN public.creator_videos.provider IS 'twitch | youtube';
COMMENT ON COLUMN public.creator_videos.provider_account_id IS 'The provider''s own account id, as in member_linked_accounts';
COMMENT ON COLUMN public.creator_videos.video_id IS 'The provider''s own video id';
COMMENT ON COLUMN public.creator_videos.title IS 'Title as the provider sends it';
COMMENT ON COLUMN public.creator_videos.started_at IS 'When the stream or upload was created';
COMMENT ON COLUMN public.creator_videos.duration_seconds IS 'Length in seconds; 0 = unknown';
COMMENT ON COLUMN public.creator_videos.kind IS 'archive (past stream) | upload';
COMMENT ON COLUMN public.creator_videos.thumbnail_url IS 'Provider thumbnail at 320x180; NULL = none';
COMMENT ON COLUMN public.creator_videos.listed IS 'false = no longer in the provider''s answer; not shown';

CREATE FUNCTION public.drop_old_creator_videos() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  DELETE FROM public.creator_videos WHERE provider = OLD.provider AND provider_account_id = OLD.provider_account_id;
  RETURN NEW;
END $$;

REVOKE ALL ON FUNCTION public.drop_old_creator_videos() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER member_linked_accounts_drop_old_videos
  BEFORE UPDATE OF provider, provider_account_id ON public.member_linked_accounts
  FOR EACH ROW
  WHEN (OLD.provider IS DISTINCT FROM NEW.provider OR OLD.provider_account_id IS DISTINCT FROM NEW.provider_account_id)
  EXECUTE FUNCTION public.drop_old_creator_videos();

CREATE FUNCTION public.lock_creator_video_account() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  PERFORM 1 FROM public.member_linked_accounts
   WHERE provider = NEW.provider AND provider_account_id = NEW.provider_account_id
     FOR KEY SHARE;
  RETURN NEW;
END $$;

REVOKE ALL ON FUNCTION public.lock_creator_video_account() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER creator_videos_lock_account
  BEFORE INSERT ON public.creator_videos
  FOR EACH ROW EXECUTE FUNCTION public.lock_creator_video_account();

ALTER TABLE public.creator_videos ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.creator_videos FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.creator_videos TO service_role;

-- Checks: any failure rolls the whole migration back
DO $$
BEGIN
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.creator_videos'::regclass) THEN
    RAISE EXCEPTION 'creator_videos must have RLS on';
  END IF;
  IF has_table_privilege('anon', 'public.creator_videos', 'SELECT, INSERT, UPDATE, DELETE')
     OR has_table_privilege('authenticated', 'public.creator_videos', 'SELECT, INSERT, UPDATE, DELETE') THEN
    RAISE EXCEPTION 'creator_videos must not be accessible to anon/authenticated';
  END IF;
  IF NOT has_table_privilege('service_role', 'public.creator_videos', 'SELECT, INSERT, UPDATE, DELETE') THEN
    RAISE EXCEPTION 'creator_videos must be writable by service_role';
  END IF;
END $$;

COMMIT;
