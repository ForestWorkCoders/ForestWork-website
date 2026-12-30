<script setup lang="ts">
// A YouTube video played in the page. Nothing of the player loads until the reader presses play.
defineProps<{ id: string, title: string }>()
const playing = ref(false)
</script>

<template>
  <div class="max-w-[760px]">
    <div class="relative aspect-video overflow-hidden rounded-xl bg-black">
      <iframe
        v-if="playing"
        :src="`https://www.youtube-nocookie.com/embed/${id}?autoplay=1`"
        :title="title"
        loading="lazy"
        allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
        allowfullscreen
        class="size-full"
        @load="($event.target as HTMLIFrameElement).focus()"
      />
      <button
        v-else
        type="button"
        :aria-label="`播放 · Play: ${title}`"
        class="size-full cursor-pointer focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary"
        @click="playing = true"
      >
        <TournamentPicture
          :src="`https://i.ytimg.com/vi/${id}/hqdefault.jpg`"
          alt=""
          class="size-full object-cover"
        />
        <span class="absolute inset-0 m-auto flex h-12 w-17 items-center justify-center rounded-xl bg-red-600 text-white">
          <UIcon
            name="i-lucide-play"
            class="size-7"
            aria-hidden="true"
          />
        </span>
      </button>
    </div>
    <p class="mt-2 font-semibold">
      {{ title }}
    </p>
  </div>
</template>
