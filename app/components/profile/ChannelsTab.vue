<script setup lang="ts">
// The Channels tab: one card per channel of a creator. Everything comes with the profile response; nothing is fetched here.
import type { Channel } from '~/types/channel'

const props = defineProps<{ channels: Channel[] }>()

const PLATFORMS = {
  twitch: { label: 'Twitch', icon: 'i-simple-icons-twitch' },
  youtube: { label: 'YouTube', icon: 'i-simple-icons-youtube' }
}

// A lone card spans the tab, so from sm up it is a header row: avatar, text (badge and date under the handle), button, platform.
const WIDE = {
  body: 'sm:grid sm:grid-cols-[auto_minmax(0,1fr)_auto_auto] sm:gap-y-1',
  head: 'sm:contents',
  avatar: 'sm:row-span-2',
  meta: 'sm:col-start-2 sm:gap-1',
  button: 'sm:col-start-3 sm:row-start-1 sm:mt-0',
  icon: 'sm:col-start-4 sm:row-start-1'
}
const wide = computed<Partial<typeof WIDE>>(() => props.channels.length === 1 ? WIDE : {})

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
      class="grid gap-3"
      :class="{ 'sm:grid-cols-2': channels.length > 1 }"
      data-testid="channels-tab"
    >
      <li
        v-for="c in channels"
        :key="c.provider"
        class="min-w-0"
      >
        <UCard
          :ui="{ root: 'h-full rounded-xl shadow-sm', body: `flex h-full flex-col items-start gap-3 ${wide.body ?? ''}` }"
          :data-testid="`channel-card-${c.provider}`"
        >
          <div
            class="flex w-full items-center gap-3"
            :class="wide.head"
          >
            <UAvatar
              :src="c.avatar_url ?? undefined"
              :icon="PLATFORMS[c.provider].icon"
              alt=""
              size="3xl"
              class="shrink-0"
              :class="wide.avatar"
            />
            <div class="min-w-0 flex-1">
              <h2 class="break-words text-lg font-bold">
                {{ c.name }}
              </h2>
              <p
                v-if="c.login"
                class="break-all font-mono text-sm text-muted"
              >
                @{{ c.login }}
              </p>
            </div>
            <span
              class="flex shrink-0 self-start"
              :class="wide.icon"
            >
              <UIcon
                :name="PLATFORMS[c.provider].icon"
                class="size-5"
                aria-hidden="true"
              />
              <span class="sr-only">{{ PLATFORMS[c.provider].label }}</span>
            </span>
          </div>

          <div
            v-if="c.inactive || formatUtcDate(c.last_active_at)"
            class="flex flex-col items-start gap-3"
            :class="wide.meta"
          >
            <UBadge
              v-if="c.inactive"
              color="neutral"
              variant="subtle"
              label="暫停更新 · Inactive"
              data-testid="channel-inactive"
            />
            <p
              v-if="formatUtcDate(c.last_active_at)"
              class="text-sm text-muted"
              data-testid="channel-last-active"
            >
              上次活動 · Last active <span class="font-mono">{{ formatUtcDate(c.last_active_at) }}</span>
            </p>
          </div>

          <UButton
            :to="c.url"
            target="_blank"
            rel="noopener noreferrer"
            color="neutral"
            variant="outline"
            class="mt-auto max-sm:min-h-11 max-sm:w-full max-sm:justify-center"
            :class="wide.button"
            trailing-icon="i-lucide-external-link"
            label="前往頻道 · Visit channel"
            :aria-label="`前往頻道 · Visit channel: ${c.name}, ${PLATFORMS[c.provider].label}（新分頁 · new tab）`"
            data-testid="channel-link"
          />
        </UCard>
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
