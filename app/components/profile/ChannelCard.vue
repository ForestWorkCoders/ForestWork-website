<script setup lang="ts">
// One channel of a creator: banner, avatar, name, badges, description, last active and the visit button (the only link).
// A live Twitch channel also gets a badge and, where the page can play it, a button that asks the tab to.
import type { Channel } from '~/types/channel'

const props = defineProps<{ channel: Channel, live?: boolean, canPlay?: boolean }>()
const emit = defineEmits<{ play: [e: MouseEvent] }>()

const isLive = computed(() => props.live && props.channel.provider === 'twitch')
const playable = computed(() => isLive.value && props.canPlay && !!twitchChannelName(props.channel))

const PLATFORMS = {
  twitch: { label: 'Twitch', icon: 'i-simple-icons-twitch' },
  youtube: { label: 'YouTube', icon: 'i-simple-icons-youtube' }
}
const platform = computed(() => PLATFORMS[props.channel.provider])
const lastActive = computed(() => formatUtcDate(props.channel.last_active_at))

const banner = useTemplateRef<HTMLImageElement>('banner')
const broken = ref(false)
// An image that failed before hydration never fires @error
onMounted(() => {
  if (banner.value?.complete && banner.value.naturalWidth === 0) broken.value = true
})
</script>

<template>
  <UCard
    :ui="{ root: 'h-full rounded-xl shadow-sm', body: 'flex h-full flex-col p-0 sm:p-0' }"
    :data-testid="`channel-card-${channel.provider}`"
  >
    <div class="relative aspect-[5/2] w-full overflow-hidden bg-linear-to-br from-forest-700 to-forest-900 dark:from-forest-900 dark:to-forest-950">
      <img
        v-if="channel.banner_url && !broken"
        ref="banner"
        :src="channel.banner_url"
        alt=""
        loading="lazy"
        class="size-full object-cover"
        data-testid="channel-banner"
        @error="broken = true"
      >
      <img
        v-else
        src="/brand/svg/logo-white.svg"
        alt=""
        class="absolute right-6 top-1/2 h-3/5 -translate-y-1/2 opacity-10"
        data-testid="channel-banner-fallback"
      >
    </div>

    <div class="flex flex-1 flex-col items-start gap-3 p-4 sm:p-6">
      <!-- Negative margin = padding + 24px: half the avatar sits on the banner. The platform icon stays below it, readable on any picture -->
      <div class="-mt-10 sm:-mt-12 flex w-full items-end justify-between">
        <UAvatar
          :src="channel.avatar_url ?? undefined"
          :icon="platform.icon"
          alt=""
          size="3xl"
          class="relative ring-4 ring-bg"
        />
        <span class="flex">
          <UIcon
            :name="platform.icon"
            class="size-5"
            aria-hidden="true"
          />
          <span class="sr-only">{{ platform.label }}</span>
        </span>
      </div>

      <div class="w-full min-w-0">
        <h2 class="break-words text-lg font-bold">
          {{ channel.name }}
        </h2>
        <p
          v-if="channel.login"
          class="break-all font-mono text-sm text-muted"
        >
          @{{ channel.login }}
        </p>
      </div>

      <div
        v-if="isLive || channel.partner || channel.inactive"
        class="flex flex-wrap gap-2"
      >
        <UBadge
          v-if="isLive"
          color="primary"
          variant="solid"
          label="直播中 · Live"
          data-testid="channel-live"
        />
        <UBadge
          v-if="channel.partner"
          color="primary"
          variant="outline"
          label="Twitch Partner"
          data-testid="channel-partner"
        />
        <UBadge
          v-if="channel.inactive && !isLive"
          color="neutral"
          variant="subtle"
          label="暫停更新 · Inactive"
          data-testid="channel-inactive"
        />
      </div>

      <p
        v-if="channel.description"
        class="line-clamp-2 w-full break-words text-sm"
        data-testid="channel-description"
      >
        {{ channel.description }}
      </p>

      <div class="mt-auto flex w-full flex-wrap items-center gap-3">
        <p
          v-if="lastActive"
          class="text-sm text-muted"
          data-testid="channel-last-active"
        >
          上次活動 · Last active <span class="font-mono">{{ lastActive }}</span>
        </p>
        <UButton
          v-if="playable"
          class="max-sm:min-h-11"
          icon="i-lucide-play"
          label="觀看直播 · Watch live"
          :aria-label="`觀看直播 · Watch live: ${channel.name}（在此頁播放 · plays on this page）`"
          data-testid="channel-watch-live"
          @click="emit('play', $event)"
        />
        <UButton
          :to="channel.url"
          target="_blank"
          rel="noopener noreferrer"
          color="neutral"
          variant="outline"
          class="ml-auto max-sm:min-h-11"
          trailing-icon="i-lucide-external-link"
          label="前往頻道 · Visit channel"
          :aria-label="`前往頻道 · Visit channel: ${channel.name}, ${platform.label}（新分頁 · new tab）`"
          data-testid="channel-link"
        />
      </div>
    </div>
  </UCard>
</template>
