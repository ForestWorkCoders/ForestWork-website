<script setup lang="ts">
// The Channels tab: one card per channel of a creator. Everything comes with the profile response; nothing is fetched here.
import type { Channel } from '~/types/channel'

const props = defineProps<{ channels: Channel[] }>()

// Only Twitch channels carry videos, and a member has at most one
const videos = computed(() => props.channels.flatMap(c => c.videos))

// Chrome leaves a half-visible card where it is when Tab reaches it. Keyboard only: a mouse press must not move the card.
function reveal(e: FocusEvent) {
  const card = e.target as HTMLElement
  if (card.matches(':focus-visible')) card.scrollIntoView({ block: 'nearest', inline: 'nearest' })
}
</script>

<template>
  <div class="min-w-0 space-y-8">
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
          class="relative rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          @focus="reveal"
        >
          <span class="sr-only">（在 Twitch 觀看，新分頁 · Watch on Twitch, opens in a new tab）</span>
        </VideoCard>
      </div>
    </section>
  </div>
</template>
