// Run with: pnpm test  (node's built-in test runner). Invented advancements only.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { connector, iconUrl, layout, matches, move, plainTitle, rootOf, tabName, tabSummaries, titleRuns } from '../app/utils/advancements.ts'
import { formatTaipeiDate } from '../app/utils/date.ts'
import { isUuid, minecraftIconsBaseUrl, toSeasonNumber, toSeasonTree, toUnlocks } from '../server/utils/minecraft.ts'
import type { AdvancementNode } from '../app/types/minecraft.ts'

const link = (id: string, parent: string | null = null) => ({ id, parent })
const node = (id: string, tab: string, parent: string | null = null): AdvancementNode => ({
  id, tab, parent, frame: 'task', icon: 'minecraft:stone', hidden: false, title_en: `T ${id}`, title_zh: `測 ${id}`, description_en: '', description_zh: '', players: 0
})

// r -> a -> (a1, a2, a3), r -> b -> b1, r -> c
const TREE = [link('r'), link('a', 'r'), link('a1', 'a'), link('a2', 'a'), link('a3', 'a'), link('b', 'r'), link('b1', 'b'), link('c', 'r')]
const places = layout(TREE)
const at = (id: string) => places.find(p => p.id === id)!

test('layout: depth is x, children keep their order, parents are centred, the top row is 0', () => {
  assert.deepEqual(TREE.map(n => at(n.id).x), [0, 1, 2, 2, 2, 1, 2, 1])
  assert.ok(at('a1').y < at('a2').y && at('a2').y < at('a3').y)
  assert.ok(at('a').y < at('b').y && at('b').y < at('c').y)
  assert.equal(at('a').y, (at('a1').y + at('a3').y) / 2)
  assert.equal(at('r').y, (at('a').y + at('c').y) / 2)
  assert.equal(Math.min(...places.map(p => p.y)), 0)
  assert.deepEqual(layout(TREE), places)
})

test('layout: no two nodes of one depth are closer than a row, also in a lopsided tree', () => {
  const deep = [link('r'), link('a', 'r'), link('b', 'r'), link('b1', 'b'), link('b2', 'b'), link('b3', 'b'), link('b4', 'b'), link('c', 'r'), link('c1', 'c')]
  for (const list of [places, layout(deep)]) {
    for (const a of list) {
      for (const b of list) assert.ok(a === b || a.x !== b.x || Math.abs(a.y - b.y) >= 1, `${a.id} overlaps ${b.id}`)
    }
  }
})

test('connector: a straight line on one row, rounded corners between rows', () => {
  assert.equal(connector({ x: 68, y: 44 }, { x: 182, y: 44 }, 114), 'M98 44H125Q125 44 125 44V44Q125 44 125 44H152')
  assert.equal(connector({ x: 68, y: 44 }, { x: 182, y: 139 }, 114), 'M98 44H116Q125 44 125 53V130Q125 139 134 139H152')
})

test('tabSummaries: fixed order, unknown slugs after by id, titles from the root, earned counts', () => {
  const nodes = [
    node('z', 'test:zzz'), node('o', 'test:other'), node('b', 'test:bacap'),
    node('m2', 'test:mining', 'm'), node('m', 'test:mining'), node('g', 'x:building')
  ]
  const tabs = tabSummaries(nodes, new Map([['m2', 'x'], ['b', 'x']]))
  assert.deepEqual(tabs.map(t => t.id), ['test:mining', 'x:building', 'test:bacap', 'test:other', 'test:zzz'])
  assert.deepEqual(tabs[0], { id: 'test:mining', icon: 'minecraft:stone', title_en: 'T m', title_zh: '測 m', total: 2, earned: 1 })
  assert.equal(rootOf(nodes.filter(n => n.tab === 'test:mining')).id, 'm')
})

test('tabName: both titles, one when the other is empty; the overview tab has its own label', () => {
  const tab = { id: 'test:mining', title_en: 'Mining', title_zh: '採礦' }
  assert.equal(tabName(tab), '採礦 · Mining')
  assert.equal(tabName({ ...tab, title_zh: '' }), 'Mining')
  assert.equal(tabName({ ...tab, id: 'blazeandcave:bacap' }), '總覽 · BACAP')
})

