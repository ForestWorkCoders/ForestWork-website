// The Minecraft functions' jsonb -> what the page may see. Built field by field: unknown keys never pass through.
import type { AdvancementFrame, AdvancementNode, MinecraftAccount, MinecraftSeason, Unlock } from '../../app/types/minecraft.ts'
import { num, str } from './memberProfile.ts'

type Row = Record<string, unknown>

const rows = (v: unknown): Row[] => (Array.isArray(v) ? v.filter(r => !!r && typeof r === 'object') : [])

/** No figure stays null: 0 would claim the player never did it */
const optional = (v: unknown): number | null => (v === null || v === undefined ? null : num(v))

const toSeason = (r: Row): MinecraftSeason => ({
  season: num(r.season),
  mc_version: str(r.mc_version),
  pack_version: str(r.pack_version),
  started_on: str(r.started_on),
  ended_on: str(r.ended_on),
  play_time_hours: num(r.play_time_hours),
  mob_kills: num(r.mob_kills),
  player_kills: num(r.player_kills),
  deaths: num(r.deaths),
  sprint_km: num(r.sprint_km),
  walk_km: num(r.walk_km),
  elytra_km: num(r.elytra_km),
  swim_km: optional(r.swim_km),
  boat_km: optional(r.boat_km),
  horse_km: optional(r.horse_km),
  pig_km: optional(r.pig_km),
  minecart_km: optional(r.minecart_km),
  crouch_km: optional(r.crouch_km),
  villager_trades: optional(r.villager_trades),
  jumps: optional(r.jumps),
  fish_caught: optional(r.fish_caught),
  ender_dragon_kills: optional(r.ender_dragon_kills),
  wither_kills: optional(r.wither_kills),
  elder_guardian_kills: optional(r.elder_guardian_kills),
  warden_kills: optional(r.warden_kills),
  mined_diamond: num(r.mined_diamond),
  mined_iron: num(r.mined_iron),
  mined_gold: num(r.mined_gold),
  mined_coal: num(r.mined_coal),
  mined_ancient_debris: num(r.mined_ancient_debris),
  advancements_earned: num(r.advancements_earned),
  advancements_total: num(r.advancements_total)
})

/** Keeps the database's order (most play time first). An entry without a uuid is dropped. */
export function toMinecraftAccounts(data: unknown): Omit<MinecraftAccount, 'cape'>[] {
  return rows(data).flatMap((a) => {
    const uuid = str(a.uuid)
    return uuid ? [{ uuid, name: str(a.name) ?? '', smp: rows(a.smp).map(toSeason) }] : []
  })
}

const FRAMES: AdvancementFrame[] = ['task', 'goal', 'challenge']

const toNode = (r: Row): AdvancementNode => ({
  id: str(r.id) ?? '',
  tab: str(r.tab) ?? '',
  parent: str(r.parent),
  frame: FRAMES.find(f => f === r.frame) ?? 'task',
  icon: str(r.icon) ?? '',
  hidden: r.hidden === true,
  title_en: str(r.title_en) ?? '',
  title_zh: str(r.title_zh) ?? '',
  description_en: str(r.description_en) ?? '',
  description_zh: str(r.description_zh) ?? '',
  players: num(r.players)
})

/** public.smp_season_tree() jsonb. A node without an id is dropped. */
export function toSeasonTree(data: unknown): { players: number, nodes: AdvancementNode[] } {
  const tree = (data ?? {}) as Row
  return { players: num(tree.players), nodes: rows(tree.nodes).map(toNode).filter(n => n.id) }
}

/** public.member_smp_unlocks() jsonb */
export function toUnlocks(data: unknown): Unlock[] {
  if (!Array.isArray(data)) return []
  return data.flatMap((pair): Unlock[] => {
    const [id, at] = Array.isArray(pair) ? pair : []
    return str(id) && str(at) ? [[id, at]] : []
  })
}

/** A positive season number that fits the integer column, else null */
export function toSeasonNumber(v: unknown): number | null {
  return typeof v === 'string' && /^[1-9]\d{0,8}$/.test(v) ? Number(v) : null
}

export const isUuid = (v: unknown): v is string =>
  typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)

/** The configured base, else the SMP folder of the Supabase public bucket. No trailing slash. (env NUXT_MINECRAFT_ICONS_BASE_URL) */
export function minecraftIconsBaseUrl(configured: string | undefined, supabaseUrl: string | undefined): string {
  const base = configured || `${(supabaseUrl ?? '').replace(/\/+$/, '')}/storage/v1/object/public/minecraft-icons/SMP`
  return base.replace(/\/+$/, '')
}

/** The cape in a session-server profile. Throws on a malformed profile; null when there is no usable cape. */
export function parseCape(profile: unknown): string | null {
  const { properties } = profile as { properties: { name: string, value: string }[] }
  const { textures } = JSON.parse(atob(properties.find(p => p.name === 'textures')!.value))
  if (!textures.CAPE) return null
  const { protocol, hostname, pathname } = new URL(textures.CAPE.url)
  if (!['http:', 'https:'].includes(protocol) || hostname !== 'textures.minecraft.net') return null
  return `https://textures.minecraft.net${pathname}` // Mojang sends http
}

export async function fetchCape(uuid: string): Promise<string | null> {
  const res = await fetch(`https://sessionserver.mojang.com/session/minecraft/profile/${uuid.replaceAll('-', '')}`, {
    signal: AbortSignal.timeout(1500)
  })
  if (res.status !== 200) throw new Error(`Mojang profile lookup answered ${res.status}`)
  return parseCape(await res.json())
}

/** A failed lookup costs that account its cape, never its stats */
export function withCapes(accounts: Omit<MinecraftAccount, 'cape'>[], lookup: (uuid: string) => Promise<string | null>): Promise<MinecraftAccount[]> {
  return Promise.all(accounts.map(async (a) => {
    const cape = await lookup(a.uuid).catch((error: Error) => {
      console.warn('[Member Minecraft] cape lookup failed:', error.message)
      return null
    })
    return { ...a, cape }
  }))
}
