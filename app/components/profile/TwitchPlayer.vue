<script setup lang="ts">
// A past Twitch stream played in the page. Rendered only after a click, so only on the client. Twitch forbids overlays on its player.
const props = defineProps<{ videoId: string, title: string, url: string }>()
const emit = defineEmits<{ close: [] }>()
const src = twitchPlayerSrc(props.videoId, location.hostname)
</script>

<template>
  <div class="max-w-[760px]">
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
