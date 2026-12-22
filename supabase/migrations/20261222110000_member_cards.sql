-- #467 (WL37a): member cards. Art lives in the public storage bucket `cards`; the database holds what a member owns.
--
-- Model:
--   card_finishes : the five tiers and their order (rank). The order lives only here: "best finish" = max(rank).
--   cards         : one row per card design. kind 'souvenir' has one fixed finish; 'upgradable' does not.
--   card_awards   : one row = one owned copy. Upgrading a copy is an UPDATE of its finish; there is no history table.
--
-- Server-only like member_xp_awards: RLS on, nothing for anon/authenticated. The site reads through
-- /api/members/:id/cards (service role) and public.member_cards(); the art is served from the public bucket.
-- Souvenir awards must carry the card's fixed_finish: a trigger enforces it, so a dashboard typo fails loudly.
-- Admin path = Supabase dashboard (see supabase/README.md, "Cards").
--
-- Local stack: the `storage` tables are created by the storage service after migrations run, so the bucket insert is
-- skipped when they are absent and the local bucket comes from [storage.buckets.cards] in supabase/config.toml.
--
-- ROLLBACK (nothing else depends on these objects):
--   DROP FUNCTION public.member_cards(bigint);
--   DROP TABLE public.card_awards;    -- also drops its trigger and its id sequence card_awards_id_seq
--   DROP FUNCTION public.card_awards_check_finish();
--   DROP TABLE public.cards;          -- also drops its trigger
--   DROP FUNCTION public.cards_touch_updated_at();
--   DROP TABLE public.card_finishes;
--   Then delete the bucket's files (dashboard, or storage API: a bucket with objects cannot be dropped), then
--   DELETE FROM storage.buckets WHERE id = 'cards';

BEGIN;

-- 1. Tiers: the one source of truth for their order ----------------------------------------------
CREATE TABLE public.card_finishes (
  id text PRIMARY KEY,
  rank integer NOT NULL UNIQUE
);
COMMENT ON TABLE public.card_finishes IS 'Card finish tiers. A higher rank is a better finish. The app never hard-codes the order.';

INSERT INTO public.card_finishes (id, rank)
VALUES ('plain', 1), ('holo', 2), ('reverse', 3), ('rainbow', 4), ('gold', 5);

-- 2. Cards ----------------------------------------------------------------------------------------
CREATE TABLE public.cards (
  id text PRIMARY KEY CHECK (id ~ '^[a-z0-9][a-z0-9-]{0,63}$'),
  title text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('souvenir', 'upgradable')),
  image_path text NOT NULL,
  fixed_finish text REFERENCES public.card_finishes (id),
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT cards_image_path_safe CHECK (image_path ~ '^[A-Za-z0-9][A-Za-z0-9._/-]*$' AND image_path !~ '(^|/)\.\.(/|$)'),
  CONSTRAINT cards_souvenir_has_fixed_finish CHECK ((kind = 'souvenir') = (fixed_finish IS NOT NULL))
);
COMMENT ON TABLE public.cards IS 'One row per card design. Art = file image_path in the public bucket "cards" (600x1050).';
COMMENT ON COLUMN public.cards.id IS 'Slug, e.g. gamescom-2026. Used in the thumbnail URL.';
COMMENT ON COLUMN public.cards.image_path IS 'File name in the public bucket "cards": ASCII letters, digits and . _ / - only, no ".." segment (it becomes part of a fetch URL)';
COMMENT ON COLUMN public.cards.fixed_finish IS 'Souvenir only: the finish every copy has. Null for upgradable';
COMMENT ON COLUMN public.cards.updated_at IS 'Changes on every UPDATE; it is the thumbnail cache key, so bump it when the art is replaced';

CREATE FUNCTION public.cards_touch_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER cards_touch_updated_at
  BEFORE UPDATE ON public.cards
  FOR EACH ROW EXECUTE FUNCTION public.cards_touch_updated_at();

-- 3. Awards: one row per owned copy ------------------------------------------------------------------
CREATE TABLE public.card_awards (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  discord_id bigint NOT NULL REFERENCES public.discord_users (discord_id),
  card_id text NOT NULL REFERENCES public.cards (id),
  finish text NOT NULL REFERENCES public.card_finishes (id),
  reason text,
  awarded_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE public.card_awards IS 'One row per owned copy of a card. Upgrade = UPDATE finish. A souvenir copy must carry the card''s fixed_finish.';
COMMENT ON COLUMN public.card_awards.reason IS 'Short human-readable text';

CREATE INDEX card_awards_discord_id_idx ON public.card_awards (discord_id);
CREATE INDEX card_awards_card_id_idx ON public.card_awards (card_id);

CREATE FUNCTION public.card_awards_check_finish()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.cards c WHERE c.id = NEW.card_id AND c.fixed_finish IS NOT NULL AND c.fixed_finish <> NEW.finish) THEN
    RAISE EXCEPTION 'card % is a souvenir: its awards must use its fixed_finish', NEW.card_id;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER card_awards_check_finish
  BEFORE INSERT OR UPDATE OF card_id, finish ON public.card_awards
  FOR EACH ROW EXECUTE FUNCTION public.card_awards_check_finish();

