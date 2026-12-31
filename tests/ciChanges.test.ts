// Run with: pnpm test  (node's built-in test runner)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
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

test('anything under public/ is code, even a .md', () => {
  assert.equal(classify(['public/brand/BRAND_GUIDELINES.md']), 'true')
  assert.equal(classify(['public/e2e/tournament-info.md']), 'true')
  assert.equal(classify(['README.md', 'public/brand/BRAND_GUIDELINES.md']), 'true')
  assert.equal(classify(['docs/public/notes.md']), 'false') // only a top-level public/ is served
})

test('the test case and test list files are test inputs, so code', () => {
  assert.equal(classify(['e2e/TEST-CASES.md']), 'true')
  assert.equal(classify(['e2e/TEST-LIST.md']), 'true')
  assert.equal(classify(['e2e/TEST-CASES.md', 'e2e/TEST-LIST.md']), 'true')
  assert.equal(classify(['README.md']), 'false')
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
  assert.equal(changedFiles('a', 'b', 'push', () => {
    throw new Error('bad revision')
  }), null)
})

test('range: three dots for pull_request, two for push', () => {
  assert.equal(diffRange('a', 'b', 'pull_request'), 'a...b')
  assert.equal(diffRange('a', 'b', 'push'), 'a..b')
})

test('changedFiles splits git -z output', () => {
  const run = () => 'a.md\0dir/b c.ts\0'
  assert.deepEqual(changedFiles('a', 'b', 'push', run), ['a.md', 'dir/b c.ts'])
})

test('git is asked without rename detection, so a foo.ts -> foo.md rename lists both paths', () => {
  let args: string[] = []
  changedFiles('a', 'b', 'push', (_cmd: string, a: string[]) => {
    args = a
    return ''
  })
  assert.ok(args.includes('--no-renames'))
})

test('real git: renaming code to .md is classified as code', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ci-changes-'))
  const git = (...a: string[]) => execFileSync('git', ['-C', dir, '-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { encoding: 'utf8' }).trim()
  try {
    git('init', '-q')
    writeFileSync(join(dir, 'foo.ts'), 'export const x = 1\n'.repeat(20))
    git('add', '.')
    git('commit', '-qm', 'a')
    const base = git('rev-parse', 'HEAD')
    git('mv', 'foo.ts', 'foo.md')
    git('commit', '-qm', 'b')
    const head = git('rev-parse', 'HEAD')
    const files = changedFiles(base, head, 'push', (c: string, a: string[], o: object) => execFileSync(c, ['-C', dir, ...a], o))
    assert.deepEqual(files?.sort(), ['foo.md', 'foo.ts'])
    assert.equal(classify(files), 'true')
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('CLI never exits non-zero and defaults to code=true on garbage', () => {
  const out = execFileSync(process.execPath, ['scripts/ci-changes.mjs', 'nope', 'nope2', 'push'], { encoding: 'utf8' })
  assert.match(out, /code=true/)
})
