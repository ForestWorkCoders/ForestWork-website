// Where a Mahjong player's name leads: the member's profile, opened on the Mahjong tab (WL35).
// `discordId` is the Discord ID as text (snowflakes exceed JS number precision). Nobody linked = no link.
export const mahjongProfileLink = (discordId: string | null | undefined) =>
  discordId ? `/profiles/${encodeURIComponent(discordId)}?tab=mahjong` : null
