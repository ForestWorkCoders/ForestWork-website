// scripts/discord-set-guild-profile.mjs
// Sets the BOT's own nickname and avatar in one server (PATCH /guilds/{id}/members/@me).
// It does not touch any member's profile and writes nothing to the database.
//
//   node --env-file=.env scripts/discord-set-guild-profile.mjs <GUILD_ID> <NICKNAME|-> [AVATAR_PATH|-] [--dry-run]
//
//   NICKNAME     new server nickname; "-" resets it to the bot's account name
//   AVATAR_PATH  .png / .jpg / .jpeg / .gif / .webp file; "-" resets the server avatar; omit to keep it
//   --dry-run    print what would be sent, call nothing
import fs from 'node:fs'
import path from 'node:path'

const MIME = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp' }
const RESET = '-'

const args = process.argv.slice(2)
const dryRun = args.includes('--dry-run')
const [guildId, nickArg, avatarArg] = args.filter(a => a !== '--dry-run')
const botToken = process.env.DISCORD_BOT_TOKEN

function fail(msg) {
  console.error(`[-] ${msg}`)
  process.exit(1)
}

if (!guildId || nickArg === undefined) {
  fail('Usage: node --env-file=.env scripts/discord-set-guild-profile.mjs <GUILD_ID> <NICKNAME|-> [AVATAR_PATH|-] [--dry-run]')
}
if (!botToken && !dryRun) fail('DISCORD_BOT_TOKEN is not set')

function avatarValue(arg) {
  if (arg === RESET) return null
  const mime = MIME[path.extname(arg).toLowerCase()]
  if (!mime) fail(`Unsupported avatar type: ${arg} (use ${Object.keys(MIME).join(', ')})`)
  if (!fs.existsSync(arg)) fail(`Avatar file not found: ${arg}`)
  return `data:${mime};base64,${fs.readFileSync(arg).toString('base64')}`
}

const payload = { nick: nickArg === RESET ? null : nickArg }
if (avatarArg !== undefined) payload.avatar = avatarValue(avatarArg)

if (dryRun) {
  const shown = { ...payload }
  if (typeof shown.avatar === 'string') shown.avatar = `${shown.avatar.slice(0, shown.avatar.indexOf(',') + 1)}… (${shown.avatar.length} chars)`
  console.log(`[dry-run] PATCH /guilds/${guildId}/members/@me`, JSON.stringify(shown))
  process.exit(0)
}

const res = await fetch(`https://discord.com/api/v10/guilds/${guildId}/members/@me`, {
  method: 'PATCH',
  headers: { 'Authorization': `Bot ${botToken}`, 'Content-Type': 'application/json' },
  body: JSON.stringify(payload),
  signal: AbortSignal.timeout(15000)
})

if (!res.ok) fail(`Discord returned ${res.status}: ${await res.text()}`)

const member = await res.json()
console.log(`[✔] Updated the bot's profile in server ${guildId}:`)
console.log(`    - nickname: ${member.nick ?? '(account name)'}`)
console.log(`    - server avatar hash: ${member.avatar ?? '(account avatar)'}`)
