// Run with: pnpm test  (node's built-in test runner)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { isTournamentId, toTournament, toTournamentList, uhcImagesBaseUrl, uhcSitemapUrls } from '../server/utils/uhc.ts'

const BASE = 'http://x/storage/v1/object/public/minecraft-uhc'
const series = { id: 'muhc', name: 'MUHC', description: null }
const ID = '00000000-0000-4000-9000-000000000001'
const summary = {
  id: ID, code: 'muhc-1', series_id: 'muhc', season: 1, title: 'One', theme: null, played_on: null, played_on_month_only: false, mc_version: '1.12.2',
  terrain: null, map_size: '1024', player_count: '12(+?)', team_format: 'TDM'
}
const image = { url: `${BASE}/a/b%20c.webp`, alt: '' }

test('uhcImagesBaseUrl: the public bucket, no double slash', () => {
  assert.equal(uhcImagesBaseUrl('http://x/'), BASE)
})

test('isTournamentId: uuids only', () => {
  for (const ok of [ID, 'ABCDEF01-2345-5789-abcd-ef0123456789']) assert.ok(isTournamentId(ok), ok)
  for (const bad of ['', 'muhc-17', '../x', `${ID}x`, ID.slice(1), `{${ID}}`, ID.replaceAll('-', ''), undefined])
    assert.equal(isTournamentId(bad), false, String(bad))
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

const person = { player_uuid: 'u', name: 'P', minecraft_name: null, profile_id: null }

test('toTournament: missing numbers stay null, unknown keys and non-http links never pass', () => {
  const player = { ...person, played_as: null, survival_points: 0, kills: null, role: null }
  const team = { id: 't', round: 3, name: null, colour: 'red', placement: null, disqualified: true, survival_points: null }
  const award = { ...person, award: 'miner', amount: null, detail: null }
  const event = { round: 1, position: 2, type: 'death', clock_s: null, clock_approx: false, victim: person, killer: null, cause: null, video_url: null, video_s: null }
  const out = toTournament({
    ...summary,
    season: null,
    series,
    images: [],
    rules: [{ name: 'R' }],
    videos: [{ url: 'javascript:alert(1)' }, { url: 'https://example.com/v' }],
    banner: 'a/b c.webp',
    content_md: null,
    teams: [{ ...team, tournament_id: ID, players: [{ ...player, discord_id: '1' }] }],
    awards: [{ ...award, discord_id: '1' }],
    events: [{ ...event, victim: { ...person, discord_id: '1' }, video_url: 'javascript:alert(1)' }, { ...event, type: 'unknown' }]
  }, BASE)
  assert.deepEqual(out, {
    ...summary,
    season: null,
    series,
    images: [],
    rules: [{ name: 'R', note: '' }],
    videos: [{ url: 'https://example.com/v', title: '', kind: 'stream', embed: false }],
    banner: image.url,
    banner_360: false,
    mvp_image: null,
    content_md: null,
    logo_credit: null,
    map_seed: null,
    poll: null,
    teams: [{ ...team, players: [player] }],
    awards: [award],
    events: [event]
  })
})

test('toTournament: a map seed beyond 2^53 stays the same string; none is null', () => {
  const seed = (map_seed: unknown) => toTournament({ map_seed }, BASE)!.map_seed
  assert.deepEqual(['-8123456789012345679', null, undefined].map(seed), ['-8123456789012345679', null, null])
})

test('toTournament: team survival points pass, 0 kept; a missing column or null is null', () => {
  const teams = toTournament({ teams: [{ survival_points: 7 }, { survival_points: 0 }, { survival_points: null }, {}] }, BASE)!.teams
  assert.deepEqual(teams.map(t => t.survival_points), [7, 0, null, null])
})

test('toTournament: a lost connection event is kept', () => {
  assert.equal(toTournament({ events: [{ type: 'connection_lost' }] }, BASE)!.events[0]?.type, 'connection_lost')
})

test('toTournament: the four video kinds pass, any other is stream; embed is strictly true', () => {
  const video = (v: object) => toTournament({ videos: [{ url: 'https://example.com/v', ...v }] }, BASE)!.videos[0]!
  assert.deepEqual(['intro', 'stream', 'archive', 'montage', 'clip', undefined].map(kind => video({ kind }).kind),
    ['intro', 'stream', 'archive', 'montage', 'stream', 'stream'])
  assert.deepEqual([true, false, 'true', 1, undefined].map(embed => video({ embed }).embed), [true, false, false, false, false])
})

test('toTournament: banner_360 is strictly true', () => {
  const flag = (banner_360: unknown) => toTournament({ banner_360 }, BASE)!.banner_360
  assert.deepEqual([true, false, 'true', 1, undefined].map(flag), [true, false, false, false, false])
})

test('toTournament: profile_id is a string or null, never a number', () => {
  const id = (profile_id: unknown) => toTournament({ awards: [{ profile_id }] }, BASE)!.awards[0]!.profile_id
  assert.deepEqual(['900000000000000001', null, 5, ''].map(id), ['900000000000000001', null, null, null])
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
  const data = { series: [series], tournaments: [summary, { ...summary, id: 'two' }] }
  assert.deepEqual(await uhcSitemapUrls(async () => ({ data, error: null })), [
    { loc: `/games/minecraftuhc/tournaments/${ID}` },
    { loc: '/games/minecraftuhc/tournaments/two' }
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
