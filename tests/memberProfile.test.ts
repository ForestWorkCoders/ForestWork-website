// Run with: pnpm test  (node's built-in test runner)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  fetchOwnKeys,
  fetchPublicProfile,
  isMemberId,
  levelFromXp,
  publicLinkUrl,
  toPublicChannel,
  toPublicVideo,
  toPublicLinks,
  toOwnKey,
  toPublicProfile,
  KEY_COLUMNS,
  PROFILE_COLUMNS,
  USER_COLUMNS,
  type MemberDb,
  type ProfileRow,
  type UserRow
} from '../server/utils/memberProfile.ts'

const HASH = '0123456789abcdef0123456789abcdef'
const ID = '1465040547584212994' // above 2^53
const GUILD = '111222333444555666'
const user: UserRow = {
  discord_id: ID, username: 'eagle', global_name: 'Eagle', server_nick: 'EaglePB2', avatar: HASH, banner: null, guild_banner: null,
  created_at: '2020-01-01T00:00:00Z', joined_at: '2021-02-03T00:00:00Z', in_guild: true
}

// Fake client: records every query, answers from `tables` filtered by the .eq() value.
type Row = Record<string, unknown>
interface Call { table: string, select?: string, eq: [string, unknown][], in?: [string, unknown[]], order?: unknown, limit?: number }

function fakeRpc(calls: Call[], fail?: string, minecraft = false) {
  return async (fn: string, args: { p_discord_id: string }) => {
    calls.push({ table: fn, eq: Object.entries(args) })
    return fail === fn ? { data: null, error: new Error('boom') } : { data: minecraft, error: null }
  }
}

function fakeDb(tables: Record<string, Row[]>, fail?: string, minecraft = false) {
  const calls: Call[] = []
  const db: MemberDb & Parameters<typeof fetchPublicProfile>[0] = {
    schema: () => db,
    rpc: fakeRpc(calls, fail, minecraft),
    from(table: string) {
      const call: Call = { table, eq: [] }
      calls.push(call)
      const result = <T>(data: T) => fail === table ? { data: null, error: new Error('boom') } : { data, error: null, count: rows().length }
      const rows = () => (tables[table] ?? []).filter(r => call.eq.every(([c, v]) => r[c] === v) && (!call.in || call.in[1].includes(r[call.in[0]])))
      const q = {
        select(cols: string) {
          call.select = cols
          return q
        },
        eq(c: string, v: unknown) {
          call.eq.push([c, v])
          return q
        },
        in(c: string, v: unknown[]) {
          call.in = [c, v]
          return q
        },
        order(c: string, o: unknown) {
          call.order = [c, o]
          return q
        },
        limit(n: number) {
          call.limit = n
          return q
        },
        maybeSingle: async () => result(rows()[0] ?? null),
        then: (ok: (r: unknown) => unknown) => ok(result(rows()))
      }
      return q
    }
  }
  return { db, calls }
}

test('isMemberId: snowflakes that fit a bigint only', () => {
  assert.ok(isMemberId(ID))
  assert.ok(isMemberId('9223372036854775807'))
  for (const bad of ['', 'abc', '123', '12345678901234567890', '9223372036854775808', '-1', '1e18', ' 1465040547584212994', undefined, 5, null]) {
    assert.equal(isMemberId(bad), false, String(bad))
  }
})

test('toPublicProfile: maps every public field and keeps the ID a string', () => {
  const p = toPublicProfile(user, {
    xp: 1234, is_currently_boosting: true, premium_since: '2024-05-01T00:00:00Z', historical_boost_months: 9,
    forest_coins: 4, nitro_crystals: 2, bond_status: 'with you', intro: 'hi'
  }, GUILD)
  assert.deepEqual(p, {
    discord_id: ID, username: 'eagle', global_name: 'Eagle', server_nick: 'EaglePB2',
    avatar_url: `https://cdn.discordapp.com/avatars/${ID}/${HASH}.png`,
    banner_url: null,
    account_created_at: '2020-01-01T00:00:00Z', joined_at: '2021-02-03T00:00:00Z', in_guild: true,
    boost: { is_boosting: true, since: '2024-05-01T00:00:00Z', historical_months: 9 },
    wallet: { forest_coins: 4, nitro_crystals: 2 },
    level: { level: 62, xp: 1234, into_level: 14, per_level: 20 },
    bond_status: 'with you',
    intro: 'hi',
    mahjong: null,
    cards_count: 0,
    links: [],
    channels: []
  })
})

