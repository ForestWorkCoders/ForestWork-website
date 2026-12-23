// server/api/activities/auth.post.ts
import { serverSupabaseServiceRole } from '#supabase/server'
import { discordAvatarUrl, toAvatarHash } from '../../utils/discordAvatar'
import { sealSessionData, ACTIVITY_TICKET_TTL } from '../../utils/session'

interface AuthBody {
  code?: string
}

export default defineEventHandler(async (event) => {
  const body = await readBody<AuthBody>(event)
  const code = String(body?.code || '').trim()

  if (!code) {
    throw createError({ statusCode: 400, statusMessage: 'Missing authorization code from Discord Activity SDK.' })
  }

  const clientId = process.env.DISCORD_CLIENT_ID || process.env.DISCORD_APPLICATION_ID
  const clientSecret = process.env.DISCORD_CLIENT_SECRET

  if (!clientId) {
    console.error('[-] Missing DISCORD_CLIENT_ID or DISCORD_APPLICATION_ID')
    throw createError({ statusCode: 500, statusMessage: 'CONFIG_ERR: Missing DISCORD_APPLICATION_ID' })
  }
  if (!clientSecret) {
    console.error('[-] Missing DISCORD_CLIENT_SECRET on Vercel Environment Variables')
    throw createError({ statusCode: 500, statusMessage: 'CONFIG_ERR: Missing DISCORD_CLIENT_SECRET' })
  }

  // 1. 向 Discord 交换 access_token
  // 注意：对于 Embedded App SDK 生成的 code，不需要也不能传常规网页的 redirect_uri
  const tokenRes = await fetch('https://discord.com/api/oauth2/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      grant_type: 'authorization_code',
      code
    }),
    signal: AbortSignal.timeout(8000)
  })

  if (!tokenRes.ok) {
    const errorText = await tokenRes.text()
    console.error('[-] Activity Token Exchange Failed:', errorText)
    throw createError({ statusCode: 401, statusMessage: `Discord token exchange rejected: ${errorText}` })
  }

  const tokenData = await tokenRes.json()

  // 2. 携带 token 抓取当前真实 Discord 用户画像
  const userRes = await fetch('https://discord.com/api/v10/users/@me', {
    headers: { Authorization: `Bearer ${tokenData.access_token}` },
    signal: AbortSignal.timeout(8000)
  })

  if (!userRes.ok) {
    throw createError({ statusCode: 401, statusMessage: 'Failed to fetch Discord user profile.' })
  }

  const user = await userRes.json()

  // 3. The database keeps the avatar hash; the session and the response carry the CDN URL
  const avatarHash = toAvatarHash(user.avatar)
  const avatarUrl = discordAvatarUrl(user.id, avatarHash)

  const rawUsername = String(user.username || '').trim().toLowerCase()
  const rawNickname = user.global_name ? String(user.global_name).trim() : rawUsername

  // 4. 核心好品味：顺手无缝沉淀进全站公共名册 public.discord_users
  try {
    const supabase = await serverSupabaseServiceRole(event)
    await supabase
      .schema('public')
      .from('discord_users')
      .upsert({
        discord_id: user.id, // 保持字符串纯度防精度截断
        username: rawUsername,
        global_name: rawNickname,
        avatar: avatarHash
      }, {
        onConflict: 'discord_id'
      })
    console.log(`[+] [Activity Auth] 成功同步玩家檔案: ${rawUsername} (${user.id})`)
  } catch (e) {
    const err = e as { code?: string, message?: string, details?: string }
    console.error('[-] [Activity Auth] Participant名冊寫入失敗:', {
      code: err.code,
      message: err.message,
      details: err.details
    })
  }

  const authTicket = sealSessionData({
    id: user.id,
    username: rawUsername,
    global_name: rawNickname,
    avatar: avatarUrl
  }, ACTIVITY_TICKET_TTL)

  // 5. 吐出纯净的操作员会话实体
  return {
    success: true,
    authTicket,
    user: {
      id: String(user.id),
      username: rawUsername,
      global_name: rawNickname,
      avatar: avatarUrl
    }
  }
})
