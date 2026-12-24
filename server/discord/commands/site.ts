// server/discord/commands/site.ts
import type { H3Event } from 'h3'
import type { DiscordInteraction } from '../utils'

export const SITE_URL = 'https://forestwork.vercel.app'

export async function handleSite(_interaction: DiscordInteraction, _event: H3Event) {
  return {
    type: 4,
    data: {
      content: `🌲 **林間小鎮官方賽事平台**：${SITE_URL}`
    }
  }
}
