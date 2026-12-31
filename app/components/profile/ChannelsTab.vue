<script setup lang="ts">
// The Channels tab: one card per channel of a creator. The cards come with the profile response; "live now" is asked once,
// when the tab is first open. The Twitch player (past or live stream, one at a time) is loaded on click.
import type { Channel, ChannelVideo, LiveStatus } from '~/types/channel'
import type { TwitchSource } from '~/utils/twitchPlayer'

const props = defineProps<{ channels: Channel[], memberId: string, active: boolean }>()

// Only Twitch channels carry videos, and a member has at most one
const videos = computed(() => props.channels.flatMap(c => c.videos))

// Twitch needs a player at least 300px high, which at 16:9 is 534px wide
const PLAYER_MIN_WIDTH = 534
const root = useTemplateRef<HTMLElement>('root')
const canPlay = ref(false)
const playing = shallowRef<{ source: TwitchSource, title: string, url: string } | null>(null)
const live = ref<LiveStatus | null>(null)
let asked = false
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

// Any error leaves the cards as they are: not live
async function askLive() {
  asked = true
  live.value = await $fetch<LiveStatus>(`/api/members/${encodeURIComponent(props.memberId)}/live`).catch(() => null)
}
// Client only, and only once this tab is the open one (also straight from ?tab=channels)
onMounted(() => {
  const wanted = () => props.active && props.channels.some(c => c.provider === 'twitch')
  watch(wanted, (now) => {
    if (now && !asked) askLive()
  }, { immediate: true })
})

function open(e: MouseEvent, next: NonNullable<typeof playing.value>) {
  opener = e.currentTarget as HTMLElement
  playing.value = next
}

// A plain left click plays here; a modified click keeps the browser's own behaviour
function playVideo(e: MouseEvent, video: ChannelVideo) {
  const id = twitchVideoId(video.url)
  if (!canPlay.value || !id || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return
  e.preventDefault()
  open(e, { source: { video: id }, title: video.title, url: video.url })
}

function playLive(e: MouseEvent, c: Channel) {
  const channel = twitchChannelName(c)
  if (canPlay.value && channel) open(e, { source: { channel }, title: live.value?.title || c.name, url: c.url })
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
        <ProfileChannelCard
          :channel="c"
          :live="live?.live"
          :can-play="canPlay"
          @play="playLive($event, c)"
        />
      </li>
    </ul>

    <ProfileTwitchPlayer
      v-if="playing"
      :key="playing.url"
      :source="playing.source"
      :title="playing.title"
      :url="playing.url"
      @close="close"
    />

    <section v-if="videos.length">
      <h2 class="mb-3 text-lg font-bold">
        最近直播 · Recent streams
      </h2>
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
          :aria-current="playing?.url === v.url ? 'true' : undefined"
          class="relative rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          @focus="reveal"
          @click="playVideo($event, v)"
        >
          <span class="sr-only">{{ canPlay && twitchVideoId(v.url) ? '（在此頁播放 · Play on this page）' : '（在 Twitch 觀看，新分頁 · Watch on Twitch, opens in a new tab）' }}</span>
        </VideoCard>
      </div>
    </section>
  </div>
</template>
