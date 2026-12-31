// Run with: pnpm test  (node's built-in test runner)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { ROOT, listTests, problems, render, splitTitle } from '../scripts/test-list.mjs'

const read = (name: string) => readFileSync(join(ROOT, 'e2e', name), 'utf8').replace(/\r\n/g, '\n')
const tests = listTests()

test('e2e/TEST-LIST.md matches the tests', () => {
  assert.ok(read('TEST-LIST.md') === render(tests), 'e2e/TEST-LIST.md is stale: run `node scripts/test-list.mjs`')
})

test('every test has its own ID and every TEST-CASES.md row is true', () => {
  assert.deepEqual(problems(tests, read('TEST-CASES.md')), [])
})

const made = (title: string, line: number, extra: object = {}) =>
  ({ file: 'a.spec.ts', line, column: 1, title, ...splitTitle(title), projects: new Set(['desktop']), fixme: false, ...extra })
const table = (...rows: string[]) => ['| ID | Behaviour | Status |', '|---|---|---|', ...rows].join('\n')

test('leading IDs, comma separated', () => {
  assert.deepEqual(splitTitle('UHC-11, UHC-12 phone layout'), { ids: ['UHC-11', 'UHC-12'], rest: 'phone layout' })
  assert.deepEqual(splitTitle('MCA-11b x').ids, ['MCA-11b'])
  assert.deepEqual(splitTitle('guild badge').ids, [])
})

test('a double ID is reported, a table-driven loop is not', () => {
  assert.deepEqual(problems([made('AB-01 one', 1), made('AB-01 two', 1)], ''), [])
  assert.match(problems([made('AB-01 one', 1), made('AB-01 two', 2)], '')[0]!, /AB-01 declared more than once/)
})

test('a missing ID is reported', () => {
  assert.match(problems([made('no id here', 1)], '')[0]!, /^no ID/)
})

test('true rows pass', () => {
  const list = [made('AB-01a one', 1), made('AB-02 two', 2, { fixme: true })]
  const rows = table('| AB-01 | x | automated (a.spec.ts) |', '| AB-02 | x | fixme (F) |', '| AB-03 | x | manual (why) |', '| AB-04 | x | covered (AB-02, a.spec.ts) |')
  assert.deepEqual(problems(list, rows), [])
})

test('lying rows are reported', () => {
  const lies = ['automated (b.spec.ts)', 'fixme (F)', 'manual (why)', 'covered (AB-09, a.spec.ts)', 'done']
  for (const status of lies) {
    assert.equal(problems([made('AB-01 one', 1)], table(`| AB-01 | x | ${status} |`)).length, 1, status)
  }
  assert.match(problems([], table('| AB-01 | x | manual |', '| AB-01 | x | manual |'))[0]!, /appears twice/)
})