test('toPublicProfile: no member_profiles row gives defaults, a left member keeps in_guild false', () => {
  const p = toPublicProfile({ ...user, avatar: null, in_guild: false }, null, GUILD)
  assert.equal(p.in_guild, false)
  assert.match(p.avatar_url, /\/embed\/avatars\/\d\.png$/)
  assert.deepEqual(p.boost, { is_boosting: false, since: null, historical_months: 0 })
  assert.deepEqual(p.wallet, { forest_coins: 0, nitro_crystals: 0 })
  assert.deepEqual(p.level, { level: 1, xp: 0, into_level: 0, per_level: 20 })
  assert.equal(p.bond_status, null)
  assert.equal(p.intro, null)
})

test('toPublicProfile: someone never seen in the server keeps joined_at null', () => {
  const p = toPublicProfile({ ...user, joined_at: null, in_guild: false }, null, GUILD)
  assert.equal(p.joined_at, null)
  assert.equal(p.in_guild, false)
})

test('toPublicProfile: never carries steam_key, metadata or other stray columns', () => {
  const dirtyUser = { ...user, steam_key: 'AAAAA-BBBBB-CCCCC', metadata: { x: 1 } } as UserRow
  const dirtyProfile = { xp: 5, steam_key: 'AAAAA-BBBBB-CCCCC', metadata: { secret: 1 } } as ProfileRow
  const json = JSON.stringify(toPublicProfile(dirtyUser, dirtyProfile, GUILD))
  assert.doesNotMatch(json, /steam_key|metadata|AAAAA|secret/)
})

test('column lists are explicit and leave out the secrets', () => {
  for (const cols of [USER_COLUMNS, PROFILE_COLUMNS]) {
    assert.doesNotMatch(cols, /\*|steam_key|metadata/)
  }
  assert.match(USER_COLUMNS, /discord_id::text/)
  assert.match(USER_COLUMNS, /\bbanner\b/)
  assert.match(USER_COLUMNS, /\bguild_banner\b/)
  assert.doesNotMatch(KEY_COLUMNS, /\*|created_at|metadata/)
})

test('fetchPublicProfile: known member, unknown member (null), database error (throws)', async () => {
  const tables = { discord_users: [{ ...user }], member_profiles: [] as Row[] }
  const { db, calls } = fakeDb(tables)
  assert.equal((await fetchPublicProfile(db, ID, GUILD))?.username, 'eagle') // no member_profiles row: defaults
  assert.equal(await fetchPublicProfile(db, '999999999999999999', GUILD), null)
  assert.ok(calls.filter(c => c.table !== 'member_has_minecraft').every(c => c.select && c.select !== '*'))
  await assert.rejects(fetchPublicProfile(fakeDb(tables, 'member_profiles').db, ID, GUILD))
})

test('toOwnKey: whitelists the five fields, drops created_at', () => {
  const k = toOwnKey({ id: 1, discord_id: ID, game_name: 'G', steam_app_id: 10, steam_key: 'K', sent_at: 's', redeemed_at: null, created_at: 'c' })
  assert.deepEqual(k, { game_name: 'G', steam_app_id: 10, steam_key: 'K', sent_at: 's', redeemed_at: null })
})

