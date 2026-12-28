// node --import ./scripts/e2e-discord-stub.mjs .output/server/index.mjs   (pnpm e2e:local does this; nothing else should)
// The CTF submit route asks Discord whether the player is in the guild, and the login callback's link mode makes three calls
// (token, user, connections). The local test server has no real bot token or client secret and must never reach Discord,
// so this answers exactly those itself and refuses every other request to a Discord host.
// Seeded members (9000000000000000NN, NN below 20) are in the guild; any other id is not.
// The Minecraft route asks Mojang for each account's cape: the three seeded uuids are answered here (cape, no cape, 429)
// and every other request to a mojang.com host is refused.
const DISCORD = /discord/i // any host with "discord" in it, so discordapp.net or discord.com. (trailing dot) cannot slip through
const MEMBER_CALL = /^\/api\/v\d+\/guilds\/\d+\/members\/(\d+)$/
const SEEDED = /^9000000000000000[01]\d$/
// Login callback: the OAuth `code` is `<member id>-<scenario>` and the fake access token is `e2e.<code>`, so each call can tell who and what.
const CODE = /^(9\d{17})-(ok|taken|fail)$/
// Made-up ids in the real shapes: Twitch = numeric string, YouTube = 'UC' + 22 characters
export const SHARED_TWITCH_ID = '123456789'
const twitchId = id => `1${id.slice(-8)}`
const YOUTUBE_ID = 'UC' + 'a'.repeat(22)
const connection = (type, id, name, extra = {}) => ({ type, id, name, verified: true, revoked: false, visibility: 1, ...extra })
const CONNECTIONS = {
  // a hidden verified Twitch (kept), an unverified YouTube (ignored), a type we do not link (ignored)
  ok: id => [connection('twitch', twitchId(id), 'e2e_streamer', { visibility: 0 }), connection('youtube', YOUTUBE_ID, 'Unverified channel', { verified: false }), connection('steam', '1', 'steamer')],
  // a Twitch account another member already linked
  taken: () => [connection('twitch', SHARED_TWITCH_ID, 'shared_streamer')],
  fail: () => null
}
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

function callbackAnswer(method, pathname, init) {
  if (method === 'POST' && pathname === '/api/oauth2/token') {
    const code = new URLSearchParams(String(init.body)).get('code') ?? ''
    return CODE.test(code) ? json({ access_token: `e2e.${code}`, token_type: 'Bearer' }) : null
  }
  const [, id, scenario] = CODE.exec(String(init?.headers?.Authorization ?? '').replace('Bearer e2e.', '')) ?? []
  if (!id) return null
  if (pathname === '/api/v10/users/@me') return json({ id, username: `e2e_link_${id.slice(-2)}`, global_name: 'E2E Link', avatar: null })
  if (pathname === '/api/v10/users/@me/connections') {
    const list = CONNECTIONS[scenario](id)
    return list ? json(list) : json({ message: 'e2e: forced failure' }, 500)
  }
  return null
}

/** @param {string} url @param {RequestInit} [init] */
export function discordAnswer(url, init = {}) {
  const { hostname: host, pathname } = new URL(url)
  const hostname = host.replace(/\.$/, '')
  if (!DISCORD.test(hostname)) return null // not Discord: pass through
  if (hostname === 'discord.com') {
    const answer = callbackAnswer((init.method ?? 'GET').toUpperCase(), pathname, init)
    if (answer) return answer
  }
  const id = MEMBER_CALL.exec(pathname)?.[1]
  if (id === undefined) throw new Error(`e2e discord stub: refusing ${hostname}${pathname}`)
  return SEEDED.test(id) ? new Response('{}', { status: 200 }) : new Response('{"code":10007}', { status: 404 })
}

const MOJANG = /mojang\.com/i
const PROFILE_CALL = /^\/session\/minecraft\/profile\/([0-9a-f]+)$/
const profile = textures => json({ properties: [{ name: 'textures', value: btoa(JSON.stringify({ textures })) }] })
const PROFILES = {
  '00000000000040008000000000000001': () => profile({ CAPE: { url: 'http://textures.minecraft.net/texture/e2ecape' } }),
  '00000000000040008000000000000002': () => profile({}),
  '00000000000040008000000000000003': () => json({ error: 'e2e: rate limited' }, 429)
}

/** @param {string} url */
export function mojangAnswer(url) {
  const { hostname: host, pathname } = new URL(url)
  const hostname = host.replace(/\.$/, '')
  if (!MOJANG.test(hostname)) return null
  const answer = hostname === 'sessionserver.mojang.com' && PROFILES[PROFILE_CALL.exec(pathname)?.[1]]
  if (!answer) throw new Error(`e2e mojang stub: refusing ${hostname}${pathname}`)
  return answer()
}

export function stubFetch(real) {
  return async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    return discordAnswer(url, init) ?? mojangAnswer(url) ?? real(input, init)
  }
}

if (process.env.E2E_DISCORD_STUB === '1') globalThis.fetch = stubFetch(globalThis.fetch)
