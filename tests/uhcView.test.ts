// Run with: pnpm test  (node's built-in test runner)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { uhcDate, uhcInitials, uhcIsSolo, uhcLogoUrl, uhcName, uhcNewestFirst, uhcResultLabel, uhcTeamLabel } from '../app/utils/uhc.ts'

test('uhcName: one form per series', () => {
  assert.equal(uhcName({ series_id: 'muhc', title: '第一届 超极限生存竞赛', theme: 'Theme' }), 'MUHC 第一届 · Theme')
  assert.equal(uhcName({ series_id: 'linjian', title: '林間UHC 第一屆 超極限生存競賽', theme: null }), '林間UHC 第一屆')
  assert.equal(uhcName({ series_id: 'xingta', title: 'anything', theme: 'x' }), '星塔盃UHC')
})

test('uhcName and uhcInitials: the theme drops "Ultra Hardcore"', () => {
  const muhc = (theme: string) => ({ series_id: 'muhc', title: '第一届 超极限生存竞赛', theme })
  assert.equal(uhcName(muhc('Skyblock Ultra Hardcore')), 'MUHC 第一届 · Skyblock')
  assert.equal(uhcName(muhc('TNT Ultra hardcore')), 'MUHC 第一届 · TNT')
  assert.equal(uhcName(muhc('Modificated Ultra Hardcore (Poll 1)')), 'MUHC 第一届 · Modificated · Poll 1')
  assert.equal(uhcName(muhc('Ultra Hardcore')), 'MUHC 第一届')
  assert.equal(uhcInitials(muhc('Skyblock Ultra Hardcore')), 'SK')
  assert.equal(uhcInitials(muhc('Ultra Hardcore')), '第一')
})

test('uhcNewestFirst: series order kept, latest season first inside each', () => {
  const t = (series_id: string, id: string) => ({ series_id, id })
  const out = uhcNewestFirst([{ id: 'b' }, { id: 'a' }, { id: 'none' }], [t('b', 'b1'), t('b', 'b2'), t('a', 'a1'), t('a', 'a2')])
  assert.deepEqual(out.map(x => x.id), ['b2', 'b1', 'a2', 'a1'])
})

test('uhcDate: a placeholder day is never shown', () => {
  assert.equal(uhcDate({ played_on: '2002-03-01', played_on_month_only: true }), '2002-03')
  assert.equal(uhcDate({ played_on: '2002-03-04', played_on_month_only: false }), '2002-03-04')
  assert.equal(uhcDate({ played_on: null, played_on_month_only: false }), '')
})

test('uhcTeamLabel and uhcIsSolo: colour stands in for a missing name', () => {
  const player = { player_uuid: 'p', name: 'P', minecraft_name: null, profile_id: null, played_as: null, survival_points: null, kills: null, role: null }
  assert.equal(uhcTeamLabel({ name: null, colour: 'red', players: [player] }), '红队 · Red')
  assert.equal(uhcTeamLabel({ name: null, colour: null, players: [player] }), 'P')
  assert.equal(uhcResultLabel({ name: null, colour: 'red', players: [player] }, true), 'P')
  assert.equal(uhcResultLabel({ name: null, colour: 'red', players: [player] }, false), '红队 · Red')
  assert.equal(uhcIsSolo([{ name: null, players: [player] }]), true)
  assert.equal(uhcIsSolo([{ name: 'Named', players: [player] }]), false)
})

test('uhcLogoUrl: a path inside the public bucket, no double slash', () => {
  const base = 'http://x/storage/v1/object/public/minecraft-uhc'
  for (const path of ['logo/muhc-13', 'awards/award-miner']) assert.equal(uhcLogoUrl('http://x/', path), `${base}/${path}.webp`)
})
