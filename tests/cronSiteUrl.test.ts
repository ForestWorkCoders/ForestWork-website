// Run with: pnpm test  (node's built-in test runner)
// #446: cron_jobs.call_sync reads the site URL from Vault, so a local stack can never call production.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'

const dir = new URL('../supabase/migrations/', import.meta.url)
const sql = readFileSync(new URL('20261222100000_cron_site_url.sql', dir), 'utf8')
const fnBody = sql.slice(sql.indexOf('CREATE OR REPLACE FUNCTION'), sql.indexOf('REVOKE ALL ON FUNCTION'))

test('call_sync holds no site URL: it reads cron_site_url from Vault and sends nothing without it', () => {
  assert.doesNotMatch(fnBody, /vercel\.app|https?:\/\/[a-z]/i)
  assert.match(fnBody, /name = 'cron_site_url'/)
  assert.match(fnBody, /IF v_site IS NULL OR v_site !~ '\^https\?:\/\/\[\^\/\]' THEN[\s\S]*?RETURN NULL;/)
})

test('production gets its URL only where cron_secret already exists, and the migration says so', () => {
  assert.match(sql, /IF EXISTS \(SELECT 1 FROM vault\.secrets WHERE name = 'cron_secret'\)\s+AND NOT EXISTS \(SELECT 1 FROM vault\.secrets WHERE name = 'cron_site_url'\)/)
  assert.equal(sql.replace(/^--.*$/gm, '').match(/vault\.create_secret\('https:\/\/forestwork\.vercel\.app'/g)?.length, 1)
})

test('no seed creates a Vault secret, and no later migration puts a site URL back into call_sync', () => {
  const seeds = ['seed.sql', ...readdirSync(new URL('../supabase/seed/', import.meta.url)).map(f => `seed/${f}`)]
  for (const f of seeds) assert.doesNotMatch(readFileSync(new URL(`../supabase/${f}`, import.meta.url), 'utf8'), /vault\.(create|update)_secret|cron_site_url/i, f)
  for (const f of readdirSync(dir).filter(f => f.slice(0, 14) > '20261222100000')) {
    assert.doesNotMatch(readFileSync(new URL(f, dir), 'utf8'), /call_sync[\s\S]*forestwork\.vercel\.app/, f)
  }
})
