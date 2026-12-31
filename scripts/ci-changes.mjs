// Decides whether a change touches code, so ci.yml and e2e-release.yml can skip their test jobs for docs-only changes.
//   node scripts/ci-changes.mjs <base> <head> <event>   (appends `code=true|false` to $GITHUB_OUTPUT, and prints it)
// Fail safe: anything we cannot prove is docs-only means code=true (run the tests). This script never exits non-zero,
// because a failed `changes` job would make the gated jobs skip, and a skipped required check counts as passed.
import { execFileSync } from 'node:child_process'
import { appendFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

// The one place to extend. A path is docs when it matches ANY alternative; a change is docs-only when EVERY file does.
// Anything under public/ is served by the site, so it is code even when it is a .md (the first lookahead).
// e2e/TEST-CASES.md and e2e/TEST-LIST.md are inputs of tests/testList.test.ts, so they are code too.
export const DOCS_ONLY = /^(?!public\/|e2e\/TEST-(?:CASES|LIST)\.md$)(?:.*\.md|\.github\/ISSUE_TEMPLATE\/.*|\.github\/pull_request_template\.md|\.github\/CODEOWNERS|LICENSE)$/

const ZEROS = /^0+$/

export function isDocsOnly(files) {
  return files.length > 0 && files.every(f => DOCS_ONLY.test(f))
}

export function diffRange(base, head, event) {
  if (!base || !head || ZEROS.test(base)) return null
  return event === 'pull_request' ? `${base}...${head}` : `${base}..${head}`
}

export function changedFiles(base, head, event, run = execFileSync) {
  const range = diffRange(base, head, event)
  if (!range) return null
  try {
    const out = run('git', ['diff', '--name-only', '--no-renames', '-z', range], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64 * 1024 * 1024 })
    return out.split('\0').filter(Boolean)
  } catch {
    return null
  }
}

export function classify(files) {
  return files && isDocsOnly(files) ? 'false' : 'true'
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [base, head, event] = process.argv.slice(2)
  const files = changedFiles(base, head, event)
  const code = classify(files)
  console.log(files ? `${files.length} changed file(s), code=${code}` : `could not diff, code=${code}`)
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `code=${code}\n`)
}
