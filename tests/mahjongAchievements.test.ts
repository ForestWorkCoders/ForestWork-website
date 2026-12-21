// Run with: pnpm test  (node's built-in test runner)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ACHIEVEMENT_COLUMNS, toAchievement } from '../server/utils/mahjongAchievements.ts'

test('toAchievement: maps the row', () => {
  assert.deepEqual(
    toAchievement({ title: 'T', achieved_on: '2024-01-02', icon_url: 'u', tournament_id: 'id1', tournament: { title: 'Cup' } }),
    { title: 'T', tournamentId: 'id1', tournamentTitle: 'Cup', date: '2024-01-02', iconUrl: 'u' }
  )
})

test('toAchievement: missing tournament gives an empty title, null icon stays null', () => {
  const a = toAchievement({ title: 'T', achieved_on: 'd', icon_url: null, tournament_id: 'id1', tournament: null })
  assert.equal(a.tournamentTitle, '')
  assert.equal(a.iconUrl, null)
  assert.equal(toAchievement({ title: 'T', achieved_on: 'd', icon_url: null, tournament_id: 'id1' }).tournamentTitle, '')
})

test('ACHIEVEMENT_COLUMNS is explicit', () => {
  assert.doesNotMatch(ACHIEVEMENT_COLUMNS, /\*/)
})
