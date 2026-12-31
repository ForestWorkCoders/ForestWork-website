<script setup lang="ts">
import type { TwitchSource } from '~/utils/twitchPlayer'

// A past or live Twitch stream played in the page. Rendered only after a click, so only on the client. Twitch forbids overlays on its player.
const props = defineProps<{ source: TwitchSource, title: string, url: string }>()
const emit = defineEmits<{ close: [] }>()
const src = twitchPlayerSrc(props.source, location.hostname)

// The player opens away from the clicked control, which can put it partly out of the window
const root = useTemplateRef<HTMLElement>('root')
onMounted(() => root.value?.scrollIntoView({ block: 'nearest' }))
</script>

<template>
  <!-- scroll-mt-20: clears the sticky 4rem header -->
  <div
    ref="root"
    class="max-w-[760px] scroll-mt-20 scroll-mb-4"
  >
    <div class="aspect-video overflow-hidden rounded-xl bg-black">
      <iframe
        :src="src"
        :title="title || 'Twitch'"
        allow="autoplay; fullscreen; picture-in-picture"
        allowfullscreen
        class="size-full"
        @load="($event.target as HTMLIFrameElement).focus()"
      />
    </div>
    <p class="mt-2 font-semibold">
      {{ title }}
    </p>
    <div class="mt-2 flex flex-wrap items-center justify-between gap-3">
      <a
        :href="url"
        target="_blank"
        rel="noopener noreferrer"
        class="text-sm underline"
      >在 Twitch 觀看 · Watch on Twitch<span class="sr-only">（新分頁 · opens in a new tab）</span></a>
      <UButton
        color="neutral"
        variant="outline"
        @click="emit('close')"
      >
        關閉 · Close
      </UButton>
    </div>
  </div>
</template>
