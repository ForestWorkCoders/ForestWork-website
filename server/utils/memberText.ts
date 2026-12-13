// Member-written bond status (羈絆) and intro: the one place the rules live.
// Used by the Discord /profile command and the profile page API. Needs the service-role client (table is server-only).

import type { MemberDb } from './memberProfile.ts'

export const BOND_STATUS_MAX = 128
export const INTRO_MAX = 190

export type MemberTextField = 'bond_status' | 'intro'
export interface MemberTexts { bond_status: string | null, intro: string | null }

const MAX: Record<MemberTextField, number> = { bond_status: BOND_STATUS_MAX, intro: INTRO_MAX }
const LABEL: Record<MemberTextField, string> = { bond_status: '羈絆', intro: '簡介' }

export class MemberTextError extends Error {
  field: MemberTextField
  code: 'too_long' | 'invalid_type' | 'invalid_text' | 'multiline' | 'unknown_member'
  max?: number
  constructor(field: MemberTextField, code: MemberTextError['code'], max?: number) {
    super(`${field}: ${code}`)
    this.field = field
    this.code = code
    this.max = max
  }
}

/** zh-Hant text for a user. Never echoes the member's input. */
export function memberTextMessage(err: MemberTextError): string {
  if (err.code === 'too_long') return `${LABEL[err.field]}最多 ${err.max ?? MAX[err.field]} 個字`
  if (err.code === 'invalid_type') return `${LABEL[err.field]}必須是文字`
  if (err.code === 'invalid_text') return `${LABEL[err.field]}含有不支援的字元`
  if (err.code === 'multiline') return `${LABEL[err.field]}只能一行，請不要換行`
  return '找不到這位成員，請先加入伺服器'
}

const EMPTY = /^[\s\u200B-\u200D\u2060\uFEFF]*$/ // whitespace or zero-width only
const LINE_BREAK = /[\n\r\u2028\u2029]/

/** undefined/null/blank/zero-width-only -> null; NUL and lone surrogates refused; bond_status is one line. Length counts code points, like Postgres char_length (not UTF-16 units). */
export function normalizeMemberText(input: unknown, field: MemberTextField): string | null {
  if (input === undefined || input === null) return null
  if (typeof input !== 'string') throw new MemberTextError(field, 'invalid_type')
  if (input.includes('\0') || !input.isWellFormed()) throw new MemberTextError(field, 'invalid_text')
  const text = input.trim()
  if (EMPTY.test(text)) return null
  if (field === 'bond_status' && LINE_BREAK.test(text)) throw new MemberTextError(field, 'multiline')
  if ([...text].length > MAX[field]) throw new MemberTextError(field, 'too_long', MAX[field])
  return text
}

/** Only keys present in the body are normalized: absent = leave unchanged, null or '' = clear. */
export function parseMemberTexts(body: { bond_status?: unknown, intro?: unknown }): Partial<MemberTexts> {
  const out: Partial<MemberTexts> = {}
  for (const field of ['bond_status', 'intro'] as const) {
    if (body[field] !== undefined) out[field] = normalizeMemberText(body[field], field)
  }
  return out
}

const COLUMNS = 'bond_status, intro'

function toTexts(row: Partial<MemberTexts> | null): MemberTexts {
  return { bond_status: row?.bond_status ?? null, intro: row?.intro ?? null }
}

export async function fetchMemberText(db: MemberDb, discordId: string): Promise<MemberTexts> {
  const { data, error } = await db.from('member_profiles').select(COLUMNS).eq('discord_id', discordId).maybeSingle()
  if (error) throw error
  return toTexts(data)
}

/** Upsert only the given columns (the other columns and the other text field are untouched). */
export async function saveMemberText(db: MemberDb, discordId: string, patch: Partial<MemberTexts>): Promise<MemberTexts> {
  if (Object.keys(patch).length === 0) return fetchMemberText(db, discordId)
  const { data, error } = await db.from('member_profiles')
    .upsert({ discord_id: discordId, ...patch }, { onConflict: 'discord_id' })
    .select(COLUMNS).single()
  if (error) {
    // 23503: no discord_users row for this member
    if (error.code === '23503') throw new MemberTextError(Object.keys(patch)[0] as MemberTextField, 'unknown_member')
    throw error
  }
  return toTexts(data)
}
