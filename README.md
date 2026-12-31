# 林間小鎮 · ForestWork

The website of the ForestWork community: tournament pages and player stats for Mahjong Soul (雀魂) and Plazma Burst 2, Gartic Phone (林間靈魂繪師) replays, the Minecraft SMP, a CTF, community tools, and the brand centre. The ForestWork Discord bot is served from the same app.

Live site: <https://forestwork.vercel.app>

[![E2E regression (nightly, production)](https://github.com/ForestWorkCoders/ForestWork-website/actions/workflows/e2e.yml/badge.svg?event=schedule)](https://github.com/ForestWorkCoders/ForestWork-website/actions/workflows/e2e.yml)

## Tech stack

| Part | What |
|---|---|
| Framework | [Nuxt 4](https://nuxt.com) with [Nuxt UI v4](https://ui.nuxt.com) and Tailwind CSS |
| Charts | ECharts (`vue-echarts`) |
| Database | Supabase (Postgres). Schemas: `public`, `mahjong`, `plazmaburst`, `trpg`, `ctf` |
| Hosting | Vercel: serverless functions, Blob storage, a daily cron, Analytics and Speed Insights |
| Discord bot | HTTP interactions endpoint in `server/api/discord/`, commands in `server/discord/` |

## Folder map

```text
app/
  pages/        site pages: games/{mahjongsoul,plazmaburst,garticphone,minecraftsmp,ctf}, activities/, tools/, brand/
  components/   page parts, grouped by game (mahjong/, pb2/, …) and base/ for shared ones
  composables/  shared logic
  utils/        auto-imported helpers and constants (e.g. links.ts)
  types/        generated Supabase types (pnpm update:database)
server/
  api/          API routes: auth, mahjong, plazmaburst, ctf, giveaway, activities, cron, discord
  discord/      bot commands and helpers
  routes/       non-/api server routes
public/
  brand/        logos and wordmarks (see /brand on the site)
  data/         Gartic Phone sessions (index.json + one file per round)
scripts/        one-off and maintenance scripts (see below)
```

## Running it locally

Needs Node.js 24 (`engines` in `package.json`; the scripts load `.ts` files directly) and pnpm (the version is pinned in `package.json` under `packageManager`).

```bash
pnpm install
```

Create a `.env` file in the repo root. **Never commit it.** The app and the scripts read these variables:

| Variable | Used for |
|---|---|
| `SUPABASE_URL`, `SUPABASE_KEY` | Supabase client (`@nuxtjs/supabase`) |
| `SUPABASE_ANON_KEY` | fallback key for `gartic:sync` and `mahjong:recalculate` |
| `SUPABASE_SERVICE_ROLE_KEY` | server-side writes (keep it out of anything sent to the browser) |
| `SESSION_SECRET` | signs the login session cookie |
| `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET`, `DISCORD_REDIRECT_URI` | Discord login |
| `DISCORD_APPLICATION_ID`, `DISCORD_PUBLIC_KEY`, `DISCORD_BOT_TOKEN`, `DISCORD_GUILD_ID`, `DISCORD_OWNER_ID` | Discord bot |
| `CURSE_TRACK_CHANNEL_ID` | channel the curse counter syncs from |
| `CRON_SECRET` | the cron route refuses calls without it |
| `BLOB_READ_WRITE_TOKEN` | Vercel Blob uploads |
| `BASE_URL` | site that `url:redirects` checks (default: the live site) |

Then:

```bash
pnpm dev
```

The site runs on <http://localhost:3000>. Vercel-only parts (`/_vercel/…` analytics scripts, the cron) don't run locally.

## Local database

A throwaway copy of the database for tests and for trying a migration. It is Postgres, PostgREST and the API gateway in Docker (Docker must be running). Auth, Realtime, Storage, Edge Functions and Studio are off because the site does not use them. It is built only from `supabase/migrations/`, never connects to production, and does not read your `.env`.

```bash
pnpm db:start   # first run pulls the images; applies the migrations, then supabase/seed.sql
pnpm db:reset   # drop and rebuild it from the migrations (also runs seed.sql)
pnpm db:stop    # stop it and delete its volumes
```

The API is on <http://127.0.0.1:54421> and the database on port 54422 (the shadow database uses 54420). The project id and these ports are fixed in `supabase/config.toml`, so only one local stack runs at a time. Stop it with `pnpm db:stop` when you are done.

**Network exposure.** Supabase CLI 3.6.0 has no bind option: ports 54420–54422 listen on every network interface, not only on this machine. The database superuser password (`postgres`) and the local API keys are public defaults. Use the stack only on a trusted network. To block other machines, add a firewall rule once (admin PowerShell, Windows):

```powershell
New-NetFirewallRule -DisplayName "ForestWork local Supabase (block inbound)" -Direction Inbound -Protocol TCP -LocalPort 54420-54422 -Action Block
```

**Local safety.** `supabase/roles.sql` runs before the migrations and sets up what they assume (a role grant, `pg_cron`, `pg_net`). `supabase/seed.sql` runs after them and pauses the four `fw-sync-*` cron jobs. The Vault stays empty, so the database cannot call the live site. Never add a `cron_secret` to it.

**Run the e2e suite against it.** `pnpm e2e:local` starts the stack if it is down, builds the site with the local Supabase URL and key, starts the built server on a free port, runs the whole suite (desktop and phone) against it, stops the server, and prints how long it took. It exits with Playwright's code. Extra arguments go to Playwright (`pnpm e2e:local --project=desktop -g PB-12`). If the stack is already up it is first reset to the migrations and seed (`pnpm db:reset`), because the write specs change data. The server there answers Discord's guild-member check and Mojang's cape lookups from `scripts/e2e-discord-stub.mjs` and refuses any other Discord or Mojang request. It reads the local keys from the Kong container, never reads `.env`, and refuses to run if your environment holds the production project ref, a `supabase.co` URL or a foreign `sb_secret_` key. Needs Docker and the Playwright Chromium. The stack stays up afterwards for the next run; `pnpm db:stop` removes it. Logging in with Discord does not work there (dummy Discord values).

## Scripts

| Command | What it does |
|---|---|
| `pnpm dev` / `pnpm build` / `pnpm preview` | Nuxt dev server, production build, preview of the build |
| `pnpm lint` / `pnpm typecheck` | ESLint (with size limits, see below), `nuxt typecheck` |
| `pnpm test` | unit and SQL tests (see "Tests") |
| `pnpm db:start` / `db:reset` / `db:stop` | local database (see above) |
| `pnpm e2e:local` | the full e2e suite against the local database and a local build (see above) |
| `pnpm update:database` | regenerates `app/types/database.types.ts` from Supabase |
| `pnpm discord:register-commands` | registers the bot's slash commands with Discord |
| `pnpm gartic:split` / `pnpm gartic:sync` | splits a Gartic Phone album into session files / syncs the manifest |
| `pnpm ctf:hash` | hashes a CTF flag for storage |
| `pnpm mahjong:recalculate` | recalculates the Mahjong MR values in Supabase |
| `pnpm url:redirects` | checks that the old URLs still redirect correctly |

Scripts that take `--env-file=.env` talk to the real services. Run them only when you mean to.

**Size limits.** `pnpm lint` fails on nesting deeper than 3, complexity over 10, more than 4 parameters, or a function over 40 lines (blank and comment lines excluded; the line limit does not apply to `e2e/**/*.spec.ts` and `tests/**/*.test.ts`). Breaches that predate the limits are counted per file and rule in `eslint-suppressions.json`. After fixing one, lint fails until you run `pnpm lint --prune-suppressions`. A renamed or moved file loses its record: re-record it, then prune. The command below is only for renamed or moved files; recording a new breach needs EaglePB2's OK.

```bash
pnpm exec eslint path/to/new-name.ts --suppress-rule max-depth --suppress-rule complexity --suppress-rule max-params --suppress-rule max-lines-per-function
pnpm lint --prune-suppressions
```

CI (`.github/workflows/ci.yml`) runs `pnpm lint`, `pnpm typecheck`, `pnpm test` and `pnpm build`.

## Tests

`pnpm test` runs the unit tests and the SQL tests in `tests/`. The SQL ones need the local stack (`pnpm db:start`) and are skipped when it is down, as in the `ci` job; on the release PR they also run, in job `e2e-shard`. `REQUIRE_DB=1` makes that a failure instead. In PowerShell (the variable stays set in that session):

```powershell
$env:REQUIRE_DB=1; pnpm test
```

`e2e/` is a read-only Playwright regression suite: it opens pages and calls public endpoints, and never writes. The one exception is the `e2e/*.write.spec.ts` files (CTF submit, profile edit, activity submit, the test sign-in): they write to the throwaway local database, run only through `pnpm e2e:local` (desktop project, never `@smoke`, never against a deployed URL; they refuse otherwise) and sign in with a cookie minted by `e2e/session.ts`. It runs in Chromium as a `desktop` and a `phone` project. The cases are listed in [`e2e/TEST-CASES.md`](e2e/TEST-CASES.md); every automated test is listed in [`e2e/TEST-LIST.md`](e2e/TEST-LIST.md), which `node scripts/test-list.mjs` generates. Known bugs are `test.fixme`, shown as "skipped" until fixed.

```bash
pnpm exec playwright install chromium                 # once
BASE_URL=https://forestwork.vercel.app pnpm e2e       # against production
pnpm e2e -g PB-12                                     # one case, by its ID
pnpm e2e --project=desktop --grep @smoke              # only the smoke set (what nightly and post-deploy CI run)
```

A local run writes to its own `test-results/run-*/` folder, so parallel runs keep their own files (CI writes to `test-results/`). Old folders stay until you delete `test-results/`; do that only while no run is active.

Without `BASE_URL` it tests <http://localhost:3000>, so start `pnpm dev` first. The dev server reads production data through `.env`. The suite only reads, but be aware of it.

### Smoke set and the cost of a run

A full run (desktop and phone) costs roughly **20,000 Vercel CDN requests**, a big slice of the Hobby plan's monthly allowance (at 100% Vercel can pause the project). So only the release PR runs everything. Tests tagged `@smoke` (a dozen, in the existing specs: `test('ID title', { tag: '@smoke' }, ...)`) are the cheap "is the site up and reading the database" check: home loads without errors, the Mahjong list, a tournament, a profile page, the CTF terminal and its leaderboard and challenge API, the Skill Test hub, the Gartic Phone list, and the Discord Activity launch (exactly one document load). Add the tag to a test only if it needs one or two page loads.

| Trigger | What runs | Command |
| --- | --- | --- |
| Pull request into `main` (the release PR) | Full suite, both projects, split over two machines, each with a local Supabase stack (job `e2e-shard`; `e2e-local` reports the result; no Vercel requests, no secrets). One machine also runs `pnpm test` with the SQL tests | `pnpm e2e:local` |
| After a Production deploy | Smoke, desktop only | `playwright test --project=desktop --grep @smoke` |
| Nightly, 03:23 UTC | Smoke, desktop only | same |
| Manual (Actions tab, "Run workflow") | `suite` input: `smoke` (default) or `full`; optional `base_url` | as above |

The release PR run is in [`e2e-release.yml`](.github/workflows/e2e-release.yml) (workflow `E2E release`, pull requests only); the deploy, nightly and manual runs are in [`e2e.yml`](.github/workflows/e2e.yml) (workflow `E2E`, the one to pick for "Run workflow").

The deploy, nightly and manual runs test a deployed site; the release PR tests a local build against a throwaway local Supabase stack. None needs Supabase secrets (`scripts/e2e-guard.mjs` fails the PR job if the environment holds production credentials). `e2e-local` is a required check on `main`; the deployed-site runs are informational. Staging merges alone do not run the suite. GitHub only fires the deploy and nightly triggers (and fills the badge) from the workflow file on `main`, so before the next release start it by hand. Each run's job summary shows the suite, the number of tests run, the number of page loads and the number of requests it made to the site (browser requests are an upper bound: route-mocked ones are counted too), and the HTML report is uploaded as an artifact for 14 days (the release PR has two, one per machine). The badge at the top shows the nightly production run. Before launching a manual `full` run against production, remember it is ~20K requests.

## Branches and releases

- `main` is production, and `staging` is the staging deployment.
- Each change goes on its own branch (`fix/…`, `feat/…`) from `staging`. It reaches `staging` through a pull request, merged with a merge commit.
- A release is a pull request from `staging` into `main`, followed by a SemVer tag (`vMAJOR.MINOR.PATCH`).
- Pull requests follow the template: What? / Why? / How? / Testing? / Screenshots (optional) / Anything Else?

## Licence

All rights reserved. See [LICENSE](LICENSE).
