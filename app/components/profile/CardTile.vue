<script setup lang="ts">
// One card in the grid: the thumbnail, and a quiet footer with the copy count. Hover lifts and tilts it.
import { CARD_FINISH_LABELS, type OwnedCard } from '~/utils/cards'

const props = defineProps<{ card: OwnedCard }>()
defineEmits<{ open: [] }>()

const root = ref<HTMLElement | null>(null)
const { onPointerMove, onPointerLeave } = useCardTilt(root)
const label = computed(() => `${props.card.title}, ${CARD_FINISH_LABELS[props.card.finish]}${props.card.count > 1 ? `, ×${props.card.count}` : ''}`)
</script>

<template>
  <button
    ref="root"
    type="button"
    class="tile group block w-full rounded-lg text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
    :aria-label="label"
    :data-card-id="card.id"
    data-testid="card-tile"
    @click="$emit('open')"
    @pointermove="onPointerMove"
    @pointerleave="onPointerLeave"
  >
    <span class="lift block rounded-lg shadow-sm group-hover:shadow-lg">
      <ProfileCardArt
        :src="card.thumbUrl"
        :alt="card.title"
        :finish="card.finish"
      />
    </span>
    <!-- Always there, so tiles with and without copies keep one height -->
    <span class="mt-1 block h-5 text-right font-mono text-xs text-muted">
      <span
        v-if="card.count > 1"
        data-testid="card-count"
      >×{{ card.count }}</span>
    </span>
  </button>
</template>

<style scoped>
.lift {
  transform: perspective(700px) translateY(calc(var(--live, 0) * -4px)) rotateX(var(--tilt-y, 0deg)) rotateY(var(--tilt-x, 0deg))
    scale(calc(1 + var(--live, 0) * 0.03));
  transition:
    transform 0.15s ease-out,
    box-shadow 0.3s;
}
.tile:focus-visible {
  --live: 1;
}
@media (hover: hover) {
  .tile:hover {
    --live: 1;
  }
}
@media (prefers-reduced-motion: reduce) {
  .lift {
    transform: none;
    transition: none;
  }
}
</style>
