// Run with: node --test tests/mahjongTime.test.ts
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { formatTaipeiDate, formatTaipeiDateTime } from '../server/utils/mahjongTime.ts'

test('UTC instants render in UTC+8', () => {
  assert.equal(formatTaipeiDateTime('2023-12-31T15:59:59Z'), '2023-12-31 23:59')
  assert.equal(formatTaipeiDate('2023-12-31T15:59:59Z'), '2023-12-31')
  assert.equal(formatTaipeiDateTime('2023-12-31T16:00:00Z'), '2024-01-01 00:00')
  assert.equal(formatTaipeiDate('2023-12-31T16:00:00Z'), '2024-01-01')
  assert.equal(formatTaipeiDateTime('2023-12-31T16:30:00Z'), '2024-01-01 00:30')
  assert.equal(formatTaipeiDate('2024-03-10T23:30:00Z'), '2024-03-11')
})

test('month and year come out in UTC+8 (invitational season is picked from this)', () => {
  assert.equal(formatTaipeiDate('2024-01-31T16:30:00Z'), '2024-02-01')
  assert.equal(formatTaipeiDate('2024-01-31T15:30:00Z'), '2024-01-31')
})

test('an explicit +08:00 offset keeps its wall clock', () => {
  assert.equal(formatTaipeiDateTime('2023-12-31T22:12:00+08:00'), '2023-12-31 22:12')
})