test('fetchOwnKeys: filters by the given owner only, newest first; another member sees none of them', async () => {
  const OTHER = '1465040547584212995'
  const tables = {
    member_key_redemptions: [
      { discord_id: ID, game_name: 'Mine', steam_app_id: 1, steam_key: 'MINE-KEY', sent_at: '2024-01-01', redeemed_at: null, created_at: 'x' },
      { discord_id: OTHER, game_name: 'Theirs', steam_app_id: 2, steam_key: 'THEIR-KEY', sent_at: '2024-01-02', redeemed_at: '2024-01-03', created_at: 'x' }
    ]
  }
  const { db, calls } = fakeDb(tables)
  const mine = await fetchOwnKeys(db, ID)
  assert.deepEqual(mine.map(k => k.game_name), ['Mine'])
  assert.deepEqual(calls[0].eq, [['discord_id', ID]])
  assert.deepEqual(calls[0].order, ['sent_at', { ascending: false }])
  assert.doesNotMatch(JSON.stringify(mine), /THEIR-KEY|created_at/)
  assert.deepEqual((await fetchOwnKeys(db, OTHER)).map(k => k.game_name), ['Theirs'])
  assert.deepEqual(await fetchOwnKeys(db, '1465040547584212996'), [])
})

test('toPublicProfile: banner_url is the server banner, else the user banner, else null; hashes are not exposed', () => {
  const url = (u: Partial<UserRow>, guild: string | undefined = GUILD) => toPublicProfile({ ...user, ...u }, null, guild).banner_url
  const noGuild = (u: Partial<UserRow>) => toPublicProfile({ ...user, ...u }, null, undefined).banner_url
  assert.equal(url({ banner: HASH, guild_banner: HASH.replace(/0/g, '1') }),
    `https://cdn.discordapp.com/guilds/${GUILD}/users/${ID}/banners/${HASH.replace(/0/g, '1')}.png?size=1024`)
  assert.equal(url({ banner: HASH }), `https://cdn.discordapp.com/banners/${ID}/${HASH}.png?size=1024`)
  assert.equal(url({ banner: `a_${HASH}` }), `https://cdn.discordapp.com/banners/${ID}/a_${HASH}.gif?size=1024`)
  assert.equal(url({}), null)
  assert.equal(noGuild({ banner: HASH, guild_banner: HASH }), `https://cdn.discordapp.com/banners/${ID}/${HASH}.png?size=1024`)
  assert.doesNotMatch(JSON.stringify(toPublicProfile({ ...user, banner: HASH }, null, GUILD)), /"banner"|guild_banner/)
})

test('fetchPublicProfile: no participants row gives mahjong null', async () => {
  const { db } = fakeDb({ discord_users: [{ ...user }], member_profiles: [], participants: [] })
  assert.equal((await fetchPublicProfile(db, ID, GUILD))?.mahjong, null)
})

test('fetchPublicProfile: participants row gives account, nickname and achievements newest first', async () => {
  const tables = {
    discord_users: [{ ...user }],
    member_profiles: [],
    participants: [{ discord_id: ID, account_id: 42, nickname: 'Eagle' }],
    achievements: [
      { account_id: 42, title: 'Champion', achieved_on: '2024-02-01', icon_url: null, tournament_id: 't1', tournament: { title: 'Cup' }, secret: 'x' },
      { account_id: 7, title: 'Other', achieved_on: '2024-03-01', icon_url: null, tournament_id: 't2', tournament: null }
    ]
  }
  const { db, calls } = fakeDb(tables)
  const p = await fetchPublicProfile(db, ID, GUILD)
  assert.deepEqual(p?.mahjong, {
    account_id: 42,
    nickname: 'Eagle',
    achievements: [{ title: 'Champion', tournamentId: 't1', tournamentTitle: 'Cup', date: '2024-02-01', iconUrl: null }]
  })
  const part = calls.find(c => c.table === 'participants')!
  assert.deepEqual(part.eq, [['discord_id', ID]])
  assert.equal(part.select, 'account_id, nickname')
  const ach = calls.find(c => c.table === 'achievements')!
  assert.deepEqual(ach.eq, [['account_id', 42]])
  assert.deepEqual(ach.order, ['id', { ascending: false }]) // last .order() call; achieved_on comes first
  assert.ok(calls.filter(c => c.table !== 'member_has_minecraft').every(c => c.select && !c.select.includes('*')))
})

