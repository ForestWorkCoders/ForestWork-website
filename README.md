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

## Scripts

| Command | What it does |
|---|---|
| `pnpm dev` / `pnpm build` / `pnpm preview` | Nuxt dev server, production build, preview of the build |
| `pnpm lint` / `pnpm typecheck` | ESLint, `nuxt typecheck` |
| `pnpm update:database` | regenerates `app/types/database.types.ts` from Supabase |
| `pnpm discord:register-commands` | registers the bot's slash commands with Discord |
| `pnpm gartic:split` / `pnpm gartic:sync` | splits a Gartic Phone album into session files / syncs the manifest |
| `pnpm ctf:hash` | hashes a CTF flag for storage |
| `pnpm mahjong:recalculate` | recalculates the Mahjong MR values in Supabase |
| `pnpm url:redirects` | checks that the old URLs still redirect correctly |

Scripts that take `--env-file=.env` talk to the real services. Run them only when you mean to.

## Tests

`e2e/` is a read-only Playwright regression suite: it opens pages and calls public endpoints, and never writes. It runs in Chromium as a `desktop` and a `phone` project. The cases are listed in [`e2e/TEST-CASES.md`](e2e/TEST-CASES.md). Known bugs are `test.fixme`, shown as "skipped" until fixed.

```bash
pnpm exec playwright install chromium                 # once
BASE_URL=https://forestwork.vercel.app pnpm e2e       # against production
pnpm e2e -g PB-12                                     # one case, by its ID
```

Without `BASE_URL` it tests <http://localhost:3000>, so start `pnpm dev` first. The dev server reads production data through `.env`. The suite only reads, but be aware of it.

CI (`.github/workflows/e2e.yml`) runs the suite on pull requests into `main` (the release PR: it waits for the Vercel Preview deployment of the PR head commit, then tests that), after every successful Production deploy, nightly on production, and on demand from the Actions tab (optional `base_url`). It is informational and not a required check. Staging merges alone do not run it. GitHub only fires the deploy and nightly triggers (and fills the badge) from the workflow file on `main`, so before the next release start it by hand. Each run writes a scoreboard to the job summary and uploads the HTML report as an artifact for 14 days. The badge at the top shows the nightly production run.

## Branches and releases

- `main` is production, and `staging` is the staging deployment.
- Each change goes on its own branch (`fix/…`, `feat/…`) from `staging`. It reaches `staging` through a pull request, merged with a merge commit.
- A release is a pull request from `staging` into `main`, followed by a SemVer tag (`vMAJOR.MINOR.PATCH`).
- Pull requests follow the template: What? / Why? / How? / Testing? / Screenshots (optional) / Anything Else?

## Licence

All rights reserved. See [LICENSE](LICENSE).
