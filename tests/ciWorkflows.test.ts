// Run with: pnpm test  (node's built-in test runner)
// `e2e-local` is a required check on main. A second job of that name, or another trigger on its workflow (the job would be
// skipped there, and a skipped check counts as passed), would open the gate.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

const DIR = join(import.meta.dirname, '..', '.github', 'workflows')
const JOB = 'e2e-local'

const unquote = (s: string) => s.replace(/\s+#.*$/, '').trim().replace(/^(['"])(.*)\1$/, '$2')
const indent = (line: string) => line.length - line.trimStart().length

/** The lines under a top-level `key:` in block form; null when the key is missing or has an inline value. */
function block(yaml: string, key: string) {
  const lines = yaml.split(/\r?\n/).filter(l => l.trim() && !l.trim().startsWith('#'))
  const start = lines.findIndex(l => new RegExp(`^(['"]?)${key}\\1:\\s*(#.*)?$`).test(l))
  if (start < 0) return null
  const rest = lines.slice(start + 1)
  const end = rest.findIndex(l => indent(l) === 0)
  return end < 0 ? rest : rest.slice(0, end)
}

/** Splits a block into its direct children: [first line, the lines under it]. */
function children(lines: string[]) {
  const out: [string, string[]][] = []
  for (const line of lines) {
    if (indent(line) === indent(lines[0]!)) out.push([line.trim(), []])
    else out.at(-1)![1].push(line)
  }
  return out
}

/** How many jobs in the workflow are called `e2e-local`, by key or by `name:`. */
function gateJobs(yaml: string) {
  return children(block(yaml, 'jobs') ?? []).filter(([head, body]) => {
    const names = children(body).map(([l]) => l).filter(l => l.startsWith('name:')).map(l => unquote(l.slice(5)))
    return [unquote(head.replace(/:(\s+#.*)?$/, '')), ...names].includes(JOB)
  }).length
}

function gateProblems(workflows: Record<string, string>) {
  const gates = Object.entries(workflows).flatMap(([file, yaml]) => Array<string>(gateJobs(yaml)).fill(file))
  if (gates.length !== 1) return [`expected one ${JOB} job, found ${gates.length}: ${gates.join(', ')}`]
  const on = block(workflows[gates[0]!]!, 'on')
  const triggers = on && children(on).map(([l]) => unquote(l.replace(/:.*$/, '')))
  return triggers?.join() === 'pull_request' ? [] : [`${gates[0]}: \`on:\` must be a block with only pull_request, got ${triggers?.join(', ') ?? 'another form'}`]
}

test('one e2e-local job, on pull_request only', () => {
  const files = readdirSync(DIR).filter(f => /\.ya?ml$/.test(f))
  assert.deepEqual(gateProblems(Object.fromEntries(files.map(f => [f, readFileSync(join(DIR, f), 'utf8')]))), [])
})

const GOOD = 'on:\n  pull_request:\n    branches: [main]\njobs:\n  e2e-local:\n    runs-on: x\n'

test('a second e2e-local job is caught, by key or by name', () => {
  assert.deepEqual(gateProblems({ 'a.yml': GOOD }), [])
  for (const second of ['jobs:\n  e2e-local:\n    runs-on: x\n', 'jobs:\n  other:\n    name: "e2e-local" # quoted\n', 'jobs:\n  "e2e-local":\n    runs-on: x\n']) {
    assert.match(gateProblems({ 'a.yml': GOOD, 'b.yml': second })[0]!, /found 2/, second)
  }
})

test('an extra trigger or another form of on: is caught', () => {
  const forms = ['on:\n  pull_request:\n  push:\n', 'on:\n  pull_request:\n  workflow_dispatch:\n', 'on: pull_request\n', 'on: [pull_request, push]\n', 'on:\n  - pull_request\n']
  for (const on of forms) {
    assert.equal(gateProblems({ 'a.yml': GOOD.replace(/^on:[\s\S]*?(?=jobs:)/, on) }).length, 1, on)
  }
})
