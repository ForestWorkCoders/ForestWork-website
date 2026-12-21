// Run with: pnpm test  (node's built-in test runner)
// The local seed (supabase/seed.sql, supabase/seed/*.sql) must hold invented data only.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'

const dir = new URL('../supabase/', import.meta.url)
const files = ['seed.sql', ...readdirSync(new URL('seed/', dir)).filter(f => f.endsWith('.sql')).sort().map(f => `seed/${f}`)]
const sql = files.map(f => readFileSync(new URL(f, dir), 'utf8')).join('\n')

// The only flags the seed may hash: made-up strings, written here so the test can recompute the hashes.
// All are lower-case, so the hash is the same for the case-insensitive one (hash-flag.mjs --ci lower-cases first).
const MADE_UP_FLAGS = ['seedflag-moss-0001', 'seedflag-fern-0002', 'seedflag-oak-0003']
const ALLOWED_HASHES = new Set(MADE_UP_FLAGS.map(f => createHash('sha256').update(f).digest('hex')))

const HASH = /\b[0-9a-f]{64}\b/gi
// Discord IDs are 17 to 19 digits; ours all start with 9000000000000000, a range reserved here for invented members.
const withoutHashes = sql.replace(HASH, '')

test('seed: every 17-19 digit number is an invented Discord ID (9000000000000000...)', () => {
  const ids = withoutHashes.match(/(?<![\w.-])\d{17,19}(?![\w.-])/g) ?? []
  assert.ok(ids.length > 0, 'the seed should contain fake Discord IDs')
  for (const id of ids) assert.ok(id.startsWith('9000000000000000'), `not an invented id: ${id}`)
})

test('seed: no flag-style string', () => {
  assert.equal(sql.match(/\b(flag|ctf|fw|forestwork)\s*\{[^}]*\}/gi), null)
})

test('seed: every 64-hex string is the hash of a made-up flag', () => {
  const hashes = sql.match(HASH) ?? []
  assert.ok(hashes.length > 0, 'the seed should contain flag hashes')
  for (const h of hashes) assert.ok(ALLOWED_HASHES.has(h.toLowerCase()), `unknown hash: ${h}`)
})

test('seed: never writes to the Vault and no production host appears in a statement', () => {
  const code = sql.replace(/--.*$/gm, '') // comments may name the host they warn about
  assert.doesNotMatch(code, /vault\.create_secret|insert\s+into\s+vault/i)
  assert.doesNotMatch(code, /supabase\.co|forestwork\.vercel\.app|efsheupssjxlmrfgmxwp/i)
})

test('seed: players 10001 and 10002 are linked to seeded discord_users rows (e2e SAN-03 needs a linked opponent)', () => {
  for (const [id, username, account] of [['900000000000000001', 'ember_fox', '10001'], ['900000000000000002', 'moss_knight', '10002']]) {
    assert.match(sql, new RegExp(`\\(${id}, '${username}'`), `discord_users row ${id}`)
    assert.match(sql, new RegExp(`\\(${id},\\s+'\\w+',\\s+${account}\\)`), `participant ${account}`)
  }
})
