<script setup lang="ts">
// A player: square head and name, the name a link when the player has a page.
import type { Person } from '~/types/timeline'

withDefaults(defineProps<{
  person: Person
  size?: number
  /** In a table: on phones a smaller head, and a width at which a long name wraps */
  inCell?: boolean
}>(), { size: 32 })
</script>

<template>
  <span
    class="inline-flex items-center gap-2 min-w-0 font-bold"
    :class="{ 'max-sm:gap-1 max-sm:max-w-36 max-sm:[&_img]:size-5!': inCell }"
  >
    <TournamentPicture
      :src="person.avatar"
      :fallback="person.fallback"
      alt=""
      :style="{ width: `${size}px`, height: `${size}px` }"
      class="shrink-0 rounded [image-rendering:pixelated]"
    />
    <NuxtLink
      v-if="person.to"
      :to="person.to"
      class="min-w-0 break-keep break-words text-primary hover:underline focus-visible:underline focus-visible:outline-2 focus-visible:outline-primary"
    >
      {{ person.name }}
    </NuxtLink>
    <span
      v-else
      class="min-w-0 break-keep break-words"
    >{{ person.name }}</span>
  </span>
</template>
