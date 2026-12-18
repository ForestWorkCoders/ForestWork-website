// Run with: pnpm test  (node's built-in test runner)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { findViolations, PROD_REF } from '../scripts/e2e-guard.mjs'

test('a clean environment passes', () => {
  assert.deepEqual(findViolations({ PATH: '/usr/bin', CI: 'true', SUPABASE_URL: 'http://127.0.0.1:54421' }), [])
})

test('the production ref in a URL is flagged', () => {
  const v = findViolations({ SOME_URL: `https://${PROD_REF}.example.com/x` })
  assert.equal(v.length, 1)
  assert.match(v[0], /SOME_URL/)
})

test('a supabase.co URL is flagged', () => {
  assert.equal(findViolations({ API: 'https://abc.supabase.co' }).length, 1)
})

test('an sb_secret_ value is flagged', () => {
  assert.match(findViolations({ X: 'sb_secret_FAKE123' })[0], /^X /)
})

test('the service-role variable names are flagged', () => {
  assert.equal(findViolations({ SUPABASE_SERVICE_ROLE_KEY: 'abc' }).length, 1)
  assert.equal(findViolations({ NUXT_SUPABASE_SECRET_KEY: 'abc' }).length, 1)
})

test('messages never contain the value', () => {
  const v = findViolations({ A: 'sb_secret_FAKE123', SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_FAKE123', B: `https://${PROD_REF}.supabase.co` })
  assert.ok(v.length >= 3)
  for (const m of v) assert.ok(!m.includes('FAKE123') && !m.includes(PROD_REF), m)
})

test('empty values are ignored', () => {
  assert.deepEqual(findViolations({ SUPABASE_SERVICE_ROLE_KEY: '', X: undefined }), [])
})

test('PROD_REF matches the update:database script in package.json', () => {
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
  assert.equal(pkg.scripts['update:database'].match(/--remote=(\w+)/)?.[1], PROD_REF)
})
