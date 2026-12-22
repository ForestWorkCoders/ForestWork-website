// The shape /api/members/:id/cards returns, and the display order of a member's cards.

export interface OwnedCard {
  /** String: card ids are not numbers we do arithmetic on */
  id: string
  title: string
  kind: 'souvenir' | 'upgradable'
  sortOrder: number
  /** Best finish owned */
  finish: CardFinish
  /** All copies owned, whatever their finish */
  count: number
  imageUrl: string
  thumbUrl: string
}

export type CardFinish = 'plain' | 'holo' | 'reverse' | 'rainbow' | 'gold'

export const CARD_FINISH_LABELS: Record<CardFinish, string> = {
  plain: '普通 · Plain',
  holo: '全息 · Holo',
  reverse: '反轉 · Reverse',
  rainbow: '彩虹 · Rainbow',
  gold: '金箔 · Gold foil'
}

/** Souvenirs first, then upgradables; the API's order inside each group. The overlay's #n/total follows this order. */
export function cardsInDisplayOrder(cards: OwnedCard[]): OwnedCard[] {
  return [...cards.filter(c => c.kind === 'souvenir'), ...cards.filter(c => c.kind !== 'souvenir')]
}
