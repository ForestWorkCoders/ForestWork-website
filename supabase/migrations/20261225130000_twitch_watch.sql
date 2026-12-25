-- #515 (WL42): linked members earn 林間幣 while they are connected to the chat of a live partner streamer.
--
-- What it adds (the only existing object touched is the reason CHECK of forest_coin_ledger, which is widened):
--   1. twitch_partners: the channels that pay. Rows are data, loaded by hand on prod (nothing real is in this repo).
--   2. twitch_moderator: one row, the Twitch user id of the moderator account that authorized the app
--      (moderator:read:chatters). The id only: no token is stored anywhere.
--   3. twitch_watch_days: per member and Taipei day, the minutes counted (max 30) and the coins already paid.
--   4. twitch_watch_credits: one row per (poll run, member). UNIQUE (run_id, discord_id) is the idempotency guard:
--      a retry, a double cron fire or a parallel call of the same run cannot count a member twice.
--   5. forest_coin_ledger.reason may now be 'twitch_watch'.
--   6. record_twitch_watch(run, minutes, broadcaster, twitch ids): SECURITY DEFINER, service_role only, one transaction.
--
-- All four tables are server-only: RLS on, no policy, nothing for anon/authenticated.
--
-- RULES (the owner's decisions): 0.5 林間幣 per minute, linear; at most 30 minutes (15 林間幣) per member per Taipei day
-- (UTC+8, Asia/Taipei), counted across all partners together; the broadcaster earns nothing on their own channel.
--
-- LEDGER REF: forest_coin_ledger has UNIQUE (reason, ref). A poll run id as the ref would allow ONE credit per run
-- for the whole site, so the ref is the id of the twitch_watch_credits row (run + member), the same shape as
-- streamelements_points.id for the old claim. One source row is booked once; twitch_watch_credits.UNIQUE (run_id, discord_id)
-- makes sure one member has one such row per run.
--
-- record_twitch_watch(p_run_id, p_minutes, p_broadcaster_id, p_twitch_ids) returns one row (members, coins):
--   members = members counted by this call, coins = coins credited by this call.
--   - The caller picks p_run_id: any bigint that is the same for every retry of the same poll (the endpoint uses
--     the 5-minute slot number). All partners of one poll share the run id, so a viewer sitting in two live chats
--     is counted once for that poll: the first call counts them, the later call finds the credit row and skips them.
--   - p_minutes is 1..30 (the poll interval).
--   - Twitch ids that no verified Twitch link points to are ignored; so is p_broadcaster_id.
--   - Members are processed in discord_id order, so parallel runs lock rows in the same order and cannot deadlock.
--   - Credit: minutes = least(30, minutes + p_minutes); coins = floor(minutes * 0.5) - coins_paid. A row with 0 new coins
--     still counts the minutes and writes no ledger row (the ledger forbids delta 0).
--
-- PRE-CHECK (read-only). The first two must return NULL / 0 rows, the third shows the current CHECK, the last must be 0:
--   SELECT to_regclass('public.twitch_partners'), to_regclass('public.twitch_watch_days'),
--          to_regclass('public.twitch_watch_credits'), to_regclass('public.twitch_moderator');       -- all NULL
--   SELECT 1 FROM pg_proc WHERE proname = 'record_twitch_watch';                                      -- 0 rows
--   SELECT pg_get_constraintdef(oid) FROM pg_constraint
--     WHERE conrelid = 'public.forest_coin_ledger'::regclass AND conname = 'forest_coin_ledger_reason_check';
--                                                    -- CHECK ((reason = 'streamelements_claim'::text))
--   SELECT count(*) FROM public.forest_coin_ledger WHERE reason <> 'streamelements_claim';            -- 0
--
-- Needs no data: with no partner row and no moderator the poll endpoint does nothing.
--
-- ROLLBACK (coins already credited stay in member_profiles.forest_coins; the ledger is their only record, export it first:
-- COPY (SELECT * FROM public.forest_coin_ledger WHERE reason = 'twitch_watch') TO STDOUT). Unschedule the cron job first
-- (20261225130100_twitch_watch_schedule.sql), then:
--   DROP FUNCTION public.record_twitch_watch(bigint, integer, text, text[]);
--   DROP TABLE public.twitch_watch_credits, public.twitch_watch_days, public.twitch_moderator, public.twitch_partners;
--   -- only if no twitch_watch ledger row remains (otherwise keep the wider CHECK):
--   ALTER TABLE public.forest_coin_ledger DROP CONSTRAINT forest_coin_ledger_reason_check;
--   ALTER TABLE public.forest_coin_ledger ADD CONSTRAINT forest_coin_ledger_reason_check CHECK (reason IN ('streamelements_claim'));

BEGIN;

CREATE TABLE public.twitch_partners (
  broadcaster_id text PRIMARY KEY CHECK (broadcaster_id ~ '^[0-9]+$'),
  login text NOT NULL CHECK (login = lower(login) AND login <> ''),
  enabled boolean NOT NULL DEFAULT true,
  added_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT twitch_partners_login_unique UNIQUE (login)
);

CREATE TABLE public.twitch_moderator (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  twitch_user_id text NOT NULL CHECK (twitch_user_id ~ '^[0-9]+$'),
  authorized_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.twitch_watch_days (
  discord_id bigint NOT NULL REFERENCES public.member_profiles (discord_id),
  day date NOT NULL,
  minutes integer NOT NULL DEFAULT 0 CHECK (minutes BETWEEN 0 AND 30),
  coins_paid integer NOT NULL DEFAULT 0 CHECK (coins_paid BETWEEN 0 AND 15),
  PRIMARY KEY (discord_id, day)
);

CREATE TABLE public.twitch_watch_credits (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  run_id bigint NOT NULL,
  discord_id bigint NOT NULL REFERENCES public.member_profiles (discord_id),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT twitch_watch_credits_run_member_unique UNIQUE (run_id, discord_id)
);

COMMENT ON TABLE public.twitch_partners IS 'Partner channels whose chat earns 林間幣 while live. Data rows, loaded by hand. Server-only.';
COMMENT ON COLUMN public.twitch_partners.broadcaster_id IS 'Twitch user id of the channel owner (not the login: logins change)';
COMMENT ON COLUMN public.twitch_partners.login IS 'Lowercase Twitch login, for humans and logs';
COMMENT ON TABLE public.twitch_moderator IS 'The moderator account that authorized the app for moderator:read:chatters: its Twitch user id only, never a token. One row. Server-only.';
COMMENT ON TABLE public.twitch_watch_days IS 'Per member and Taipei day: minutes counted (max 30) and coins already paid (max 15). Server-only.';
COMMENT ON TABLE public.twitch_watch_credits IS 'One row per (poll run, member): the idempotency guard, and the source row (id) the twitch_watch ledger entries point to. Server-only.';

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['twitch_partners', 'twitch_moderator', 'twitch_watch_days', 'twitch_watch_credits'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC, anon, authenticated', t);
    EXECUTE format('GRANT ALL ON TABLE public.%I TO service_role', t);
  END LOOP;
END $$;
REVOKE ALL ON SEQUENCE public.twitch_watch_credits_id_seq FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SEQUENCE public.twitch_watch_credits_id_seq TO service_role;

-- The ledger learns one more reason
ALTER TABLE public.forest_coin_ledger DROP CONSTRAINT forest_coin_ledger_reason_check;
ALTER TABLE public.forest_coin_ledger ADD CONSTRAINT forest_coin_ledger_reason_check
  CHECK (reason IN ('streamelements_claim', 'twitch_watch'));
COMMENT ON COLUMN public.forest_coin_ledger.reason IS 'Why: streamelements_claim | twitch_watch (more reasons later, add them to the CHECK)';
COMMENT ON COLUMN public.forest_coin_ledger.ref IS 'The source row for the reason: streamelements_points.id for streamelements_claim, twitch_watch_credits.id for twitch_watch. (reason, ref) is unique: one source row is booked once';

CREATE FUNCTION public.record_twitch_watch(p_run_id bigint, p_minutes integer, p_broadcaster_id text, p_twitch_ids text[])
  RETURNS TABLE (members integer, coins integer)
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path = ''
AS $$
DECLARE
  c_cap constant integer := 30;
  v_day date := (now() AT TIME ZONE 'Asia/Taipei')::date;
  v_member bigint;
  v_credit bigint;
  v_minutes integer;
  v_paid integer;
  v_delta integer;
  v_members integer := 0;
  v_coins integer := 0;
BEGIN
  IF p_minutes IS NULL OR p_minutes NOT BETWEEN 1 AND c_cap THEN
    RAISE EXCEPTION 'p_minutes must be between 1 and %', c_cap;
  END IF;

  FOR v_member IN
    SELECT DISTINCT l.discord_id
      FROM public.member_linked_accounts l
      JOIN public.member_profiles m ON m.discord_id = l.discord_id
     WHERE l.provider = 'twitch' AND l.verified
       AND l.provider_account_id = ANY (COALESCE(p_twitch_ids, ARRAY[]::text[]))
       AND l.provider_account_id IS DISTINCT FROM p_broadcaster_id
     ORDER BY l.discord_id
  LOOP
    -- Once per run and member: a conflicting insert waits for the other transaction, then finds the row and skips
    INSERT INTO public.twitch_watch_credits (run_id, discord_id) VALUES (p_run_id, v_member)
      ON CONFLICT ON CONSTRAINT twitch_watch_credits_run_member_unique DO NOTHING
      RETURNING id INTO v_credit;
    CONTINUE WHEN v_credit IS NULL;

    INSERT INTO public.twitch_watch_days (discord_id, day) VALUES (v_member, v_day) ON CONFLICT DO NOTHING;
    SELECT d.minutes, d.coins_paid INTO v_minutes, v_paid
      FROM public.twitch_watch_days d WHERE d.discord_id = v_member AND d.day = v_day FOR UPDATE;

    v_minutes := least(c_cap, v_minutes + p_minutes);
    v_delta := (v_minutes / 2) - v_paid; -- floor(minutes * 0.5)
    UPDATE public.twitch_watch_days SET minutes = v_minutes, coins_paid = v_paid + v_delta
      WHERE discord_id = v_member AND day = v_day;
    v_members := v_members + 1;

    IF v_delta > 0 THEN
      UPDATE public.member_profiles SET forest_coins = forest_coins + v_delta WHERE discord_id = v_member;
      INSERT INTO public.forest_coin_ledger (discord_id, delta, reason, ref) VALUES (v_member, v_delta, 'twitch_watch', v_credit);
      v_coins := v_coins + v_delta;
    END IF;
  END LOOP;

  RETURN QUERY SELECT v_members, v_coins;
END;
$$;

COMMENT ON FUNCTION public.record_twitch_watch(bigint, integer, text, text[]) IS 'Counts p_minutes of presence for the members linked to the given Twitch ids (not the broadcaster), once per run and member, 30 minutes a Taipei day max, and credits floor(minutes*0.5) minus what was paid that day, with a twitch_watch ledger row. Returns (members counted, coins credited) for this call. service_role only.';

REVOKE ALL ON FUNCTION public.record_twitch_watch(bigint, integer, text, text[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_twitch_watch(bigint, integer, text, text[]) TO service_role;

-- Checks: any failure rolls the whole migration back
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['twitch_partners', 'twitch_moderator', 'twitch_watch_days', 'twitch_watch_credits'] LOOP
    IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = ('public.' || t)::regclass) THEN
      RAISE EXCEPTION '% must have RLS on', t;
    END IF;
    IF has_table_privilege('anon', 'public.' || t, 'SELECT') OR has_table_privilege('authenticated', 'public.' || t, 'SELECT') THEN
      RAISE EXCEPTION '% must not be readable by anon/authenticated', t;
    END IF;
  END LOOP;
  IF has_function_privilege('anon', 'public.record_twitch_watch(bigint,integer,text,text[])', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.record_twitch_watch(bigint,integer,text,text[])', 'EXECUTE') THEN
    RAISE EXCEPTION 'record_twitch_watch must not be executable by anon/authenticated';
  END IF;
END $$;

COMMIT;
