// PATCH /api/members/me/profile logic, kept free of h3 so tests can call it. The route only gathers the request parts.
import { isMemberId, type MemberDb } from './memberProfile.ts'
import { MemberTextError, memberTextMessage, parseMemberTexts, saveMemberText, type MemberTexts } from './memberText.ts'

export interface OwnPatchRequest {
  /** From the signed session only, never the body or URL */
  userId: unknown
  secFetchSite?: string
  origin?: string
  /** Host this server answers as */
  host: string
  body: unknown
}

const fail = (statusCode: number, statusMessage: string) => Object.assign(new Error(statusMessage), { statusCode, statusMessage })

/** Same rule as logout: Sec-Fetch-Site when sent, else the Origin host. A missing Origin (and no Sec-Fetch-Site) is refused. */
export function isSameOrigin({ secFetchSite, origin, host }: Pick<OwnPatchRequest, 'secFetchSite' | 'origin' | 'host'>): boolean {
  if (secFetchSite) return secFetchSite === 'same-origin'
  return URL.canParse(origin || '') && new URL(origin!).host === host
}

/** Throws errors carrying statusCode/statusMessage for expected failures; anything else is a server fault. */
export async function patchOwnProfile(req: OwnPatchRequest, db: MemberDb, save: typeof saveMemberText = saveMemberText): Promise<MemberTexts> {
  if (!isMemberId(req.userId)) throw fail(401, 'Sign in required')
  if (!isSameOrigin(req)) throw fail(403, 'Cross-site request refused')
  if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) throw fail(400, 'Invalid request body')
  try {
    const patch = parseMemberTexts(req.body)
    if (!Object.keys(patch).length) throw fail(400, 'Nothing to update')
    return await save(db, req.userId, patch)
  } catch (err) {
    if (err instanceof MemberTextError) throw fail(err.code === 'unknown_member' ? 404 : 400, memberTextMessage(err))
    throw err
  }
}
