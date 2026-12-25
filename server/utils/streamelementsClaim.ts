// Claim of the old StreamElements coins (#499, WL39c). The database does the work (claim_streamelements_points,
// streamelements_claim_status: one transaction, service_role only); this file only calls it and maps the result.
// The browser sends nothing: the member id comes from the signed session, the Twitch link is read by the database.
// Pure mapping plus two calls over an injected service-role client, so tests run without Supabase.

export const CLAIM_STATUSES = ['claimable', 'claimed', 'already_claimed', 'no_link', 'no_match', 'conflict'] as const
export type ClaimStatus = typeof CLAIM_STATUSES[number]

/** The only fields a client ever sees: no row id, no Twitch name or id. */
export interface ClaimView { status: ClaimStatus, coins: number | null, balance: number | null }

export type ClaimFn = 'claim_streamelements_points' | 'streamelements_claim_status'
export type ClaimDb = { rpc: (fn: ClaimFn, args: Record<string, unknown>) => PromiseLike<{ data: unknown, error: { message: string } | null }> }

/** The generated client types p_discord_id as number; Discord ids (~9e17) do not fit a JS number, so they travel as strings and the client is narrowed here once. */
export const asClaimDb = (client: unknown) => client as ClaimDb

const int = (v: unknown) => (typeof v === 'number' && Number.isInteger(v) ? v : null)

/** The one row the functions return. Anything else (no row, an unknown status) is a bug, not a state: it throws. */
export function toClaimView(data: unknown): ClaimView {
  const row = Array.isArray(data) ? data[0] : data
  const { status, coins, balance } = (row ?? {}) as Record<string, unknown>
  if (!CLAIM_STATUSES.includes(status as ClaimStatus)) throw new Error('unexpected claim result')
  return { status: status as ClaimStatus, coins: int(coins), balance: int(balance) }
}

/**
 * HTTP status of a POST. A repeat claim is 200 (idempotent: the member sees "already claimed", never a second credit);
 * no linked Twitch account is 403, nothing to claim is 404, a Twitch id already held by another row is 409.
 * `claimable` never comes back from the claim function.
 */
export function claimHttpStatus(status: ClaimStatus): number {
  if (status === 'no_link') return 403
  if (status === 'no_match') return 404
  if (status === 'conflict') return 409
  return 200
}

async function call(db: ClaimDb, fn: ClaimFn, discordId: string): Promise<ClaimView> {
  const { data, error } = await db.rpc(fn, { p_discord_id: discordId })
  if (error) throw new Error(error.message)
  return toClaimView(data)
}

export const getClaimStatus = (db: ClaimDb, discordId: string) => call(db, 'streamelements_claim_status', discordId)
export const claimPoints = (db: ClaimDb, discordId: string) => call(db, 'claim_streamelements_points', discordId)
