// Run with: pnpm test  (node's built-in test runner)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { classify, changedFiles, diffRange, isDocsOnly } from '../scripts/ci-changes.mjs'

test('docs and templates only: skip (code=false)', () => {
  assert.equal(classify(['README.md', 'docs/a/b.md', '.github/ISSUE_TEMPLATE/bug.yml', '.github/ISSUE_TEMPLATE/config.yml',
    '.github/pull_request_template.md', '.github/CODEOWNERS', 'LICENSE']), 'false')
})

test('mixed docs and code: run', () => {
  assert.equal(classify(['README.md', 'app/pages/index.vue']), 'true')
})

test('workflow-only change counts as code', () => {
  assert.equal(classify(['.github/workflows/ci.yml']), 'true')
})

test('empty file list: run (cannot prove docs-only)', () => {
  assert.equal(classify([]), 'true')
  assert.equal(isDocsOnly([]), false)
})

test('a .md under app/ is docs by the allow-list', () => {
  assert.equal(classify(['app/components/NOTES.md']), 'false')
})

test('lookalikes are code', () => {
  for (const f of ['LICENSE.txt', 'docs/LICENSE', 'README.md.bak', 'notes.mdx', '.github/CODEOWNERS.bak',
    '.github/ISSUE_TEMPLATE', 'x/.github/ISSUE_TEMPLATE/a.yml', 'package.json', 'pnpm-lock.yaml', 'public/logo.png']) {
    assert.equal(classify([f]), 'true', f)
  }
})

test('diff failure or missing input: run', () => {
  assert.equal(classify(null), 'true')
  assert.equal(diffRange('', 'abc', 'push'), null)
  assert.equal(diffRange('abc', '', 'push'), null)
  assert.equal(diffRange('0000000000000000000000000000000000000000', 'abc', 'push'), null)
  assert.equal(changedFiles(undefined, undefined, 'push'), null)
  assert.equal(changedFiles('a', 'b', 'push', () => { throw new Error('bad revision') }), null)
})

test('range: three dots for pull_request, two for push', () => {
  assert.equal(diffRange('a', 'b', 'pull_request'), 'a...b')
  assert.equal(diffRange('a', 'b', 'push'), 'a..b')
})

test('changedFiles splits git -z output', () => {
  const run = () => 'a.md\0dir/b c.ts\0'
  assert.deepEqual(changedFiles('a', 'b', 'push', run), ['a.md', 'dir/b c.ts'])
})

test('CLI never exits non-zero and defaults to code=true on garbage', () => {
  const out = execFileSync(process.execPath, ['scripts/ci-changes.mjs', 'nope', 'nope2', 'push'], { encoding: 'utf8' })
  assert.match(out, /code=true/)
})