test('fetchPublicProfile: an achievements error degrades to [] and keeps account and nickname', async (t) => {
  t.mock.method(console, 'error', () => {})
  const tables = { discord_users: [{ ...user }], member_profiles: [], participants: [{ discord_id: ID, account_id: 42, nickname: 'Eagle' }] }
  const p = await fetchPublicProfile(fakeDb(tables, 'achievements').db, ID, GUILD)
  assert.deepEqual(p?.mahjong, { account_id: 42, nickname: 'Eagle', achievements: [] })
  await assert.rejects(fetchPublicProfile(fakeDb(tables, 'participants').db, ID, GUILD)) // a participants error still throws
})

test('levelFromXp: level = floor(xp / 20) + 1, progress = xp % 20', () => {
  const cases: Array<[number, number, number]> = [[0, 1, 0], [1, 1, 1], [19, 1, 19], [20, 2, 0], [39, 2, 19], [40, 3, 0], [4571, 229, 11]]
  for (const [xp, level, into] of cases) {
    assert.deepEqual(levelFromXp(xp), { level, xp, into_level: into, per_level: 20 }, String(xp))
  }
})

test('levelFromXp: junk input is 0 XP, never NaN or a negative level', () => {
  for (const bad of [-5, NaN, Infinity, -Infinity]) {
    assert.deepEqual(levelFromXp(bad), { level: 1, xp: 0, into_level: 0, per_level: 20 }, String(bad))
  }
})

test('PROFILE_COLUMNS no longer selects the dropped level column', () => {
  assert.doesNotMatch(PROFILE_COLUMNS, /\blevel\b/)
  assert.match(PROFILE_COLUMNS, /\bxp\b/)
})

test('fetchPublicProfile: cards_count counts the member\'s awards; a failed count query gives 0', async () => {
  const tables = { discord_users: [{ ...user, discord_id: ID }], card_awards: [{ discord_id: ID }, { discord_id: ID }, { discord_id: '1' }] }
  assert.equal((await fetchPublicProfile(fakeDb(tables).db, ID, GUILD))?.cards_count, 2)
  assert.equal((await fetchPublicProfile(fakeDb(tables, 'card_awards').db, ID, GUILD))?.cards_count, 0)
})

test('fetchPublicProfile: has_minecraft comes from the rpc; a failed call gives false, not a failed profile', async (t) => {
  const log = t.mock.method(console, 'error', () => {})
  const tables = { discord_users: [{ ...user }] }
  const { db, calls } = fakeDb(tables, undefined, true)
  assert.equal((await fetchPublicProfile(db, ID, GUILD))?.has_minecraft, true)
  assert.deepEqual(calls.find(c => c.table === 'member_has_minecraft')!.eq, [['p_discord_id', ID]])
  assert.equal((await fetchPublicProfile(fakeDb(tables).db, ID, GUILD))?.has_minecraft, false)
  assert.equal(log.mock.callCount(), 0)
  assert.equal((await fetchPublicProfile(fakeDb(tables, 'member_has_minecraft', true).db, ID, GUILD))?.has_minecraft, false)
  assert.equal(log.mock.callCount(), 1)
})

// --- linked accounts on the public profile (#498 PR B) ---
const YT = 'UC' + 'b'.repeat(22)

test('publicLinkUrl: Twitch by name, YouTube by channel id, anything else nothing', () => {
  assert.equal(publicLinkUrl('twitch', 'some_streamer', '123'), 'https://twitch.tv/some_streamer')
  assert.equal(publicLinkUrl('twitch', 'a b/c?', '123'), 'https://twitch.tv/a%20b%2Fc%3F')
  assert.equal(publicLinkUrl('youtube', 'Channel Name', YT), `https://www.youtube.com/channel/${YT}`)
  assert.equal(publicLinkUrl('steam', 'x', '1'), null)
})

