// server/discord/utils.ts
import type { Json } from '~/types/database.types'

// ForestWork share image, used as the author/footer icon on bot embeds. Served from public/images/share.
export const FORESTWORK_ICON_URL = 'https://forestwork.vercel.app/images/share/forestwork-share.png'

// Only the parts of a Discord interaction payload the bot reads (the webhook body is untyped JSON).
export interface DiscordUser {
  id: string
  username?: string
  bot?: boolean
  global_name?: string | null
  avatar?: string | null
}

export interface DiscordOption {
  name: string
  focused?: boolean
  value?: string | number | boolean
  options?: DiscordOption[]
}

export interface DiscordComponent {
  custom_id?: string
  value?: string
  values?: string[]
  component?: DiscordComponent
  components?: DiscordComponent[]
}

export interface DiscordAttachment {
  url: string
  filename?: string
  content_type?: string
  size?: number
}

export interface DiscordInteraction {
  id: string
  application_id: string
  token: string
  channel_id?: string
  guild_id?: string
  channel?: { type?: number }
  user?: DiscordUser
  member?: {
    nick?: string | null
    permissions?: string
    roles?: string[]
    user?: DiscordUser
  }
  data?: {
    name?: string
    custom_id?: string
    target_id?: string
    options?: DiscordOption[]
    components?: DiscordComponent[]
    resolved?: {
      users?: Record<string, DiscordUser>
      members?: Record<string, { nick?: string | null }>
      attachments?: Record<string, DiscordAttachment>
    }
  }
}

/** The user who ran the command: guild member first, DM user otherwise. */
export function callerIdOf(interaction: DiscordInteraction): string {
  return interaction.member?.user?.id || interaction.user?.id || ''
}

/**
 * Discord IDs are bigint columns. The generated types say `number`, but a snowflake is above 2^53,
 * so the id must reach PostgREST as its decimal string. This is the one place that cast lives.
 */
export function dbId(id: string): number {
  return id as unknown as number
}

/** Narrow a jsonb column that holds a `{ name: number }` map (attributes, skills). */
export function asNumberMap(value: Json | undefined): Record<string, number> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, number> : {}
}

export function getInteractionOption<T = string | number | boolean>(interaction: DiscordInteraction, name: string): T | undefined {
  const options = interaction.data?.options
  if (!Array.isArray(options)) return undefined
  const target = options.find(opt => opt.name === name)
  return target ? (target.value as T) : undefined
}

/**
 * 健壮的候选项切分器：
 * 1. 优先支持中英文逗号、分号或换行分隔（项内部空格天然保留）
 * 2. 次选支持引号包裹语法："Chili Crab" "Fried Rice" Pizza
 */
export function tokenizeChoices(input: string): string[] {
  const text = input.trim()
  if (!text) return []

  // 场景 A: 存在显式分隔符 (英文逗号, 中文逗号, 分号, 换行)
  if (/[,，;\n]/.test(text)) {
    return text
      .split(/[,，;\n]+/)
      .map(item => item.trim().replace(/^["']|["']$/g, '')) // 清除可能残留的引号
      .filter(item => item.length > 0)
  }

  // 场景 B: 靠空格隔开，但部分项被单/双引号包裹
  // 匹配: "带空格的内容" 或 '带空格的内容' 或 普通不带空格的连续字符
  const regex = /"([^"]+)"|'([^']+)'|(\S+)/g
  const matches: string[] = []
  let match: RegExpExecArray | null

  while ((match = regex.exec(text)) !== null) {
    // match[1] 是双引号捕获组, match[2] 是单引号捕获组, match[3] 是裸词
    const item = (match[1] || match[2] || match[3] || '').trim()
    if (item) {
      matches.push(item)
    }
  }

  return matches
}
