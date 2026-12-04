// Run with: node --test tests/mahjongTieBreak.test.ts
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  orderByChain,
  REGULAR_TIE_CHAIN,
  seatRanks,
  type TieGame,
  type TiePlayer
} from '../server/utils/mahjongTieBreak.ts'

const game = (id: string, time: number, rank: number, table: number[]): TieGame => ({ id, time, tag: 1, rank, table })
const player = (id: number, games: TieGame[], total = 10): TiePlayer => ({ id, total, games })
const ids = (groups: TiePlayer[][]) => groups.map(g => g.map(p => p.id).sort())

test('seatRanks: 4p tie goes to earlier seat', () => {
  assert.deepEqual(seatRanks([25000, 25000, 25000, 25000]), [1, 2, 3, 4])
  assert.deepEqual(seatRanks([30000, 20000, 30000, 20000]), [1, 3, 2, 4])
})

test('seatRanks: 3p tie and no tie', () => {
  assert.deepEqual(seatRanks([35000, 35000, 35000]), [1, 2, 3])
  assert.deepEqual(seatRanks([10000, 50000, 30000, 10000]), [3, 1, 2, 4])
  assert.deepEqual(seatRanks([null, 5, -5]), [2, 1, 3])
})

test('empty chain: groups by equal total only', () => {
  const ps = [player(1, [], 5), player(2, [], 7.001), player(3, [], 7)]
  assert.deepEqual(ids(orderByChain(ps, [])), [[2, 3], [1]])
})

test('step 1: more games played wins', () => {
  const a = player(1, [game('x', 1, 2, [1]), game('y', 2, 2, [1])])
  const b = player(2, [game('z', 1, 1, [2])])
  assert.deepEqual(ids(orderByChain([b, a], REGULAR_TIE_CHAIN)), [[1], [2]])
})

test('step 2: lower average rank wins (cross-multiplied)', () => {
  const a = player(1, [game('x', 1, 1, [1]), game('y', 2, 3, [1])]) // avg 2
  const b = player(2, [game('z', 1, 2, [2]), game('w', 2, 2, [2]), game('v', 3, 1, [2])]) // 3 games
  const c = player(3, [game('p', 1, 2, [3]), game('q', 2, 3, [3])]) // avg 2.5
  // step 1 splits b (3 games) off, step 2 splits a and c
  assert.deepEqual(ids(orderByChain([c, a, b], REGULAR_TIE_CHAIN)), [[2], [1], [3]])
  // equal game counts: step 2 alone decides
  assert.deepEqual(ids(orderByChain([c, a], ['avg_rank'])), [[1], [3]])
})

test('3-way tie: step 1 splits the group, remaining pair goes on to step 2', () => {
  const a = player(1, [game('a1', 1, 3, [1]), game('a2', 2, 3, [1]), game('a3', 3, 3, [1])])
  const b = player(2, [game('b1', 1, 1, [2]), game('b2', 2, 3, [2])])
  const c = player(3, [game('c1', 1, 2, [3]), game('c2', 2, 4, [3])])
  assert.deepEqual(ids(orderByChain([c, b, a], REGULAR_TIE_CHAIN)), [[1], [2], [3]])
})

test('step 3: head-to-head average rank', () => {
  // overall avg equal (2.0); shared g1,g2: A 1+2 vs B 2+3
  const a = player(1, [game('g1', 1, 1, [1, 2]), game('g2', 2, 2, [1, 2]), game('g3', 3, 3, [1])])
  const b = player(2, [game('g1', 1, 2, [1, 2]), game('g2', 2, 3, [1, 2]), game('g4', 3, 1, [2])])
  assert.deepEqual(ids(orderByChain([b, a], REGULAR_TIE_CHAIN)), [[1], [2]])
})

test('step 4: head-to-head most recent shared game', () => {
  // avg equal (2.0), h2h avg equal (2.0 each), latest shared game g2: B better
  const a = player(1, [game('g1', 1, 1, [1, 2]), game('g2', 2, 3, [1, 2]), game('g3', 3, 2, [1])])
  const b = player(2, [game('g1', 1, 2, [1, 2]), game('g2', 2, 2, [1, 2]), game('g4', 3, 2, [2])])
  assert.deepEqual(ids(orderByChain([a, b], REGULAR_TIE_CHAIN)), [[2], [1]])
})

test('step 5: pair that never shared a table uses own most recent game', () => {
  const a = player(1, [game('g1', 1, 1, [1]), game('g2', 2, 3, [1])])
  const b = player(2, [game('g3', 1, 3, [2]), game('g4', 2, 1, [2])])
  assert.deepEqual(ids(orderByChain([a, b], REGULAR_TIE_CHAIN)), [[2], [1]])
})

test('3-way loop level after step 2 skips head-to-head and uses step 5', () => {
  // h2h loop: A beats B (g1), B beats C (g2), C beats A (g3); all avg 1.5
  const a = player(1, [game('g1', 1, 1, [1, 2]), game('g3', 3, 2, [3, 1])])
  const b = player(2, [game('g1', 1, 2, [1, 2]), game('g2', 2, 1, [2, 3])])
  const c = player(3, [game('g2', 2, 2, [2, 3]), game('g3', 3, 1, [3, 1])])
  // step 5 (last game rank): A 2, B 1, C 1
  assert.deepEqual(ids(orderByChain([a, b, c], REGULAR_TIE_CHAIN)), [[2, 3], [1]])
})

test('still-level pair shares a group', () => {
  const a = player(1, [game('g1', 1, 2, [1])])
  const b = player(2, [game('g2', 1, 2, [2])])
  assert.deepEqual(ids(orderByChain([a, b], REGULAR_TIE_CHAIN)), [[1, 2]])
})

test('different totals are never touched by the chain', () => {
  const a = player(1, [game('g1', 1, 4, [1])], 3)
  const b = player(2, [game('g2', 1, 1, [2])], 5)
  assert.deepEqual(ids(orderByChain([a, b], REGULAR_TIE_CHAIN)), [[2], [1]])
})