test('toPublicLinks: only the shown rows, only provider + name + url; the Twitch id never appears', () => {
  const rows = [
    { provider: 'twitch', name: 'shown', show_on_profile: true, provider_account_id: '987654321' },
    { provider: 'youtube', name: 'hidden', show_on_profile: false, provider_account_id: YT },
    { provider: 'steam', name: 'odd', show_on_profile: true, provider_account_id: '1' }
  ]
  const links = toPublicLinks(rows)
  assert.deepEqual(links, [{ provider: 'twitch', name: 'shown', url: 'https://twitch.tv/shown' }])
  assert.ok(!JSON.stringify(links).includes('987654321'))
  assert.ok(!JSON.stringify(links).includes(YT))
})

test('fetchPublicProfile: asks only for show_on_profile = true rows of this member; hidden rows never leave', async () => {
  const tables = {
    discord_users: [{ ...user }],
    member_linked_accounts: [
      { discord_id: ID, provider: 'twitch', name: 'shown', show_on_profile: true, provider_account_id: '111' },
      { discord_id: ID, provider: 'youtube', name: 'secret', show_on_profile: false, provider_account_id: YT },
      { discord_id: '999', provider: 'twitch', name: 'other', show_on_profile: true, provider_account_id: '222' }
    ]
  }
  const { db, calls } = fakeDb(tables)
  const p = await fetchPublicProfile(db, ID, GUILD)
  assert.deepEqual(p?.links, [{ provider: 'twitch', name: 'shown', url: 'https://twitch.tv/shown' }])
  const q = calls.find(c => c.table === 'member_linked_accounts')!
  assert.deepEqual(q.eq, [['discord_id', ID], ['show_on_profile', true]])
  const json = JSON.stringify(p)
  for (const leak of ['secret', YT, '111', '222', 'other']) assert.ok(!json.includes(leak), leak)
})

test('fetchPublicProfile: a failed links query gives no links, not a failed profile', async () => {
  const p = await fetchPublicProfile(fakeDb({ discord_users: [{ ...user }] }, 'member_linked_accounts').db, ID, GUILD)
  assert.deepEqual(p?.links, [])
})

// --- channel cards (#500 item 2) ---
const linkRow = (over: Row = {}): Row => ({
  discord_id: ID, provider: 'twitch', provider_account_id: '987654321', name: 'old_name', show_on_profile: true,
  creator_since: '2026-01-01T00:00:00Z', is_active: true, last_active_at: '2026-12-20T00:00:00Z', activity_checked_at: '2026-12-26T00:00:00Z',
  channel: { login: 'new_login', display_name: 'New Name', avatar_url: 'https://example.invalid/a.png', broadcaster_type: 'partner', live_since: '2026-12-26T01:00:00Z' },
  ...over
})
const card = {
  provider: 'twitch', name: 'New Name', login: 'new_login', avatar_url: 'https://example.invalid/a.png',
  url: 'https://twitch.tv/new_login', last_active_at: '2026-12-20T00:00:00Z', inactive: false,
  banner_url: null, description: null, partner: true,
  videos: []
}
const channelsOf = async (rows: Row[], overrides: Row[] = []) =>
  (await fetchPublicProfile(fakeDb({ discord_users: [{ ...user }], member_linked_accounts: rows, creator_overrides: overrides }).db, ID, GUILD))!.channels
const override = (setting: string, over: Row = {}): Row => ({ provider: 'twitch', provider_account_id: '987654321', setting, ...over })

test('channels: a creator gets a card built from the cached channel; the url follows a rename', async () => {
  assert.deepEqual(await channelsOf([linkRow()]), [card])
})

test('channels: who gets a card', async () => {
  const notCreator = linkRow({ creator_since: null })
  assert.deepEqual(await channelsOf([notCreator]), [])
  assert.deepEqual(await channelsOf([notCreator], [override('on')]), [card])
  assert.deepEqual(await channelsOf([linkRow()], [override('off')]), [])
  assert.deepEqual(await channelsOf([linkRow({ channel: null })]), [], 'account gone')
  assert.deepEqual(await channelsOf([linkRow({ channel: null })], [override('on')]), [], 'account gone beats on')
  assert.deepEqual(await channelsOf([linkRow({ show_on_profile: false })], [override('on')]), [], 'not public')
})

