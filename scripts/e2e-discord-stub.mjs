// node --import ./scripts/e2e-discord-stub.mjs .output/server/index.mjs   (pnpm e2e:local does this; nothing else should)
// The CTF submit route asks Discord whether the player is in the guild. The local test server has no real bot token and must
// never reach Discord, so this answers that one call itself and refuses every other request to a Discord host.
// Seeded members (9000000000000000NN, NN below 20) are in the guild; any other id is not.
const DISCORD = /discord/i // any host with "discord" in it, so discordapp.net or discord.com. (trailing dot) cannot slip through
const MEMBER_CALL = /^\/api\/v\d+\/guilds\/\d+\/members\/(\d+)$/
const SEEDED = /^9000000000000000[01]\d$/

export function discordAnswer(url) {
  const { hostname: host, pathname } = new URL(url)
  const hostname = host.replace(/\.$/, '')
  if (!DISCORD.test(hostname)) return null // not Discord: pass through
  const id = MEMBER_CALL.exec(pathname)?.[1]
  if (id === undefined) throw new Error(`e2e discord stub: refusing ${hostname}${pathname}`)
  return SEEDED.test(id) ? new Response('{}', { status: 200 }) : new Response('{"code":10007}', { status: 404 })
}

export function stubFetch(real) {
  return async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    return discordAnswer(url) ?? real(input, init)
  }
}

if (process.env.E2E_DISCORD_STUB === '1') globalThis.fetch = stubFetch(globalThis.fetch)
