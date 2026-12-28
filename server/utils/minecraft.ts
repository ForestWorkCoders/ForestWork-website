// public.member_minecraft() jsonb -> what the page may see. Built field by field: unknown keys never pass through.
import type { MinecraftAccount, MinecraftSeason } from '../../app/types/minecraft.ts'
import { num, str } from './memberProfile.ts'

type Row = Record<string, unknown>

const rows = (v: unknown): Row[] => (Array.isArray(v) ? v.filter(r => !!r && typeof r === 'object') : [])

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
