<script setup lang="ts">
// The frame behind an advancement icon. The caller sets the size; the icon goes in the slot.
import type { AdvancementFrame } from '~/types/minecraft'

const props = defineProps<{ frame: AdvancementFrame, earned: boolean, selected?: boolean }>()

// 16 points, radius 28.5 and 23.5 in turn
const STAR = Array.from({ length: 16 }, (_, i) => {
  const a = i * Math.PI / 8 - Math.PI / 2
  const r = i % 2 ? 23.5 : 28.5
  return `${(30 + r * Math.cos(a)).toFixed(1)},${(30 + r * Math.sin(a)).toFixed(1)}`
}).join(' ')

const paint = computed(() => {
  if (!props.earned) return 'fill-(--ui-bg) stroke-(--ui-text-muted) [stroke-dasharray:4_3]'
  if (props.frame === 'challenge') return 'fill-amber-100 stroke-amber-700 dark:fill-amber-950 dark:stroke-amber-400'
  return 'fill-[color-mix(in_oklab,var(--ui-primary)_18%,var(--ui-bg))] stroke-primary'
})
</script>

<template>
  <span class="relative grid shrink-0 place-items-center">
    <svg
      viewBox="0 0 60 60"
      class="absolute inset-0 size-full"
      :class="[paint, selected ? 'stroke-[3.5]' : 'stroke-2 group-hover:stroke-[3.5]']"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <rect
        v-if="frame === 'task'"
        x="4"
        y="4"
        width="52"
        height="52"
        rx="12"
      />
      <circle
        v-else-if="frame === 'goal'"
        cx="30"
        cy="30"
        r="27"
      />
      <polygon
        v-else
        :points="STAR"
      />
    </svg>
    <slot />
  </span>
</template>
