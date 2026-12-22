# Database schema

The production database had no schema in git until now. `migrations/20261122000000_baseline.sql` is the starting point. It holds the structure of the six schemas the site and bot use (`public`, `mahjong`, `ctf`, `trpg`, `smp`, `plazmaburst`), built from the production catalog. It contains tables, constraints, indexes, sequences, types, functions, views, the trigger, RLS, policies, comments, grants and default privileges.

It does **not** contain data, sequence positions, cron jobs, or the schemas Supabase manages itself (`auth`, `storage`, `extensions`, `vault`, …).

## Files

| File | What it is |
| --- | --- |
| `migrations/20261122000000_baseline.sql` | The baseline. Loads into an empty Postgres 17 database. |
| `scripts/generate-baseline.sql` | A read-only query that rebuilds the baseline from the catalog as one text value. |
| `scripts/fingerprint.sql` | A read-only query that returns one row per object: its kind, its name and an md5 of its definition (grantors are left out). Run it on two databases and compare to prove they match. |

## Rules from here on

- Every schema change is a new file in `migrations/` named `<UTC yyyymmddhhmmss>_<what>.sql`, merged with the code that needs it.
- The baseline was **not** applied by the Supabase CLI, so production's migration history doesn't know about it. Before you link the CLI and run `supabase db push` against production, mark the baseline as applied once: `supabase migration repair --status applied 20261122000000`. Otherwise the CLI tries to create everything again. That fails on the first existing table and is rolled back, but nothing new is applied either.

## Loading it locally

The baseline grants to Supabase's roles, so create them first:

```sh
docker run -d --name fw-db -e POSTGRES_HOST_AUTH_METHOD=trust postgres:17-alpine
docker exec fw-db psql -U postgres -c "create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls; create role supabase_admin superuser nologin;"
docker cp supabase/migrations/20261122000000_baseline.sql fw-db:/baseline.sql
docker exec fw-db psql -U postgres -v ON_ERROR_STOP=1 -f /baseline.sql
```

On Git Bash, set `MSYS_NO_PATHCONV=1` so `/baseline.sql` isn't rewritten to a Windows path.

## Seed data (local stack only)

`pnpm db:reset` (and the first `pnpm db:start`) runs `seed.sql` and then `seed/*.sql` after the migrations. `seed.sql` pauses the `fw-sync-*` cron jobs and never creates the Vault secrets `cron_secret` or `cron_site_url`. Since #446 the site URL that `cron_jobs.call_sync` calls is the Vault secret `cron_site_url` (production has it, set by the migration `20261222100000_cron_site_url.sql`): a local stack has none, so even if someone adds a `cron_secret` there, nothing is sent (a WARNING is logged). To try the jobs locally, add `cron_site_url` pointing at a local server yourself. `seed/` holds invented data for the e2e suite: members (Discord IDs `9000000000000000NN`), 41 mahjong tournaments with one fully seeded (the id six specs hard-code), a PB2 tournament with teams and a bracket, and three CTF challenges with flag hashes of made-up flags. Every insert names its columns, so a new nullable column does not break it. `tests/seedData.test.ts` fails if a seed holds a Discord ID outside that range, a flag-style string, or a hash that is not one of the made-up flags' hashes.

## Cards (dashboard how-to)

Cards are managed in the Supabase dashboard. There is no admin page. Migration `20261222110000_member_cards.sql` creates the tables and the public bucket `cards`.

1. **Upload the art** to Storage, bucket `cards`: one 600x1050 PNG, WebP or JPEG, ideally under 1 MB (the bucket refuses files over 2 MB). Use a plain file name such as `gamescom-2026.png`: ASCII letters, digits and `. _ / -` only, no `..` (the database refuses anything else). The site makes the 300x525 thumbnails itself.
2. **Add the card** (SQL editor). `id` is a lower-case slug, `image_path` is the file name from step 1. A `souvenir` has a `fixed_finish`; an `upgradable` card must not have one. Lower `sort_order` shows first.

   ```sql
   insert into public.cards (id, title, kind, image_path, fixed_finish, sort_order)
   values ('gamescom-2026', 'Gamescom 2026', 'souvenir', 'gamescom-2026.png', 'gold', 10),
          ('poal', 'Poal', 'upgradable', 'poal.png', null, 20);
   ```
3. **Give a card to a member**: one row per copy. A souvenir must use its `fixed_finish` (anything else is refused).

   ```sql
   insert into public.card_awards (discord_id, card_id, finish, reason)
   values (123456789012345678, 'poal', 'plain', 'Won the October tournament');
   ```
4. **Upgrade a copy**: change its finish.

   ```sql
   update public.card_awards set finish = 'holo' where id = 42;
   ```
5. **Replace the art**: upload the new file under the same name (overwrite), then touch the card so the thumbnail address changes: `update public.cards set title = title where id = 'poal';` (any update sets `updated_at`).

Finishes, worst to best: `plain` (1), `holo` (2), `reverse` (3), `rainbow` (4), `gold` (5). The ranks live in `public.card_finishes`. A member's tile shows the best finish they own, with the number of copies.

The art address is one config value: `NUXT_CARDS_BASE_URL` (default: the `cards` bucket of the Supabase project). To move the art to another host, copy the files and set that value. Locally the bucket comes from `[storage.buckets.cards]` in `config.toml`.

## Regenerating

1. Run `scripts/generate-baseline.sql` on production (read-only) and save the `baseline` value.
2. **Hand patch:** `plazmaburst.team_members` was renamed from `players`, and its identity sequence kept the old name. The generator doesn't emit sequence names, so change that table's `id` column to:
   `id bigint GENERATED BY DEFAULT AS IDENTITY (SEQUENCE NAME plazmaburst.players_id_seq) NOT NULL`
3. Load it locally (see above), run `scripts/fingerprint.sql` on both databases and compare. Every row must match.

## Verified

On 2026-11-22 the baseline loaded cleanly into Postgres 17. All 402 of 402 objects matched production:

| Kind | Count |
| --- | --- |
| Tables | 38 |
| Constraints | 91 |
| Indexes | 77 |
| Sequences | 13 |
| Functions | 18 |
| Views | 6 |
| Types | 6 |
| Trigger | 1 |
| Policies | 23 |
| Comments | 30 |
| Table, view and sequence grants | 57 |
| Function grants | 18 |
| Schema grants | 6 |
| Default privileges | 18 |
