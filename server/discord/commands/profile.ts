/* eslint-disable @typescript-eslint/no-explicit-any -- Discord interaction payloads are untyped, like the other commands */
// server/discord/commands/profile.ts
// /profile edit  : the invoker edits their own 羈絆 and intro in a modal (WL28, #426)
// /profile clear : Manage Server members wipe both for another member
// The target of a save is always the invoking user taken from the signed payload, never a form field.
import type { H3Event } from 'h3'
import { getSupabase } from '../../utils/supabase.ts'
import { SITE_URL } from './site.ts'
import { isMemberId, type MemberDb } from '../../utils/memberProfile.ts'
import {
  BOND_STATUS_MAX, INTRO_MAX, MemberTextError, fetchMemberText, memberTextMessage, parseMemberTexts, saveMemberText,
  type MemberTexts
} from '../../utils/memberText.ts'

export const PROFILE_MODAL_ID = 'profile_edit'
const MANAGE_GUILD = 1n << 5n

const ephemeral = (content: string, extra: object = {}) => ({ type: 4, data: { content, flags: 64, ...extra } })
const callerOf = (i: any): string => String(i.member?.user?.id ?? i.user?.id ?? '')

function textInput(label: string, id: string, style: 1 | 2, max: number, value: string | null) {
  return {
    type: 18, // LABEL
    label,
    component: { type: 4, custom_id: id, style, max_length: max, required: false, ...(value ? { value } : {}) }
  }
}

export function buildProfileEditModal(texts: MemberTexts) {
  return {
    type: 9, // APPLICATION_MODAL
    data: {
      custom_id: PROFILE_MODAL_ID,
      title: '編輯我的個人檔案',
      components: [
        textInput('羈絆', 'bond_status', 1, BOND_STATUS_MAX, texts.bond_status),
        textInput('簡介', 'intro', 2, INTRO_MAX, texts.intro)
      ]
    }
  }
}

// Same walk as card.ts collectModalValues (Label -> component), kept to the two fields we own.
function modalValues(nodes: any[], out: Record<string, unknown> = {}) {
  for (const node of nodes || []) {
    if (node.component) modalValues([node.component], out)
    if (node.components) modalValues(node.components, out)
    if (node.custom_id) out[node.custom_id] = node.value
  }
  return out
}

function failure(err: unknown) {
  if (err instanceof MemberTextError) return ephemeral(`❌ ${memberTextMessage(err)}`)
  // message only: the error must never carry or log what the member typed
  console.error('[Discord /profile Failed]:', (err as Error)?.message)
  return ephemeral('❌ 儲存失敗，請稍後再試。')
}

async function handleClear(interaction: any, db: MemberDb) {
  const perms = BigInt(interaction.member?.permissions ?? 0)
  if (!interaction.guild_id || (perms & MANAGE_GUILD) === 0n) {
    return ephemeral('❌ **權限不足**：此指令僅限擁有「管理伺服器」權限的成員在伺服器內使用。')
  }
  const options = interaction.data?.options?.[0]?.options || []
  const target = options.find((o: any) => o.name === 'member')?.value
  if (!isMemberId(target)) return ephemeral('❌ 請指定要清除的成員。')
  try {
    await saveMemberText(db, target, { bond_status: null, intro: null })
  } catch (err) {
    return failure(err)
  }
  return ephemeral(`🧹 已清除 <@${target}> 的羈絆與簡介。`, { allowed_mentions: { parse: [] } })
}

function handleLink(interaction: any) {
  const given = interaction.data?.options?.[0]?.options?.find((o: any) => o.name === 'member')?.value
  const target = given ?? callerOf(interaction)
  if (!isMemberId(target)) return ephemeral('❌ 無法辨識成員。')
  const url = `${SITE_URL}/profiles/${target}`
  return ephemeral(`🔗 <@${target}> 的個人檔案：${url}`, {
    allowed_mentions: { parse: [] },
    components: [{ type: 1, components: [{ type: 2, style: 5, label: '開啟個人檔案', url }] }]
  })
}

export async function handleProfileCommand(interaction: any, _event?: H3Event, db: MemberDb = getSupabase()) {
  const sub = interaction.data?.options?.[0]?.name
  if (sub === 'link') return handleLink(interaction)
  if (sub === 'clear') return handleClear(interaction, db)
  if (sub !== 'edit') return ephemeral('⚠️ 未知子指令')
  const callerId = callerOf(interaction)
  if (!isMemberId(callerId)) return ephemeral('❌ 無法辨識使用者。')
  try {
    return buildProfileEditModal(await fetchMemberText(db, callerId))
  } catch (err) {
    return failure(err)
  }
}

export async function handleProfileModal(interaction: any, _event?: H3Event, db: MemberDb = getSupabase()) {
  const callerId = callerOf(interaction)
  if (!isMemberId(callerId)) return ephemeral('❌ 無法辨識使用者。')
  const fields = modalValues(interaction.data?.components)
  try {
    // A missing component stays undefined (unchanged); a blank one is '' and clears the field
    const patch = parseMemberTexts({ bond_status: fields.bond_status, intro: fields.intro })
    const saved = await saveMemberText(db, callerId, patch)
    const lines = (Object.keys(patch) as (keyof MemberTexts)[]).map(
      k => `${k === 'bond_status' ? '羈絆' : '簡介'}${saved[k] ? '已更新' : '已清除'}`
    )
    return ephemeral(lines.length ? `✅ ${lines.join('、')}。` : 'ℹ️ 沒有任何變更。')
  } catch (err) {
    return failure(err)
  }
}