test('channels: an override counts only for its own (provider, account id) pair', async () => {
  assert.deepEqual(await channelsOf([linkRow()], [override('off', { provider: 'youtube' })]), [card])
})

test('channels: never checked shows the link name and channel URL only', async () => {
  const row = linkRow({ provider: 'youtube', provider_account_id: YT, name: 'Birch', creator_since: null, activity_checked_at: null, channel: null, is_active: null, last_active_at: null })
  assert.deepEqual(await channelsOf([row], [override('on', { provider: 'youtube', provider_account_id: YT })]), [
    { provider: 'youtube', name: 'Birch', login: null, avatar_url: null, url: `https://www.youtube.com/channel/${YT}`, last_active_at: null, inactive: false, banner_url: null, description: null, partner: false, videos: [] }
  ])
})

test('channels: inactive is the job\'s stored verdict; odd jsonb becomes null and the link name', () => {
  assert.equal(toPublicChannel(linkRow({ is_active: false }), undefined)?.inactive, true)
  assert.equal(toPublicChannel(linkRow({ is_active: null }), undefined)?.inactive, false)
  for (const channel of ['junk', [], { login: 5, display_name: {}, avatar_url: '' }]) {
    const c = toPublicChannel(linkRow({ channel }), undefined)
    assert.deepEqual([c?.name, c?.login, c?.avatar_url, c?.url], ['old_name', null, null, 'https://twitch.tv/old_name'])
  }
})

const channelWith = (extra: Row) => toPublicChannel(linkRow({ channel: { login: 'new_login', ...extra } }), undefined)

test('channels: banner and description come from the cached channel; empty or missing is null', () => {
  const banner = 'https://static-cdn.jtvnw.net/offline.png'
  const c = channelWith({ offline_image_url: banner, description: 'About me' })
  assert.deepEqual([c?.banner_url, c?.description], [banner, 'About me'])
  for (const extra of [{ offline_image_url: '', description: '' }, {}]) { // {} = a row stored before these fields
    const old = channelWith(extra)
    assert.deepEqual([old?.banner_url, old?.description, old?.partner], [null, null, false])
  }
})

test('channels: the banner must be https on a Twitch host', () => {
  for (const url of ['http://static-cdn.jtvnw.net/a.png', 'https://example.invalid/a.png', 'https://jtvnw.net.example.invalid/a.png', 'junk', 5]) {
    assert.equal(channelWith({ offline_image_url: url })?.banner_url, null, String(url))
  }
})

test('channels: partner only for broadcaster_type partner', () => {
  assert.equal(channelWith({ broadcaster_type: 'partner' })?.partner, true)
  for (const type of ['affiliate', '', 'PARTNER', 5]) assert.equal(channelWith({ broadcaster_type: type })?.partner, false, String(type))
})

test('channels: a failed overrides query gives no cards, the link chips stay', async (t) => {
  const log = t.mock.method(console, 'error', () => {})
  const tables = { discord_users: [{ ...user }], member_linked_accounts: [linkRow()] }
  const p = await fetchPublicProfile(fakeDb(tables, 'creator_overrides').db, ID, GUILD)
  assert.deepEqual(p?.channels, [])
  assert.equal(p?.links.length, 1)
  assert.equal(log.mock.callCount(), 1)
})

test('channels: exactly these keys, and nothing private reaches the response', async () => {
  const row = linkRow({
    creator_since: '2011-11-11T11:11:11Z', live_days: ['2012-12-12'], creator_override: 'SENTINEL_SETTING',
    channel: { login: 'new_login', display_name: 'New Name', avatar_url: null, broadcaster_type: 'SENTINEL_TYPE', live_since: '2013-03-13T13:13:13Z' }
  })
  const p = await fetchPublicProfile(fakeDb({ discord_users: [{ ...user }], member_linked_accounts: [row], creator_overrides: [override('on')] }).db, ID, GUILD)
  assert.deepEqual(Object.keys(p!.channels[0]!).sort(), ['avatar_url', 'banner_url', 'description', 'inactive', 'last_active_at', 'login', 'name', 'partner', 'provider', 'url', 'videos'])
  const json = JSON.stringify(p)
  for (const leak of ['987654321', '2011-11-11', '2012-12-12', '2013-03-13', 'SENTINEL', 'live_days', 'creator', 'live_since', 'broadcaster_type', 'setting', 'provider_account_id']) {
    assert.ok(!json.includes(leak), leak)
  }
})