-- 4. What a member owns: one row per owned card, at its best finish, with the number of copies -----------
-- Souvenirs first, then sort_order, then id. Unowned cards never appear.
CREATE FUNCTION public.member_cards(p_discord_id bigint)
RETURNS TABLE (id text, title text, kind text, image_path text, sort_order integer, updated_at timestamptz, finish text, copies integer)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT c.id, c.title, c.kind, c.image_path, c.sort_order, c.updated_at,
         (array_agg(a.finish ORDER BY f.rank DESC))[1],
         count(*)::integer
  FROM public.card_awards a
  JOIN public.cards c ON c.id = a.card_id
  JOIN public.card_finishes f ON f.id = a.finish
  WHERE a.discord_id = p_discord_id
  GROUP BY c.id
  ORDER BY (c.kind = 'upgradable'), c.sort_order, c.id;
$$;
COMMENT ON FUNCTION public.member_cards(bigint) IS 'A member''s owned cards at their best finish, with copy counts. Souvenirs first, then sort_order, then id.';

-- Server-only, like member_profiles: RLS on, no policy, nothing for anon/authenticated
ALTER TABLE public.card_finishes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cards ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.card_awards ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.card_finishes, public.cards, public.card_awards FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.card_finishes, public.cards, public.card_awards TO service_role;
REVOKE ALL ON SEQUENCE public.card_awards_id_seq FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SEQUENCE public.card_awards_id_seq TO service_role; -- inserts call nextval
REVOKE ALL ON FUNCTION public.cards_touch_updated_at() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.card_awards_check_finish() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.member_cards(bigint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.member_cards(bigint) TO service_role;

-- 5. Public bucket for the art (600x1050, under ~1 MB each) --------------------------------------------
DO $$
BEGIN
  IF to_regclass('storage.buckets') IS NOT NULL THEN
    INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    VALUES ('cards', 'cards', true, 2097152, ARRAY['image/png', 'image/webp', 'image/jpeg'])
    ON CONFLICT (id) DO NOTHING;
  END IF;
END $$;

-- 6. Checks: any failure rolls the whole migration back ---------------------------------------------------
DO $$
BEGIN
  IF (SELECT count(*) FROM public.card_finishes) <> 5 THEN
    RAISE EXCEPTION 'card_finishes should hold 5 tiers';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.cards'::regclass AND conname = 'cards_image_path_safe') THEN
    RAISE EXCEPTION 'cards_image_path_safe missing';
  END IF;
  IF has_table_privilege('anon', 'public.cards', 'SELECT') OR has_table_privilege('authenticated', 'public.cards', 'SELECT')
     OR has_table_privilege('anon', 'public.card_awards', 'SELECT') OR has_table_privilege('authenticated', 'public.card_awards', 'SELECT')
     OR has_table_privilege('anon', 'public.card_finishes', 'SELECT') OR has_table_privilege('authenticated', 'public.card_finishes', 'SELECT') THEN
    RAISE EXCEPTION 'card tables readable by anon/authenticated';
  END IF;
  IF has_sequence_privilege('anon', 'public.card_awards_id_seq', 'USAGE') OR has_sequence_privilege('authenticated', 'public.card_awards_id_seq', 'USAGE')
     OR NOT has_sequence_privilege('service_role', 'public.card_awards_id_seq', 'USAGE') THEN
    RAISE EXCEPTION 'card_awards_id_seq privileges wrong';
  END IF;
  IF has_function_privilege('anon', 'public.member_cards(bigint)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.member_cards(bigint)', 'EXECUTE')
     OR NOT has_function_privilege('service_role', 'public.member_cards(bigint)', 'EXECUTE') THEN
    RAISE EXCEPTION 'member_cards() privileges wrong';
  END IF;
  IF to_regclass('storage.buckets') IS NOT NULL AND NOT EXISTS (SELECT 1 FROM storage.buckets WHERE id = 'cards' AND public) THEN
    RAISE EXCEPTION 'public bucket cards missing';
  END IF;
END $$;

COMMIT;
