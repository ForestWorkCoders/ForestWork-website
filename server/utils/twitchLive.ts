// "Live now" for the profile's Channels tab (#500). Pure logic over an injected db and Twitch call, so tests need neither.
// Visibility is the channel card's own rule (withCards): no card on the profile, no question to Twitch.

import { LINK_COLUMNS, str, withCards, type MemberDb } from './memberProfile.ts'
import type { TwitchApi } from './twitchWatch.ts'

/** Mirrors app/types/channel.ts */
export interface LiveStatus { live: boolean, title: string | null, started_at: string | null }

export const NOT_LIVE: LiveStatus = { live: false, title: null, started_at: null }

const failed = (what: string, why: unknown) => {
  console.error(`[Twitch Live] ${what}:`, why instanceof Error ? why.message : why)
  return NOT_LIVE
}

/** The account id behind the member's Twitch channel card, or null when the profile shows no such card. */
async function cardAccountId(db: MemberDb, id: string): Promise<string | null> {
  const { data, error } = await db.from('member_linked_accounts')
    .select(LINK_COLUMNS)
    .eq('discord_id', id).eq('provider', 'twitch').eq('show_on_profile', true)
  if (error) throw new Error(error.message)
  const shown = (await withCards(db, data ?? [])).find(c => c.card)
  return shown ? String(shown.row.provider_account_id) : null
}

/** One Get Streams call. Any trouble (429 included) is "not live": never throws. */
export async function streamStatus(api: TwitchApi, accountId: string): Promise<LiveStatus> {
  try {
    const res = await api.get('/streams', [['user_id', accountId], ['type', 'live']])
    if (res.status !== 200) return failed('Twitch /streams', `HTTP ${res.status}`)
    const data = (res.body as { data?: unknown } | null)?.data
    if (!Array.isArray(data)) return failed('Twitch /streams', 'unexpected body')
    const stream = (data as Record<string, unknown>[]).find(s => s?.type === 'live' && s.user_id === accountId)
    return stream ? { live: true, title: str(stream.title), started_at: str(stream.started_at) } : NOT_LIVE
  } catch (err) {
    return failed('Twitch /streams', err)
  }
}

/** `ask` is only called for a shown card. A failed query is "not live": an 'off' must never be bypassed. */
export async function memberLiveStatus(db: MemberDb, id: string, ask: (accountId: string) => Promise<LiveStatus>): Promise<LiveStatus> {
  try {
    const accountId = await cardAccountId(db, id)
    return accountId ? await ask(accountId) : NOT_LIVE
  } catch (err) {
    return failed('lookup failed', err)
  }
}
