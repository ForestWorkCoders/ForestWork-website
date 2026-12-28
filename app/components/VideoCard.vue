<script setup lang="ts">
// One video as a link: thumbnail, length, title, date. Used by the tournament VODs tab and the profile Channels tab.
// Extra content (screen-reader text) goes in the default slot; classes fall through to the link.
defineProps<{ url: string, title: string, thumbnail: string | null, duration: string, date: string | null }>()

const img = useTemplateRef<HTMLImageElement>('img')
const broken = ref(false)
// An image that failed before hydration never fires @error
onMounted(() => {
  if (img.value?.complete && img.value.naturalWidth === 0) broken.value = true
})
</script>

<template>
  <a
    :href="url"
    target="_blank"
    rel="noopener noreferrer"
    class="snap-start shrink-0 w-[280px] md:w-[320px] group flex flex-col gap-2"
  >
    <div class="relative aspect-video rounded-xl overflow-hidden bg-gray-200 dark:bg-accented border border-gray-200 dark:border-default">
      <img
        v-if="thumbnail && !broken"
        ref="img"
        :src="thumbnail"
        alt=""
        loading="lazy"
        class="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
        @error="broken = true"
      >
      <div
        v-else
        class="flex h-full items-center justify-center"
        data-testid="video-fallback"
      >
        <UIcon
          name="i-simple-icons-twitch"
          class="w-10 h-10 text-muted"
          aria-hidden="true"
        />
      </div>
      <div
        v-if="duration"
        class="absolute bottom-2 right-2 px-1.5 py-0.5 rounded bg-black/80 text-white text-xs font-mono font-bold tracking-wider"
      >
        {{ duration }}
      </div>
    </div>
    <div class="flex flex-col">
      <h3 class="font-semibold text-sm text-gray-900 dark:text-gray-200 line-clamp-2 group-hover:text-amber-700 dark:group-hover:text-amber-500 transition-colors leading-tight">{{ title }}</h3>
      <span class="text-xs text-muted mt-1">{{ date }}</span>
    </div>
    <slot />
  </a>
</template>
