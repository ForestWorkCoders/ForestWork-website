// server/api/auth/discord/callback.get.ts
import { createClient } from '@supabase/supabase-js'
import { discordAvatarUrl, toAvatarHash } from '../../../utils/discordAvatar'
import { parseOAuthState, pickLinkable, upsertLinks, withFlag } from '../../../utils/linkedAccounts'
import { sealSessionData, WEB_SESSION_TTL, sanitizeRedirect, SESSION_COOKIE_NAME, OAUTH_STATE_COOKIE } from '../../../utils/session'

export default defineEventHandler(async (event) => {
  const query = getQuery(event)
  const code = String(query.code || '').trim()

  // The state must match the one login.ts saved for this browser, or the code isn't ours to use
  // (stops login CSRF). On a mismatch or an expired cookie, start the login again.
  const saved = getCookie(event, OAUTH_STATE_COOKIE) || ''
  deleteCookie(event, OAUTH_STATE_COOKIE, { path: '/api/auth/discord' })
  const { state: savedState, returnTo: savedReturn, link } = parseOAuthState(saved)
  const returnTo = sanitizeRedirect(savedReturn)
  if (!savedState || savedState !== String(query.state || '')) {
    // Start again, keeping the page the user came from (and the link mode)
    return sendRedirect(event, `/api/auth/discord/login?redirect=${encodeURIComponent(returnTo)}${link ? '&link=1' : ''}`)
  }

  // A silent refresh (prompt=none) comes back with an error and no code when Discord needs the member to consent again
  if (!code && link) return sendRedirect(event, withFlag(returnTo, 'link', 'error'))
  if (!code) {
    throw createError({ statusCode: 400, statusMessage: 'Missing authorization code from Discord callback.' })
  }

  // 1. 换取 Token 并抓取 Discord 真实画像
  const clientId = (process.env.DISCORD_APPLICATION_ID || '').trim().replace(/^["']|["']$/g, '')
  const clientSecret = (process.env.DISCORD_CLIENT_SECRET || '').trim().replace(/^["']|["']$/g, '')
  const redirectUri = (process.env.DISCORD_REDIRECT_URI || '').trim().replace(/^["']|["']$/g, '')

  if (!clientId || !clientSecret || !redirectUri) {
    throw createError({
      statusCode: 500,
      statusMessage: `FATAL: Missing environment variables! clientId=${!!clientId}, clientSecret=${!!clientSecret}, redirectUri=${!!redirectUri}`
    })
  }

  const basicAuth = Buffer.from(`${clientId}:${clientSecret}`).toString('base64')

  const tokenRes = await fetch('https://discord.com/api/oauth2/token', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      'Authorization': `Basic ${basicAuth}`
    },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      redirect_uri: redirectUri
    }),
    signal: AbortSignal.timeout(8000)
  })

  if (!tokenRes.ok) {
    const errorText = await tokenRes.text()
    // 拋出 HTTP 錯誤，Nuxt 會直接在瀏覽器呈現詳細報錯面板
    throw createError({
      statusCode: tokenRes.status,
      statusMessage: `Discord OAuth Rejected: ${errorText}`
    })
  }

  const tokenData = await tokenRes.json()

  const userRes = await fetch('https://discord.com/api/v10/users/@me', {
    headers: { Authorization: `Bearer ${tokenData.access_token}` },
    signal: AbortSignal.timeout(8000)
  })

  if (!userRes.ok) {
    const userErr = await userRes.text()
    throw createError({
      statusCode: userRes.status,
      statusMessage: `Discord Profile Fetch Failed: ${userErr}`
    })
  }

  const user = await userRes.json()

  // 2. The database keeps the avatar hash; the session carries the CDN URL (default avatar when there is no hash)
  const avatarHash = toAvatarHash(user.avatar)
  const avatarUrl = discordAvatarUrl(user.id, avatarHash)

  const rawUsername = String(user.username || '').trim().toLowerCase()
  const rawNickname = user.global_name ? String(user.global_name).trim() : rawUsername

  // 3. ★ 核心好品味：无状态客户端直连，就地 UPSERT 进全站公用的 discord_users！
  //    Only profile fields are written here; server_nick / in_guild belong to the member sync.
  const supabase = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)

  const { error: upsertError } = await supabase
    .from('discord_users')
    .upsert({
      discord_id: user.id,
      username: rawUsername, // ★ 永遠、純粹是唯一 handle（如 eaglepb2）
      global_name: rawNickname, // ★ 真正的社交暱稱獨立入庫（如 鷹の紅石指令部）
      avatar: avatarHash
    }, {
      onConflict: 'discord_id'
    })

  if (upsertError) {
    console.error('[AUTH] Participant upsert failed:', upsertError.message)
  }

  // 4. 签发轻量 HttpOnly Cookie
  const sessionToken = sealSessionData({
    id: user.id,
    username: rawUsername,
    global_name: rawNickname,
    avatar: avatarUrl
  }, WEB_SESSION_TTL)

  setCookie(event, SESSION_COOKIE_NAME, sessionToken, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: WEB_SESSION_TTL,
    path: '/'
  })

  // 5. Link mode: read the member's Twitch / YouTube connections with the same token. The token is dropped afterwards.
  //    A failure here never blocks the sign-in.
  if (!link) return sendRedirect(event, returnTo)
  try {
    const connRes = await fetch('https://discord.com/api/v10/users/@me/connections', {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
      signal: AbortSignal.timeout(8000)
    })
    if (!connRes.ok) throw new Error(`HTTP ${connRes.status}`)
    const { linked, taken, noprofile } = await upsertLinks(supabase, String(user.id), pickLinkable(await connRes.json()))
    const done = withFlag(returnTo, 'linked', linked.join(',') || 'none')
    if (noprofile.length) return sendRedirect(event, withFlag(done, 'link', 'noprofile'))
    return sendRedirect(event, taken.length ? withFlag(done, 'link', 'taken') : done)
  } catch (err) {
    console.error('[AUTH] Linking accounts failed:', err instanceof Error ? err.message : 'error')
    return sendRedirect(event, withFlag(returnTo, 'link', 'error'))
  }
})
