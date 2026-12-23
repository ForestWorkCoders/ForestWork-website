// Turns the Playwright JSON report into a scoreboard for the GitHub job summary.
// Reads one file, writes markdown to $GITHUB_STEP_SUMMARY (or stdout when unset). Touches no .env, no Supabase.
//   node scripts/e2e-summary.mjs [report.json]   (default test-results/report.json, target URL from $BASE_URL, suite name from $SUITE)
// Also adds up test-results/requests.ndjson (written by e2e/fixtures.ts) so the run's cost to Vercel stays visible.
import { appendFileSync, existsSync, readFileSync } from 'node:fs'

const file = process.argv[2] || 'test-results/report.json'
const target = process.env.BASE_URL || 'unknown target'
const suite = process.env.SUITE || 'unknown'
const REQUESTS = 'test-results/requests.ndjson'
const out = md => (process.env.GITHUB_STEP_SUMMARY ? appendFileSync(process.env.GITHUB_STEP_SUMMARY, md + '\n') : console.log(md))

let report
try {
  report = JSON.parse(readFileSync(file, 'utf8'))
} catch (e) {
  out(`⚠️ E2E regression: no report (${e.code || e.message}). The run crashed before Playwright wrote ${file}. Target: ${target}`)
  process.exit(0)
}

// project -> counters; knownBugs = distinct test.fixme cases.
const byProject = new Map()
const knownBugs = new Set()
const failed = []
const flaky = []
const walk = (suite) => {
  for (const spec of suite.specs ?? []) {
    for (const t of spec.tests) {
      const p = byProject.get(t.projectName) ?? { passed: 0, failed: 0, skipped: 0 }
      byProject.set(t.projectName, p)
      const label = `${t.projectName}: ${spec.file} › ${spec.title}`
      if (t.status === 'skipped') {
        p.skipped++
        if (t.annotations.some(a => a.type === 'fixme')) knownBugs.add(`${spec.file} › ${spec.title}`)
      } else if (t.status === 'unexpected') {
        p.failed++
        failed.push(label)
      } else {
        p.passed++ // 'expected' or 'flaky' (passed on retry)
        if (t.status === 'flaky') flaky.push(label)
      }
    }
  }
  for (const s of suite.suites ?? []) walk(s)
}
for (const s of report.suites ?? []) walk(s)

const sum = k => [...byProject.values()].reduce((n, p) => n + p[k], 0)
const passed = sum('passed')
const nFailed = sum('failed')
const skipped = sum('skipped')
const ran = passed + nFailed
const secs = Math.round((report.stats?.duration ?? 0) / 1000)
const time = secs >= 60 ? `${Math.floor(secs / 60)}m ${String(secs % 60).padStart(2, '0')}s` : `${secs}s`
const ok = nFailed === 0 && ran > 0

// Request meter: one JSON line per test context / request fixture. A bad line is skipped, a missing file means "not measured".
const meter = { documents: 0, browser: 0, api: 0 }
if (existsSync(REQUESTS)) {
  for (const l of readFileSync(REQUESTS, 'utf8').split('\n')) {
    try {
      const r = JSON.parse(l)
      for (const k of Object.keys(meter)) meter[k] += Number(r[k]) || 0
    } catch {
      // intentionally empty: skip unreadable result files
    }
  }
}
const cost = existsSync(REQUESTS)
  ? `Cost to ${target}: ${meter.documents} page loads · ${meter.browser + meter.api} requests (${meter.browser} from browsers, ${meter.api} API calls; browser count includes route-mocked ones, so it is an upper bound)`
  : 'Cost: not measured (no request log was written)'

const lines = [
  `### ${ok ? '✅' : '❌'} E2E regression: ${passed} / ${ran} passed${nFailed ? ` · ${nFailed} failed` : ''} · ${skipped} skipped (${knownBugs.size} known bugs) · ${time}`,
  '',
  ...[...byProject].map(([name, p]) => `- ${name}: ${p.passed}/${p.passed + p.failed} passed${p.failed ? `, ${p.failed} failed` : ''}, ${p.skipped} skipped`),
  '',
  `Suite: ${suite} · ${ran} tests run · Target: ${target}`,
  cost
]
if (failed.length) lines.push('', '**Failed**', ...failed.slice(0, 30).map(f => `- ${f}`), ...(failed.length > 30 ? [`- … and ${failed.length - 30} more`] : []))
if (flaky.length) lines.push('', '**Flaky (passed on retry)**', ...flaky.map(f => `- ${f}`))
out(lines.join('\n'))
