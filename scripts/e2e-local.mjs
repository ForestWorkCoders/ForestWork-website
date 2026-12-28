// pnpm e2e:local [playwright args...]   (--serve: no playwright; the same stack, build and server on port 3100 until Ctrl+C)
// Runs the e2e suite against a throwaway local Supabase stack and a local production build.
// Never touches production: it refuses to start if the environment looks like it, and never reads .env.
//
//   1. start the local stack if it is not running (pnpm db:start), or reset it to the migrations + seed if it already runs
//      (the write specs change data, so every run starts from the same database); read its keys
//   2. nuxt build with the local URL and publishable key (read at BUILD time)
//   3. start .output/server/index.mjs on a free port with the runtime env it needs
//   4. wait until it answers, run playwright with BASE_URL pointing at it (extra args are passed through)
//   5. stop the server whatever happens, print the elapsed time, exit with Playwright's code
import { spawn, spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { createServer } from 'node:net'
import { createRequire } from 'node:module'
import { findViolations } from './e2e-guard.mjs'

const require = createRequire(import.meta.url)
const API_URL = 'http://127.0.0.1:54421' // fixed in supabase/config.toml
const KONG = 'supabase_kong_forestwork' // container name = supabase_kong_<project_id>
const started = Date.now()
const secs = t => `${((Date.now() - t) / 1000).toFixed(1)}s`
const log = m => console.log(`[e2e:local] ${m}`)
const die = (m) => {
  console.error(`[e2e:local] ${m}`)
  process.exit(2)
}

const docker = (...args) => spawnSync('docker', args, { encoding: 'utf8', env: { ...process.env, MSYS_NO_PATHCONV: '1' } })
const run = (cmd, args, env, label) => {
  const t = Date.now()
  const r = spawnSync(cmd, args, { stdio: 'inherit', env })
  if (r.status !== 0) die(`${label} failed (exit ${r.status ?? r.signal})`)
  log(`${label}: ${secs(t)}`)
}

// 0. Guard: nothing in the environment may point at production. Values are never printed.
const violations = findViolations(process.env)
if (violations.length) die(`refusing to run: ${violations.join('; ')}`)

// 1. The stack and its keys. kong.yml is the only place that holds them while Auth is off (`supabase status` prints none).
const running = () => docker('inspect', '-f', '{{.State.Running}}', KONG).stdout?.trim() === 'true'
const pnpm = (script, label) => {
  const t = Date.now()
  if (spawnSync(`pnpm ${script}`, { stdio: 'inherit', shell: true }).status !== 0) die(`pnpm ${script} failed (is Docker running?)`)
  log(`${label}: ${secs(t)}`)
}
if (running()) {
  log('local stack is up, resetting it to the migrations + seed (pnpm db:reset)')
  pnpm('db:reset', 'db:reset')
} else {
  log('local stack is down, starting it (pnpm db:start)')
  pnpm('db:start', 'db:start')
}
const kong = docker('exec', KONG, 'cat', '/home/kong/kong.yml').stdout ?? ''
const publishable = kong.match(/sb_publishable_[A-Za-z0-9_-]+/)?.[0]
const secret = kong.match(/sb_secret_[A-Za-z0-9_-]+/)?.[0]
if (!publishable || !secret) die(`could not read the local API keys from ${KONG}:/home/kong/kong.yml`)
// An sb_secret_ in the environment that is not the local one is a live key.
for (const [k, v] of Object.entries(process.env)) {
  if (v?.includes('sb_secret_') && !v.includes(secret)) die(`refusing to run: ${k} holds a secret key that is not the local one`)
}

// Environment for children: the caller's own, minus anything that could address a real service.
const base = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(NUXT_|SUPABASE_|DISCORD_|VERCEL|CRON_|SESSION_SECRET|BLOB_)/.test(k)))
const supabaseEnv = {
  NUXT_PUBLIC_SUPABASE_URL: API_URL,
  SUPABASE_URL: API_URL,
  NUXT_PUBLIC_SUPABASE_KEY: publishable,
  SUPABASE_KEY: publishable,
  NUXT_SUPABASE_SECRET_KEY: secret,
  SUPABASE_SERVICE_ROLE_KEY: secret // server/utils/supabase.ts reads this one
}

