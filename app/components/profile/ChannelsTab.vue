<script setup lang="ts">
// The Channels tab: one card per channel of a creator. Everything comes with the profile response; the Twitch player is loaded on click.
import type { Channel, ChannelVideo } from '~/types/channel'

const props = defineProps<{ channels: Channel[] }>()

// Only Twitch channels carry videos, and a member has at most one
const videos = computed(() => props.channels.flatMap(c => c.videos))

// Twitch needs a player at least 300px high, which at 16:9 is 534px wide
const PLAYER_MIN_WIDTH = 534
const root = useTemplateRef<HTMLElement>('root')
const canPlay = ref(false)
const playing = shallowRef<{ id: string, video: ChannelVideo } | null>(null)
let opener: HTMLElement | undefined
let observer: ResizeObserver | undefined

onMounted(() => {
  // In a frame (the Discord Activity) the cards stay plain links
  if (window.self !== window.top || !root.value) return
  // The width is 0 while the tab is hidden, so this also follows tab switches
  observer = new ResizeObserver(([entry]) => {
    canPlay.value = !!entry && entry.contentRect.width >= PLAYER_MIN_WIDTH
    if (!canPlay.value) playing.value = null
  })
  observer.observe(root.value)
})
onBeforeUnmount(() => observer?.disconnect())

// A plain left click plays here; a modified click keeps the browser's own behaviour
function play(e: MouseEvent, video: ChannelVideo) {
  const id = twitchVideoId(video.url)
  if (!canPlay.value || !id || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return
  e.preventDefault()
  opener = e.currentTarget as HTMLElement
  playing.value = { id, video }
}

function close() {
  playing.value = null
  opener?.focus()
}

// Chrome leaves a half-visible card where it is when Tab reaches it. Keyboard only: a mouse press must not move the card.
function reveal(e: FocusEvent) {
  const card = e.target as HTMLElement
  if (card.matches(':focus-visible')) card.scrollIntoView({ block: 'nearest', inline: 'nearest' })
}
</script>

<template>
  <div
    ref="root"
    class="min-w-0 space-y-8"
  >
    <ul
      class="grid gap-3 sm:grid-cols-2"
      data-testid="channels-tab"
    >
      <li
        v-for="c in channels"
        :key="c.url"
        class="min-w-0"
      >
        <ProfileChannelCard :channel="c" />
      </li>
    </ul>

    <section v-if="videos.length">
      <h2 class="mb-3 text-lg font-bold">
        最近直播 · Recent streams
      </h2>
      <ProfileTwitchPlayer
        v-if="playing"
        :key="playing.id"
        :video-id="playing.id"
        :title="playing.video.title"
        :url="playing.video.url"
        class="mb-4"
        @close="close"
      />
      <!-- p-1: room for the focus ring, which the scroll container would clip -->
      <div
        class="-mx-1 flex snap-x scroll-px-1 gap-5 overflow-x-auto p-1 pb-4"
        data-testid="recent-streams"
      >
        <!-- relative: keeps the sr-only text inside the scroll container, so it cannot widen the page -->
        <VideoCard
          v-for="v in videos"
          :key="v.url"
          :url="v.url"
          :title="v.title"
          :thumbnail="v.thumbnail_url"
          :duration="formatDuration(v.duration_seconds)"
          :date="formatUtcDate(v.started_at)"
          :aria-current="playing?.video.url === v.url ? 'true' : undefined"
          class="relative rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          @focus="reveal"
          @click="play($event, v)"
        >
          <span class="sr-only">{{ canPlay && twitchVideoId(v.url) ? '（在此頁播放 · Play on this page）' : '（在 Twitch 觀看，新分頁 · Watch on Twitch, opens in a new tab）' }}</span>
        </VideoCard>
      </div>
    </section>
  </div>
</template>
