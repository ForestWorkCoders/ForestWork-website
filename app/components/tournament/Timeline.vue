<script setup lang="ts">
// Events on a vertical line, each with a round icon marker.
import type { TimelineItem } from '~/types/timeline'

const props = defineProps<{ items: TimelineItem[] }>()

// One width for every time in the list; a rough time such as "~120 min" needs more
const slot = computed(() => props.items.some(i => i.rough) ? 'w-20' : 'w-12')
</script>

<template>
  <ol class="ml-3.5 border-l-2 border-gray-200 dark:border-default">
    <li
      v-for="(item, i) in items"
      :key="i"
      class="relative flex flex-wrap items-center gap-x-3.5 gap-y-2 py-2.5 pl-7 text-sm"
    >
      <span
        class="absolute -left-[15px] flex size-7 items-center justify-center rounded-full border border-gray-200 dark:border-default"
        :class="item.highlight ? 'bg-primary text-inverted' : 'bg-elevated text-muted'"
        aria-hidden="true"
      >
        <UIcon
          :name="item.icon"
          class="size-4"
        />
      </span>
      <a
        v-if="item.href"
        :href="item.href"
        target="_blank"
        rel="noopener noreferrer"
        :aria-label="`${item.time ?? ''} 開啟影片 · Open the video`.trim()"
        class="font-bold tabular-nums text-primary hover:underline"
        :class="slot"
      ><template v-if="item.time">{{ item.time }}</template><UIcon
        v-else
        name="i-lucide-play"
        class="size-4 align-middle"
      /></a>
      <span
        v-else-if="item.time"
        class="tabular-nums"
        :class="slot"
      >{{ item.time }}</span>
      <TournamentPerson
        v-for="(person, n) in item.people"
        :key="n"
        :person="person"
        :size="28"
      />
      <span class="text-toned">{{ item.text }}</span>
      <TournamentPerson
        v-if="item.by"
        :person="item.by"
        :size="28"
      />
    </li>
  </ol>
</template>
