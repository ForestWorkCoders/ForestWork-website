// Run with: pnpm test  (node's built-in test runner)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { isTournamentId, toTournament, toTournamentList, uhcImagesBaseUrl, uhcSitemapUrls } from '../server/utils/uhc.ts'

const BASE = 'http://x/storage/v1/object/public/minecraft-uhc'
const series = { id: 'muhc', name: 'MUHC', description: null }
const summary = {
  id: 'muhc-1', series_id: 'muhc', season: 1, title: 'One', theme: null, played_on: null, played_on_month_only: false, mc_version: '1.12.2',
  terrain: null, map_size: '1024', player_count: '12(+?)', team_format: 'TDM'
}
const image = { url: `${BASE}/a/b%20c.webp`, alt: '' }

test('uhcImagesBaseUrl: the public bucket, no double slash', () => {
  assert.equal(uhcImagesBaseUrl('http://x/'), BASE)
})

test('isTournamentId: slugs only', () => {
  assert.ok(isTournamentId('muhc-17'))
  for (const bad of ['', 'MUHC', '../x', 'a b', 'a'.repeat(65), undefined]) assert.equal(isTournamentId(bad), false, String(bad))
})

test('toTournamentList: image paths become URLs, unknown keys are dropped', () => {
  const out = toTournamentList({
    series: [{ ...series, sort_order: 1 }],
    tournaments: [{ ...summary, secret: 'x', images: [{ path: 'a/b c.webp' }, { alt: 'no path' }] }]
  }, BASE)
  assert.deepEqual(out, { series: [series], tournaments: [{ ...summary, images: [image], player_names: [] }] })
})

test('toTournamentList: player_names keeps non-empty strings only', () => {
  const names = (player_names: unknown) => toTournamentList({ tournaments: [{ ...summary, player_names }] }, BASE).tournaments[0]!.player_names
  assert.deepEqual(names(['test-a', null, 1, '', {}, 'test-b']), ['test-a', 'test-b'])
  for (const bad of [null, undefined, 'test-a', {}]) assert.deepEqual(names(bad), [])
})

test('toTournamentList: junk gives empty lists', () => {
  for (const bad of [null, undefined, 'x', {}]) assert.deepEqual(toTournamentList(bad, BASE), { series: [], tournaments: [] })
})

test('toTournament: missing numbers stay null, player_uuid and non-http links never pass', () => {
  const player = { id: 'p', name: 'P', minecraft_name: null, played_as: null, survival_points: 0, kills: null, role: null }
  const team = { id: 't', round: 3, name: null, colour: 'red', placement: null, disqualified: true }
  const award = { award: 'miner', player_id: 'p', player_name: 'P', amount: null, detail: null }
  const out = toTournament({
    ...summary,
    season: null,
    series,
    images: [],
    rules: [{ name: 'R' }],
    videos: [{ url: 'javascript:alert(1)' }, { url: 'https://example.com/v' }],
    content_md: null,
    teams: [{ ...team, tournament_id: 'muhc-1', players: [{ ...player, player_uuid: 'u' }] }],
    awards: [award]
  }, BASE)
  assert.deepEqual(out, {
    ...summary,
    season: null,
    series,
    images: [],
    rules: [{ name: 'R', note: '' }],
    videos: [{ url: 'https://example.com/v', title: '' }],
    content_md: null,
    logo_credit: null,
    poll: null,
    teams: [{ ...team, players: [player] }],
    awards: [award]
  })
})

test('toTournament: captain and spy pass, any other role is null', () => {
  const out = toTournament({ teams: [{ players: [{ role: 'captain' }, { role: 'spy' }, { role: 'admin' }, {}] }] }, BASE)
  assert.deepEqual(out!.teams[0]!.players.map(p => p.role), ['captain', 'spy', null, null])
})

test('the month-only flag passes; anything but true is false', () => {
  const flag = (v: unknown) => toTournament({ played_on_month_only: v }, BASE)!.played_on_month_only
  assert.deepEqual([true, false, 'true', undefined].map(flag), [true, false, false, false])
})

test('toTournament: a poll keeps its options, won becomes a boolean', () => {
  const poll = { posted_on: '2001-01-01', question: 'Q', intro: null, max_choices: 2 }
  const out = toTournament({ poll: { ...poll, extra: 'x', options: [{ label: 'A', votes: 3, won: true }, { label: 'B', text: 'b', votes: 1 }] } }, BASE)
  assert.deepEqual(out!.poll, {
    ...poll,
    options: [{ label: 'A', text: null, votes: 3, won: true }, { label: 'B', text: 'b', votes: 1, won: false }]
  })
})

test('toTournament: the logo credit passes; a missing column, null or empty is null', () => {
  const credit = (row: object) => toTournament(row, BASE)!.logo_credit
  assert.equal(credit({ logo_credit: 'Invented Artist' }), 'Invented Artist')
  for (const row of [{}, { logo_credit: null }, { logo_credit: '' }, { logo_credit: 1 }]) assert.equal(credit(row), null, JSON.stringify(row))
})

test('toTournament: an unknown id (null from the database) stays null', () => {
  assert.equal(toTournament(null, BASE), null)
})

test('uhcSitemapUrls: one URL per tournament', async () => {
  const data = { series: [series], tournaments: [summary, { ...summary, id: 'muhc-2' }] }
  assert.deepEqual(await uhcSitemapUrls(async () => ({ data, error: null })), [
    { loc: '/games/minecraftuhc/tournaments/muhc-1' },
    { loc: '/games/minecraftuhc/tournaments/muhc-2' }
  ])
})

test('uhcSitemapUrls: a failing query or client adds nothing and never throws', async (t) => {
  t.mock.method(console, 'error', () => {})
  // production today: the function does not exist
  assert.deepEqual(await uhcSitemapUrls(async () => ({ data: null, error: { message: 'Could not find the function public.uhc_tournaments' } })), [])
  // no service key: creating the client throws before any query
  const noClient = () => {
    throw new Error('Missing server key')
  }
  assert.deepEqual(await uhcSitemapUrls(noClient), [])
})
