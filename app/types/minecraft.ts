/** GET /api/members/:id/minecraft, as server/utils/minecraft.ts sends it. */
export interface MinecraftAccount {
  uuid: string
  name: string
  /** Cape texture URL on textures.minecraft.net; null when there is none or Mojang could not say */
  cape: string | null
  /** Only the seasons this account played, ascending */
  smp: MinecraftSeason[]
}

export interface MinecraftSeason {
  season: number
  mc_version: string | null
  pack_version: string | null
  started_on: string | null
  ended_on: string | null
  play_time_hours: number
  mob_kills: number
  player_kills: number
  deaths: number
  sprint_km: number
  walk_km: number
  elytra_km: number
  mined_diamond: number
  mined_iron: number
  mined_gold: number
  mined_coal: number
  mined_ancient_debris: number
  advancements_earned: number
  advancements_total: number
}
