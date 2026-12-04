// Discord link previews (WL24). Discord's crawler never runs JavaScript, so every check reads the SERVER HTML with a
// plain GET (request fixture, no browser): the page's own `discord:component-embed` card must be in it, parse as JSON
// and carry the page's title. Read-only; nothing here follows a link to Discord.
import { type APIRequestContext } from '@playwright/test'
import { test, expect } from './fixtures'
import { firstTournament, get, html } from './helpers'

const DEFAULT_TITLE = '林間小鎮 · ForestWork'
const ZERO_ID = '00000000-0000-0000-0000-000000000000'

const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: String.fromCharCode(34) }
const decode = (s: string) => s.replace(/&(#x[0-9a-f]+|#[0-9]+|amp|lt|gt|quot);/gi, (_, e: string) =>
  e[0] === '#' ? String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : NAMED[e.toLowerCase()])
const pageTitle = (body: string) => decode(body.match(/<title>([^<]*)<\/title>/)![1])

type Node = { type: number, content?: string, url?: string, components?: Node[], accessory?: Node }
const walk = (n: Node): Node[] => [n, ...[...(n.components ?? []), ...(n.accessory ? [n.accessory] : [])].flatMap(walk)]

/** The card in the server HTML: exactly one script entry, valid JSON, in Discord's component shape. */
function card(body: string) {
  const entries = [...body.matchAll(/<script[^>]*id="discord:component-embed"[^>]*>([\s\S]*?)<\/script>/g)]
  expect(entries, 'discord:component-embed entries').toHaveLength(1)
  const payload = JSON.parse(entries[0][1])
  expect(payload.component.type).toBe(17)
  const all = walk(payload.component)
  const text = all.find(n => n.type === 10)!.content!
  const [heading, ...rest] = text.split('\n')
  expect(heading).toMatch(/^# /)
  return {
    title: heading.slice(2),
    description: rest.join('\n'),
    buttons: all.filter(n => n.type === 2).map(n => n.url!),
    banner: all.some(n => n.type === 12),
    thumbnail: all.some(n => n.type === 11)
  }
}

/** A page card: its title is the page's <title>, and the first button leads back to this very page. */
async function expectPageCard(request: APIRequestContext, path: string) {
  const body = await html(request, path)
  const c = card(body)
  expect(c.title).toBe(pageTitle(body))
  expect(c.title).not.toBe(DEFAULT_TITLE)
  expect(new URL(c.buttons[0]).pathname).toBe(path)
  expect(c.description.length).toBeGreaterThan(0)
  return c
}

test.describe('discord embeds (server HTML)', () => {
  test('DC-01 home, CTF and a Mahjong tournament keep their own cards', async ({ request }) => {
    const home = card(await html(request, '/'))
    expect(home.title).toBe(DEFAULT_TITLE)
    expect(home.banner).toBe(true)
    expect(home.buttons).toHaveLength(3)

    expect(card(await html(request, '/games/ctf')).title).toBe('FORESTWORK // CTF MAINFRAME')

    const t = await firstTournament(request, 'mahjongsoul')
    const body = await html(request, t)
    const mj = card(body)
    expect(`${mj.title} · ForestWork Mahjong`).toBe(pageTitle(body))
    expect(mj.thumbnail).toBe(true)
    expect(new URL(mj.buttons[0]).pathname).toBe(t)
  })

  test('DC-02 Gartic Phone list has its own card', async ({ request }) => {
    const c = await expectPageCard(request, '/games/garticphone')
    expect(c.title).toBe('林間靈魂繪師 · ForestWork')
  })

  test('DC-03 a Gartic Phone album card names the album', async ({ request }) => {
    const id = (await html(request, '/games/garticphone')).match(/href="\/games\/garticphone\/([0-9]{4}-[0-9]{2}-phase_[0-9]+)"/)![1]
    const c = await expectPageCard(request, `/games/garticphone/${id}`)
    expect(c.title).toMatch(/^\d{4}\/\d{2} .+ · 林間靈魂繪師 · ForestWork$/)
  })

  test('DC-04 Minecraft SMP has its own card', async ({ request }) => {
    expect((await expectPageCard(request, '/games/minecraftsmp')).title).toBe('林間SMP · ForestWork')
  })

  test('DC-05 PB2 index has its own card', async ({ request }) => {
    expect((await expectPageCard(request, '/games/plazmaburst')).title).toBe('超時空戰士2 · Plazma Burst 2 · ForestWork')
  })

  test('DC-06 a PB2 tournament card names the tournament', async ({ request }) => {
    const t = await firstTournament(request, 'plazmaburst')
    const c = await expectPageCard(request, t)
    expect(c.title).toMatch(/ · Plazma League$/)
  })

  test('DC-07 a PB2 match card names the tournament, both teams and the score', async ({ request }) => {
    const t = await firstTournament(request, 'plazmaburst')
    const phases = await (await get(request, `/api${t.replace('/games', '')}/phases`)).json()
    type Phase = { groups: { rounds?: { matches: { status: string, url: string }[] }[] }[] }
    const matches = (phases as Phase[]).flatMap(p => p.groups.flatMap(g => g.rounds ?? [])).flatMap(r => r.matches)
    const url = matches.find(m => m.status === 'Completed')?.url
    test.skip(!url, 'no completed PB2 match to read')
    const c = await expectPageCard(request, url!)
    expect(c.title).toMatch(/^.+ vs .+ · .+ · ForestWork$/)
    expect(c.description).toMatch(/\| .+/) // "Status: … | <tournament title>"
    expect(c.description).toMatch(/\*\*\d+ : \d+\*\*/)
  })

  test('DC-08 Mahjong index has its own card', async ({ request }) => {
    expect((await expectPageCard(request, '/games/mahjongsoul')).title).toBe('雀魂麻將 · Mahjong Soul · ForestWork')
  })

  test('DC-09 sanma player stats card has the generic title and no player name', async ({ request }) => {
    // The server renders an arbitrary default player, so the card must not name one.
    const path = '/games/mahjongsoul/players/sanma'
    const c = card(await html(request, path))
    expect(c.title).toBe('三麻選手數據 · Sanma Player Stats · ForestWork')
    expect(new URL(c.buttons[0]).pathname).toBe(path)
    expect(c.description.length).toBeGreaterThan(0)
    const players: { label?: string }[] = await (await get(request, '/api/mahjong/players')).json()
    for (const p of players.slice(0, 20)) if (p.label) expect(c.title + c.description, p.label).not.toContain(p.label)
  })

  test('DC-10 unknown ids keep the default card, never one built from missing data', async ({ request }) => {
    const t = await firstTournament(request, 'plazmaburst')
    const unknown = ['/games/garticphone/no-such-session', `/games/mahjongsoul/tournaments/${ZERO_ID}`, `/games/plazmaburst/tournaments/${ZERO_ID}`, `${t}/matches/${ZERO_ID}`]
    for (const path of unknown) {
      const res = await get(request, path)
      expect(card(await res.text()).title, path).toBe(DEFAULT_TITLE)
    }
  })

  test('DC-11 rules and how-to pages keep the default card', async ({ request }) => {
    for (const path of ['/games/mahjongsoul/rules', '/games/mahjongsoul/how-to', '/games/plazmaburst/rules']) {
      expect(card(await html(request, path)).title, path).toBe(DEFAULT_TITLE)
    }
  })
})
