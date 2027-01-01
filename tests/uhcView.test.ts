// Run with: pnpm test  (node's built-in test runner)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { uhcAwardGroups, uhcDate, uhcHeadUrl, uhcInitials, uhcIsSolo, uhcLogoUrl, uhcName, uhcNewestFirst, uhcResultLabel, uhcStandings, uhcTeamLabel, uhcTimeline } from '../app/utils/uhc.ts'
import { shiftHeadings } from '../app/utils/headings.ts'
import type { UhcEvent, UhcPlayer, UhcTeam } from '../app/types/uhc.ts'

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

const FAKE = '00000000-0000-4000-8000-000000000001'
const player = (name: string, extra: Partial<UhcPlayer> = {}): UhcPlayer =>
  ({ player_uuid: FAKE, name, minecraft_name: null, profile_id: null, played_as: null, survival_points: null, kills: null, role: null, ...extra })
const team = (id: string, extra: Partial<UhcTeam> = {}): UhcTeam =>
  ({ id, round: 1, name: null, colour: null, placement: null, disqualified: false, survival_points: null, players: [player(`test-${id}`)], ...extra })
const event = (extra: Partial<UhcEvent>): UhcEvent =>
  ({ round: 1, position: 1, type: 'death', clock_s: null, clock_approx: false, victim: null, killer: null, cause: null, video_url: null, video_s: null, ...extra })

test('uhcHeadUrl: no mc-heads request for a UUID without an account', () => {
  for (const uuid of [FAKE, '00000000-0001-0001-0001-999999999901']) assert.equal(uhcHeadUrl(uuid), '/images/404/default-avatar.webp')
  const real = '12345678-1234-4234-8234-123456789012'
  assert.equal(uhcHeadUrl(real), `https://mc-heads.net/avatar/${real}/64`)
})

test('uhcStandings: DQ, no rank, totals', () => {
  const { phase, rows } = uhcStandings([
    team('a', { placement: 1, players: [player('A', { survival_points: 3, kills: 2 })] }),
    team('b', { players: [player('B', { kills: 0 })] }),
    team('c', { placement: 2, disqualified: true })
  ])
  assert.deepEqual(rows.map(r => r.rank), [1, '-', 'DQ'])
  assert.deepEqual(rows.map(r => r.stats.total), [5, null, null])
  assert.deepEqual(phase.columns.map(c => c.key), ['survival', 'kills', 'total'])
  assert.equal(phase.entrant, 'player')
})

test('uhcStandings: a column without any number is left out', () => {
  const two = team('a', { colour: 'red', players: [player('A', { kills: 1 }), player('B', { kills: 2 })] })
  const { phase, rows } = uhcStandings([two])
  assert.deepEqual(phase.columns.map(c => c.key), ['kills'])
  assert.equal(phase.entrant, 'team')
  assert.equal(rows[0]!.stats.kills, 3)
  assert.deepEqual(uhcStandings([team('b')]).phase.columns, [])
})

test('uhcStandings: survival points without kills give no total', () => {
  const { phase, rows } = uhcStandings([team('a', { players: [player('A', { survival_points: 3 })] })])
  assert.deepEqual(phase.columns.map(c => c.key), ['survival'])
  assert.equal(rows[0]!.stats.total, null)
})

test('uhcStandings: team survival points beat the players\' sum, 0 included; null falls back to it', () => {
  const players = [player('A', { survival_points: 3, kills: 2 }), player('B', { survival_points: 1, kills: 1 })]
  const { rows } = uhcStandings([10, 0, null].map((survival_points, i) => team(`${i}`, { survival_points, players })))
  assert.deepEqual(rows.map(r => r.stats), [
    { survival: 10, kills: 3, total: 13 }, { survival: 0, kills: 3, total: 3 }, { survival: 4, kills: 3, total: 7 }
  ])
})

test('uhcStandings: a higher total does not move a lower-placed team up', () => {
  const { rows } = uhcStandings([
    team('a', { placement: 1, survival_points: 2 }),
    team('b', { placement: 2, survival_points: 9 })
  ])
  assert.deepEqual(rows.map(r => [r.rank, r.entrant.id, r.stats.survival]), [[1, 'a', 2], [2, 'b', 9]])
})

test('uhcTimeline: clock and video time', () => {
  const at = (clock_s: number | null, video_url: string | null, video_s: number | null) =>
    uhcTimeline([event({ clock_s, video_url, video_s })], [], 1)[0]!
  assert.equal(at(3606, null, 5).time, '60:06')
  assert.equal(at(65, null, 5).href, undefined)
  assert.equal(at(null, 'https://youtu.be/AAAAAAAAAAA', 100).time, undefined)
  assert.equal(at(0, 'https://youtu.be/AAAAAAAAAAA', 100).href, 'https://youtu.be/AAAAAAAAAAA?t=90s')
  assert.equal(at(0, 'https://www.youtube.com/watch?v=AAAAAAAAAAA&t=1s', 4).href, 'https://www.youtube.com/watch?v=AAAAAAAAAAA&t=0s')
  assert.equal(at(0, 'https://youtu.be/AAAAAAAAAAA', null).href, undefined)
})

