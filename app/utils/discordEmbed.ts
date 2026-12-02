// app/utils/discordEmbed.ts
// One place that builds Discord's `discord:component-embed` link-preview card and puts it in the page head.
// Discord's crawler does not run JavaScript, so the card has to be in the server-rendered HTML:
// call useDiscordEmbed / useDiscordPageEmbed from a page's <script setup> (before any client-only code).

export interface DiscordEmbedButton {
  label: string
  emoji: string
  url: string
}

export interface DiscordEmbedInput {
  title: string
  description: string
  // Without an image the card has none. 'thumbnail' (default) is the small picture beside the text,
  // 'banner' a full-width picture under it.
  image?: string
  imageAs?: 'thumbnail' | 'banner'
  imageAlt?: string
  // Decimal RGB. Defaults to forest-emerald #4C7766 (DESIGN.md).
  accent?: number
  buttons: DiscordEmbedButton[]
}

export const DISCORD_EMBED_ACCENT = 5011302 // #4C7766 林间墨绿

const SITE_URL = 'https://forestwork.vercel.app'

export function buildDiscordEmbed(input: DiscordEmbedInput) {
  const text = { type: 10, content: `# ${input.title}\n${input.description}` }
  const asBanner = input.imageAs === 'banner'

  const top = asBanner
    ? [
        text,
        ...(input.image
          ? [{ type: 12, items: [{ media: { url: input.image }, description: input.imageAlt, spoiler: false }] }]
          : [])
      ]
    : [
        {
          type: 9,
          components: [text],
          ...(input.image ? { accessory: { type: 11, media: { url: input.image } } } : {})
        }
      ]

  return {
    component: {
      type: 17,
      accent_color: input.accent ?? DISCORD_EMBED_ACCENT,
      spoiler: false,
      components: [
        ...top,
        { type: 14, spacing: 1, divider: true },
        {
          type: 1,
          components: input.buttons.map(b => ({ type: 2, style: 5, label: b.label, emoji: { name: b.emoji }, url: b.url }))
        }
      ]
    }
  }
}

type DiscordEmbedPayload = ReturnType<typeof buildDiscordEmbed>

// Same key as the site default in app.vue, so a page's card replaces it. null keeps the default card.
// "<" is escaped so no content can close the script tag.
export function useDiscordEmbed(payload: MaybeRefOrGetter<DiscordEmbedPayload | null>) {
  useHead(() => {
    const value = toValue(payload)
    return {
      script: value
        ? [{
            key: 'discord:component-embed',
            id: 'discord:component-embed',
            type: 'application/json',
            innerHTML: JSON.stringify(value).replace(/</g, '\\u003c')
          }]
        : []
    }
  })
}

interface PageEmbedInput {
  title: string
  description: string
  // The page's own og:image. Missing, or the site banner, shows the banner full width.
  image?: string
  // The link button back to this page.
  label: string
  emoji: string
}

// A card for one page: its title, description and image, a button back to the page and one to the home page.
// Pass the same title/description/image that go to useSeoMeta, so the card and the OG tags cannot drift apart.
// Return null from the getter when the page has no data (unknown id): the default card stays.
export function useDiscordPageEmbed(input: MaybeRefOrGetter<PageEmbedInput | null>) {
  const route = useRoute()
  useDiscordEmbed(() => {
    const page = toValue(input)
    if (!page) return null
    const own = page.image && page.image !== SHARE_IMAGE_URL ? page.image : undefined
    return buildDiscordEmbed({
      title: page.title,
      description: page.description,
      image: own ?? SHARE_IMAGE_URL,
      imageAs: own ? 'thumbnail' : 'banner',
      imageAlt: 'ForestWork Banner',
      buttons: [
        { label: page.label, emoji: page.emoji, url: `${SITE_URL}${route.path.replace(/(.)\/+$/, '$1')}` },
        { label: '林間官網', emoji: '🌲', url: SITE_URL }
      ]
    })
  })
}