// --- recent videos (#500 item 3) ---
const videoRowFor = (over: Row = {}): Row => ({
  provider: 'twitch', provider_account_id: '987654321', video_id: '123', title: 'A stream', started_at: '2026-12-20T00:00:00Z',
  duration_seconds: 201, listed: true, thumbnail_url: 'https://static-cdn.jtvnw.net/a.jpg', ...over
})
const profileWithVideos = (videos: Row[], rows: Row[] = [linkRow()], overrides: Row[] = [], fail?: string) =>
  fakeDb({ discord_users: [{ ...user }], member_linked_accounts: rows, creator_overrides: overrides, creator_videos: videos }, fail)

test('videos: listed ones of the card\'s own account, newest first, at most 6, built field by field', async () => {
  const { db, calls } = profileWithVideos([videoRowFor(), videoRowFor({ video_id: '124', listed: false }), videoRowFor({ video_id: '125', provider_account_id: '1' })])
  const [c] = (await fetchPublicProfile(db, ID, GUILD))!.channels
  assert.deepEqual(c!.videos, [{ url: 'https://www.twitch.tv/videos/123', title: 'A stream', thumbnail_url: 'https://static-cdn.jtvnw.net/a.jpg', duration_seconds: 201, started_at: '2026-12-20T00:00:00Z' }])
  const q = calls.find(x => x.table === 'creator_videos')!
  assert.deepEqual([q.eq, q.order, q.limit], [[['provider', 'twitch'], ['provider_account_id', '987654321'], ['listed', true]], ['started_at', { ascending: false }], 6])
})

test('videos: a hidden or switched-off link is never queried, nor is YouTube', async () => {
  for (const [rows, overrides] of [
    [[linkRow({ show_on_profile: false })], []],
    [[linkRow()], [override('off')]],
    [[linkRow({ provider: 'youtube', provider_account_id: YT })], []]
  ] as const) {
    const { db, calls } = profileWithVideos([videoRowFor()], [...rows], [...overrides])
    const p = await fetchPublicProfile(db, ID, GUILD)
    assert.ok(!calls.some(x => x.table === 'creator_videos'))
    assert.deepEqual(p!.channels.flatMap(c => c.videos), [])
  }
})

test('videos: a non-digit id drops the row; only https Twitch image hosts pass', async () => {
  assert.equal(toPublicVideo(videoRowFor({ video_id: '12/../x' })), null)
  assert.equal(toPublicVideo(videoRowFor({ video_id: null })), null)
  const thumb = (thumbnail_url: unknown) => toPublicVideo(videoRowFor({ thumbnail_url }))!.thumbnail_url
  for (const good of ['https://twitch.tv/a.jpg', 'https://clips-media.twitch.tv/a.jpg', 'https://static-cdn.jtvnw.net/a.jpg']) assert.equal(thumb(good), good)
  for (const bad of [
    'http://static-cdn.jtvnw.net/a.jpg', 'https://jtvnw.net.example.invalid/a.jpg', 'https://eviltwitch.tv/a.jpg',
    'https://example.invalid/?u=.jtvnw.net', 'https://static-cdn.jtvnw.net@example.invalid/a.jpg', '//static-cdn.jtvnw.net/a.jpg', 'junk', null
  ]) assert.equal(thumb(bad), null, String(bad))
})

test('videos: a failed query keeps the card, without videos', async (t) => {
  t.mock.method(console, 'error', () => {})
  const p = await fetchPublicProfile(profileWithVideos([videoRowFor()], [linkRow()], [], 'creator_videos').db, ID, GUILD)
  assert.deepEqual(p!.channels, [card])
})