test('titleRuns: §m strikes up to §r, other codes are dropped, no § is left', () => {
  assert.deepEqual(titleRuns('測§m舊§r試'), [{ text: '測', struck: false }, { text: '舊', struck: true }, { text: '試', struck: false }])
  assert.deepEqual(titleRuns('§aMade §mUp§l Word'), [{ text: 'Made ', struck: false }, { text: 'Up', struck: true }, { text: ' Word', struck: true }])
  assert.equal(plainTitle('Made §mUp§r Word§'), 'Made Up Word')
  assert.deepEqual(titleRuns(''), [])
  const n = { title_en: 'Made §mUp§r Word', title_zh: '測§m舊§r試' }
  for (const q of ['up', 'word', 'up word', '舊試']) assert.equal(matches(n, true, 'all', q), true, q)
  assert.equal(tabName({ id: 'test:x', ...n }), '測舊試 · Made Up Word')
})

test('matches: the filter and the search must both pass; either title, any case', () => {
  const n = { title_en: 'Iron Age', title_zh: '鐵器時代' }
  assert.equal(matches(n, true, 'all', ''), true)
  assert.equal(matches(n, true, 'earned', ' iron '), true)
  assert.equal(matches(n, false, 'missing', '鐵器'), true)
  assert.equal(matches(n, false, 'earned', ''), false)
  assert.equal(matches(n, true, 'missing', ''), false)
  assert.equal(matches(n, true, 'all', 'gold'), false)
})

test('move: parent, first child, same depth by y, first and last; nowhere to go stays', () => {
  const to = (from: string, key: string) => move(places, from, key)
  assert.equal(to('a', 'ArrowLeft'), 'r')
  assert.equal(to('r', 'ArrowRight'), 'a')
  assert.equal(to('b', 'ArrowUp'), 'a')
  assert.equal(to('b', 'ArrowDown'), 'c')
  assert.equal(to('a3', 'ArrowDown'), 'b1')
  assert.equal(to('b1', 'Home'), 'r')
  assert.equal(to('r', 'End'), 'b1')
  for (const [id, key] of [['r', 'ArrowLeft'], ['c', 'ArrowRight'], ['a', 'ArrowUp'], ['c', 'ArrowDown'], ['r', 'x']] as const) assert.equal(to(id, key), id, `${id} ${key}`)
})

test('formatTaipeiDate: the day in UTC+8; null without a date', () => {
  assert.equal(formatTaipeiDate('2023-10-10T20:00:00+00:00'), '2023年10月11日')
  assert.equal(formatTaipeiDate(undefined), null)
  assert.equal(formatTaipeiDate('junk'), null)
})

test('toSeasonTree: field by field, unknown keys and nodes without id are dropped', () => {
  const clean = node('a', 'test:mining')
  const out = toSeasonTree({ players: '3', secret: 1, nodes: [{ ...clean, discord_id: '900000000000000001', players: '2' }, { tab: 'x' }, null] })
  assert.deepEqual(out, { players: 3, nodes: [{ ...clean, players: 2 }] })
  assert.equal(toSeasonTree({ nodes: [{ id: 'a', frame: 'nope', hidden: 'yes' }] }).nodes[0]!.frame, 'task')
  for (const bad of [null, undefined, 'x', []]) assert.deepEqual(toSeasonTree(bad), { players: 0, nodes: [] })
})

test('toUnlocks, toSeasonNumber, isUuid: junk is refused', () => {
  assert.deepEqual(toUnlocks([['a', 't', 'extra'], ['b'], 'c', null]), [['a', 't']])
  assert.deepEqual(toUnlocks(null), [])
  assert.equal(toSeasonNumber('3'), 3)
  for (const bad of ['0', '-1', '1.5', 'x', '', '9999999999', undefined, ['1']]) assert.equal(toSeasonNumber(bad), null, String(bad))
  assert.equal(isUuid('00000000-0000-4000-8000-000000000001'), true)
  for (const bad of ['x', '00000000000040008000000000000001', undefined]) assert.equal(isUuid(bad), false)
})

test('icon base and icon URL', () => {
  assert.equal(minecraftIconsBaseUrl('', 'http://127.0.0.1:54421/'), 'http://127.0.0.1:54421/storage/v1/object/public/minecraft-icons/SMP')
  assert.equal(minecraftIconsBaseUrl('https://cdn.example.org/icons/', undefined), 'https://cdn.example.org/icons')
  assert.equal(iconUrl('https://cdn.example.org/i', 'minecraft:oak_log'), 'https://cdn.example.org/i/oak_log.webp')
  assert.equal(iconUrl('b', 'mod:a/b'), 'b/mod%3Aa%2Fb.webp')
})
