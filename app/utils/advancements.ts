// The advancement tree, pure parts: layout, connectors, tabs, filter, keyboard moves.
import type { AdvancementNode } from '../types/minecraft.ts'

export interface Point { x: number, y: number }
/** x = depth, y = row (may be a half) */
export interface LayoutNode extends Point { id: string, parent: string | null }
export type AdvancementFilter = 'all' | 'earned' | 'missing'

type Link = Pick<LayoutNode, 'id' | 'parent'>
/** A laid-out set of subtrees: top and bottom row per depth, and every node's place */
interface Block { contour: Map<number, [number, number]>, pos: Map<string, Point> }

/** Moves `next` below what `block` already holds, as close as their shared depths allow, and adds it */
function append(block: Block, next: Block) {
  const gaps = [...next.contour].flatMap(([x, [top]]) => (block.contour.has(x) ? [block.contour.get(x)![1] + 1 - top] : []))
  const shift = gaps.length ? Math.max(...gaps) : 0
  for (const [x, [top, bottom]] of next.contour) {
    const [a, b] = block.contour.get(x) ?? [top + shift, bottom + shift]
    block.contour.set(x, [Math.min(a, top + shift), Math.max(b, bottom + shift)])
  }
  for (const [id, p] of next.pos) block.pos.set(id, { x: p.x, y: p.y + shift })
}

function stack(siblings: Link[], depth: number, childrenOf: Map<string, Link[]>): Block {
  const block: Block = { contour: new Map(), pos: new Map() }
  for (const node of siblings) append(block, subtree(node, depth, childrenOf))
  return block
}

function subtree(node: Link, depth: number, childrenOf: Map<string, Link[]>): Block {
  const children = childrenOf.get(node.id) ?? []
  const block = stack(children, depth + 1, childrenOf)
  // Parent centred between its first and last child; a leaf sits on row 0 until it is stacked
  const y = children.length ? (block.pos.get(children[0]!.id)!.y + block.pos.get(children.at(-1)!.id)!.y) / 2 : 0
  block.pos.set(node.id, { x: depth, y })
  block.contour.set(depth, [y, y])
  return block
}

/** Tidy tree of ONE tab, children in input order, the highest node on row 0 */
export function layout(nodes: Link[]): LayoutNode[] {
  const ids = new Set(nodes.map(n => n.id))
  const childrenOf = new Map<string, Link[]>()
  const roots: Link[] = []
  for (const node of nodes) {
    if (!node.parent || !ids.has(node.parent)) roots.push(node)
    else childrenOf.set(node.parent, [...childrenOf.get(node.parent) ?? [], node])
  }
  const { pos } = stack(roots, 0, childrenOf)
  const top = Math.min(...[...pos.values()].map(p => p.y))
  return nodes.filter(n => pos.has(n.id)).map(n => ({ id: n.id, parent: n.parent, x: pos.get(n.id)!.x, y: pos.get(n.id)!.y - top }))
}

/** SVG path between two shape centres (pixels): out of the parent, a rounded elbow halfway, into the child */
export function connector(from: Point, to: Point, column: number): string {
  const mid = from.x + column / 2
  const r = Math.min(9, Math.abs(to.y - from.y) / 2)
  const s = Math.sign(to.y - from.y)
  return `M${from.x + 30} ${from.y}H${mid - r}Q${mid} ${from.y} ${mid} ${from.y + s * r}V${to.y - s * r}Q${mid} ${to.y} ${mid + r} ${to.y}H${to.x - 30}`
}

const TAB_ORDER = ['mining', 'building', 'farming', 'husbandry', 'monsters', 'weaponry', 'biomes', 'adventure', 'redstone', 'enchanting', 'statistics', 'nether', 'potion', 'end', 'challenges']

const slug = (id: string) => id.slice(id.indexOf(':') + 1)

function tabRank(id: string) {
  const i = TAB_ORDER.indexOf(slug(id))
  return i < 0 ? TAB_ORDER.length : i
}

export interface AdvancementTab { id: string, icon: string, title_en: string, title_zh: string, total: number, earned: number }

/** A stored title in runs. Of Minecraft's codes, §m strikes the words up to §r; every other code is dropped */
export function titleRuns(title: string): { text: string, struck: boolean }[] {
  let struck = false
  // The odd parts are the codes
  return title.split(/(§.?)/).flatMap((part, i) => {
    if (i % 2) struck = part === '§m' || (struck && part !== '§r')
    return i % 2 || !part ? [] : [{ text: part, struck }]
  })
}

/** A title as plain text: codes removed, struck words kept */
export const plainTitle = (title: string) => titleRuns(title).map(r => r.text).join('')

/** The tab's label in one line */
export function tabName(tab: Pick<AdvancementTab, 'title_en' | 'title_zh'>): string {
  return [tab.title_zh, tab.title_en].map(plainTitle).filter(Boolean).join(' · ')
}

/** One entry per tab, named after its root node; the known tabs in their fixed order, then the others by id.
 * The `bacap` overview tab gets no entry; its nodes still count in the card's total */
export function tabSummaries(nodes: AdvancementNode[], earned: ReadonlyMap<string, string>): AdvancementTab[] {
  // Not Map.groupBy: Safari has it only from 17.4
  const byTab = new Map<string, AdvancementNode[]>()
  for (const node of nodes) {
    const list = byTab.get(node.tab)
    if (list) list.push(node)
    else byTab.set(node.tab, [node])
  }
  return [...byTab].filter(([id]) => slug(id) !== 'bacap').map(([id, list]) => {
    const { icon, title_en, title_zh } = rootOf(list)
    return { id, icon, title_en, title_zh, total: list.length, earned: list.filter(n => earned.has(n.id)).length }
  }).sort((a, b) => tabRank(a.id) - tabRank(b.id) || (a.id < b.id ? -1 : 1))
}

/** The node of a tab's list whose parent is not in it */
export function rootOf(list: AdvancementNode[]): AdvancementNode {
  const ids = new Set(list.map(n => n.id))
  return list.find(n => !n.parent || !ids.has(n.parent)) ?? list[0]!
}

export function matches(node: Pick<AdvancementNode, 'title_en' | 'title_zh'>, earned: boolean, filter: AdvancementFilter, query: string): boolean {
  if (filter !== 'all' && (filter === 'earned') !== earned) return false
  const q = query.trim().toLowerCase()
  return !q || [node.title_zh, node.title_en].some(t => plainTitle(t).toLowerCase().includes(q))
}

/** Where an arrow, Home or End takes the focus; the same id when there is nowhere to go */
export function move(nodes: LayoutNode[], currentId: string, key: string): string {
  const current = nodes.find(n => n.id === currentId)
  if (!current) return currentId
  const ordered = nodes.toSorted((a, b) => a.x - b.x || a.y - b.y)
  const column = ordered.filter(n => n.x === current.x)
  const i = column.indexOf(current)
  const targets: Record<string, () => string | null | undefined> = {
    ArrowLeft: () => current.parent,
    ArrowRight: () => nodes.find(n => n.parent === currentId)?.id,
    ArrowUp: () => column[i - 1]?.id,
    ArrowDown: () => column[i + 1]?.id,
    Home: () => ordered[0]?.id,
    End: () => ordered.at(-1)?.id
  }
  const target = targets[key]?.()
  return nodes.some(n => n.id === target) ? target! : currentId
}

export function iconUrl(base: string, icon: string): string {
  return `${base}/${encodeURIComponent(icon.replace(/^minecraft:/, ''))}.webp`
}

export const FRAME_LABELS = { task: '任務 · Task', goal: '目標 · Goal', challenge: '挑戰 · Challenge' } as const
