// Run with: node --test tests/pb2Qualified.test.ts
// Pins which teams the PB2 group stage marks as qualified. Local fixtures only; no database.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { markQualified, pb2GroupStage } from '../server/utils/pb2Results.ts'

Object.assign(globalThis, { createError: (e: { statusMessage: string }) => Object.assign(new Error(e.statusMessage), e) })

const team = (i: number) => ({ id: `t${i}`, name: `Team ${i}`, logo: null, short_sign: `T${i}`, colour: null })

// Team i beats every team with a higher number, so the standings are t1..t8 in order.
const leagueMatches = () => {
  const out: object[] = []
  for (let i = 1; i <= 8; i++) for (let j = i + 1; j <= 8; j++) {
    out.push({ id: `m${i}-${j}`, phase_tag: 'Week 1', status: 'Completed', red_team_score: 2, blue_team_score: 0, scheduled_at: null, red_team: team(i), blue_team: team(j) })
  }
  return out
}

// Fake of .schema().from().select().eq().is().order(), resolving {data, error}
type Client = Parameters<typeof pb2GroupStage>[0]
type Chain = { [method: string]: () => Chain | Promise<unknown> }
const fakeSupabase = (data: object[]) => {
  const q: Chain = { schema: () => q, from: () => q, select: () => q, eq: () => q, is: () => q, order: () => Promise.resolve({ data, error: null }) }
  return q as unknown as Client // the fake has only the calls pb2GroupStage makes
}

const flags = async (bracketIds: string[]) => {
  const { standings } = await pb2GroupStage(fakeSupabase(leagueMatches()), 'tour')
  assert.deepEqual(standings.map(t => t.id), ['t1', 't2', 't3', 't4', 't5', 't6', 't7', 't8'])
  return markQualified(standings, bracketIds).map(t => t.qualified)
}

test('6 teams in the bracket: top 6 qualified, 7th and 8th not (seasons 5, 6)', async () => {
  assert.deepEqual(await flags(['t1', 't2', 't3', 't4', 't5', 't6']), [true, true, true, true, true, true, false, false])
})

test('only 4 teams in the bracket: exactly those 4', async () => {
  assert.deepEqual(await flags(['t1', 't2', 't3', 't4']), [true, true, true, true, false, false, false, false])
})

test('no bracket: nobody qualified', async () => {
  assert.deepEqual(await flags([]), Array(8).fill(false))
})