// 2. Build. An explicit value for every name the Supabase module reads means a stray .env cannot win (dotenv never overrides).
run(process.execPath, [require.resolve('nuxt/package.json').replace('package.json', 'bin/nuxt.mjs'), 'build'], { ...base, ...supabaseEnv, SUPABASE_PUBLISHABLE_KEY: publishable, SUPABASE_ANON_KEY: publishable }, 'build')

// 3. Server on a free port (--serve: a fixed one, for a browser).
const serve = process.argv.includes('--serve')
const freePort = () => new Promise((res) => {
  const s = createServer().listen(0, '127.0.0.1', () => {
    const p = s.address().port
    s.close(() => res(p))
  })
})
const port = serve ? 3100 : await freePort()
const baseUrl = `http://127.0.0.1:${port}`
// The write specs sign their own sessions: this secret goes to the server and, as E2E_SESSION_SECRET, to Playwright.
const sessionSecret = randomBytes(32).toString('hex')
const cronSecret = randomBytes(32).toString('hex') // same idea for /api/cron/*: the sync-xp spec sends it as the bearer
const server = spawn(process.execPath, ['--import', './scripts/e2e-discord-stub.mjs', '.output/server/index.mjs'], {
  stdio: ['ignore', 'inherit', 'inherit'],
  env: {
    ...base, ...supabaseEnv,
    NODE_ENV: 'production', NITRO_HOST: '127.0.0.1', NITRO_PORT: String(port),
    SESSION_SECRET: sessionSecret,
    CRON_SECRET: cronSecret,
    // Dummies so the login and CTF routes answer instead of 500. They never reach Discord: the stub answers the guild-member
    // check and the login callback's three calls itself and throws on any other Discord request.
    E2E_DISCORD_STUB: '1',
    DISCORD_GUILD_ID: '100000000000000001',
    DISCORD_BOT_TOKEN: 'e2e-dummy-token',
    DISCORD_APPLICATION_ID: '100000000000000000',
    DISCORD_CLIENT_SECRET: 'e2e-dummy-secret',
    DISCORD_REDIRECT_URI: `${baseUrl}/api/auth/discord/callback`
  }
})
let serverExited = false
server.on('exit', () => {
  serverExited = true
})
const stop = () => {
  if (serverExited) return
  serverExited = true
  server.kill() // by PID: server is the node process itself, not a shell
}
process.on('exit', stop)
for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    stop()
    process.exit(130)
  })
}

// 4. Wait for health (poll, no fixed sleep), then test.
let code
try {
  const t = Date.now()
  for (;;) {
    if (serverExited) die('the server exited before it answered')
    if (Date.now() - t > 60_000) die('the server did not answer within 60 s')
    const up = await fetch(`${baseUrl}/`, { signal: AbortSignal.timeout(2000) }).then(r => r.ok, () => false)
    if (up) break
    await new Promise(r => setTimeout(r, 200))
  }
  if (serve) {
    log(`serving the local stack on ${baseUrl} (Ctrl+C to stop)`)
    await new Promise(r => server.on('exit', r)) // Ctrl+C is handled above
    die('the server exited')
  }
  log(`server up on ${baseUrl} (${secs(t)}), running playwright`)
  const tt = Date.now()
  const pw = spawnSync(process.execPath, [require.resolve('@playwright/test/cli'), 'test', ...process.argv.slice(2).filter((a, i) => !(i === 0 && a === '--'))], {
    stdio: 'inherit', env: { ...base, BASE_URL: baseUrl, E2E_SESSION_SECRET: sessionSecret, E2E_CRON_SECRET: cronSecret, E2E_SUPABASE_URL: API_URL, E2E_SUPABASE_SECRET_KEY: secret }
  })
  code = pw.status ?? 1
  log(`playwright: ${secs(tt)} (exit ${code})`)
} finally {
  stop()
  log(`total: ${secs(started)}`)
}
process.exit(code)