test('uhcTimeline: a rough time is whole minutes and marked; an exact one is unchanged', () => {
  const at = (clock_s: number, clock_approx: boolean) => uhcTimeline([event({ clock_s, clock_approx })], [], 1)[0]!
  for (const [s, time] of [[45, '~0 min'], [2625, '~43 min'], [7259, '~120 min']] as const) {
    assert.deepEqual([at(s, true).time, at(s, true).rough], [time, true])
  }
  assert.deepEqual([at(2625, false).time, at(2625, false).rough], ['43:45', false])
})

test('uhcTimeline: a video moment without a time still has its link', () => {
  const [item] = uhcTimeline([event({ video_url: 'https://youtu.be/AAAAAAAAAAA', video_s: 100 })], [], 1)
  assert.deepEqual([item!.time, item!.href], [undefined, 'https://youtu.be/AAAAAAAAAAA?t=90s'])
})

test('uhcTimeline: the winner line keeps a rough time and its link', () => {
  const death = event({ clock_s: 2625, clock_approx: true, video_url: 'https://youtu.be/AAAAAAAAAAA', video_s: 100 })
  const last = uhcTimeline([death], [team('a', { placement: 1 })], 1).at(-1)!
  assert.deepEqual([last.time, last.rough, last.href], ['~43 min', true, 'https://youtu.be/AAAAAAAAAAA?t=90s'])
})

test('uhcTimeline: causes, killer and the other rounds', () => {
  const items = uhcTimeline([
    event({ victim: player('A'), killer: player('B', { profile_id: '1' }) }),
    event({ cause: 'lava' }),
    event({ cause: 'Invented cause' }),
    event({}),
    event({ type: 'glowing' }),
    event({ round: 2 })
  ], [], 1)
  assert.deepEqual(items.map(i => i.icon.replace('i-lucide-', '')), ['swords', 'flame', 'skull', 'skull', 'sparkles'])
  assert.equal(items[0]!.by!.to, '/profiles/1')
  assert.equal(items[2]!.text, 'Invented cause')
  assert.equal(items[3]!.text, '死亡 · Died')
})

test('uhcTimeline: the winner line needs a death and one winning team', () => {
  const winner = team('a', { placement: 1 })
  const events = [event({ clock_s: 60 }), event({ type: 'glowing', clock_s: 90 })]
  const last = uhcTimeline(events, [winner], 1).at(-1)!
  assert.equal(last.highlight, true)
  assert.equal(last.time, '1:00')
  assert.deepEqual(last.people.map(p => p.name), ['test-a'])
  assert.equal(uhcTimeline(events, [winner, team('b', { placement: 1 })], 1).length, 2)
  assert.equal(uhcTimeline([events[1]!], [winner], 1).length, 1)
})

test('uhcTimeline: a lost connection ends its round without a winner line; another round keeps it', () => {
  const events = [1, 2].map(round => event({ round, clock_s: 60 }))
  events.push(event({ type: 'connection_lost', clock_s: 2625, clock_approx: true, video_url: 'https://youtu.be/AAAAAAAAAAA', video_s: 100 }))
  const winner = [team('a', { placement: 1 })]
  const items = uhcTimeline(events, winner, 1)
  assert.equal(items.length, 2)
  const last = items.at(-1)!
  assert.deepEqual([last.icon, last.text], ['i-lucide-wifi-off', '連線中斷 · Lost connection'])
  assert.deepEqual([last.time, last.rough, last.href], ['~43 min', true, 'https://youtu.be/AAAAAAAAAAA?t=90s'])
  assert.equal(uhcTimeline(events, winner, 2).at(-1)!.text, '獲勝 · Won')
})

test('uhcTimeline: a disqualified team is never the winner', () => {
  const events = [event({ clock_s: 60 })]
  const out = team('a', { placement: 1, disqualified: true })
  assert.equal(uhcTimeline(events, [out], 1).length, 1)
  assert.deepEqual(uhcTimeline(events, [out, team('b', { placement: 1 })], 1).at(-1)!.people.map(p => p.name), ['test-b'])
})

test('uhcAwardGroups: page order, shared awards, unknown last', () => {
  const award = (name: string, key: string, amount: number | null = null) =>
    ({ ...player(name), award: key, amount, detail: null })
  const groups = uhcAwardGroups([award('A', 'invented'), award('C', 'rich', 8), award('B', 'rich', 8), award('A', 'pvp_god')])
  assert.deepEqual(groups.map(g => g.award), ['pvp_god', 'rich', 'invented'])
  assert.deepEqual(groups[1]!.winners.map(w => [w.person.name, w.details]), [['B', '8'], ['C', '8']])
  assert.equal(groups[2]!.icon, 'i-lucide-award')
})

test('shiftHeadings: one level lower by default, nested without skips under a heading', () => {
  const levels = (tags: string[], under?: number) => {
    const tokens = tags.flatMap(tag => [{ type: 'heading_open', tag }, { type: 'heading_close', tag }])
    shiftHeadings(tokens, under)
    return tokens.map(t => t.tag)
  }
  const pairs = (...tags: string[]) => tags.flatMap(t => [t, t])
  assert.deepEqual(levels(['h1', 'h3', 'h6']), pairs('h2', 'h4', 'h6'))
  assert.deepEqual(levels(['h3'], 2), pairs('h3'))
  assert.deepEqual(levels(['h1', 'h3', 'h2'], 2), pairs('h3', 'h4', 'h4'))
  assert.deepEqual(levels(['h3', 'h1'], 2), pairs('h3', 'h3'))
})
