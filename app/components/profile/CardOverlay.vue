<script setup lang="ts">
// The picked-up card: full art over a dark scrim, the finish fully alive, #n/total over the member's own cards.
// Esc closes (UModal); arrows and horizontal swipe move; on a phone the gyro tilts it (iOS asks first, from a tap).
import { CARD_FINISH_LABELS, type OwnedCard } from '~/utils/cards'

const props = defineProps<{ cards: OwnedCard[] }>()
/** Position in `cards`, null = closed */
const index = defineModel<number | null>('index', { default: null })

const open = computed({
  get: () => index.value !== null,
  set: (v) => {
    if (!v) index.value = null
  }
})
const card = computed(() => (index.value === null ? null : props.cards[index.value] ?? null))
const last = computed(() => props.cards.length - 1)
const go = (step: number) => {
  if (index.value !== null) index.value = Math.min(last.value, Math.max(0, index.value + step))
}

const stage = ref<HTMLElement | null>(null)
const { onPointerMove, onPointerLeave } = useCardTilt(stage)
const { mode, request } = useGyroTilt(stage, open)

// Swipe: a mostly-horizontal drag of 50px or more
let startX = 0
let startY = 0
const onPointerDown = (e: PointerEvent) => ([startX, startY] = [e.clientX, e.clientY])
function onPointerUp(e: PointerEvent) {
  const dx = e.clientX - startX
  if (Math.abs(dx) >= 50 && Math.abs(dx) > Math.abs(e.clientY - startY) * 1.5) go(dx < 0 ? 1 : -1)
}

// Focus goes back to the tile of the card on screen (the browser would pick the opener, which may be another card)
let lastId = ''
watch(card, c => c && (lastId = c.id))
function focusTile(e: Event) {
  e.preventDefault()
  document.querySelector<HTMLElement>(`[data-card-id="${CSS.escape(lastId)}"]`)?.focus()
}

const ui = { overlay: 'bg-black/85 backdrop-blur-none', content: 'bg-transparent shadow-none ring-0 max-w-md w-full' }
const ghost = 'text-white hover:bg-white/15 focus-visible:outline-white disabled:opacity-40'
</script>

<template>
  <UModal
    v-model:open="open"
    :title="card?.title ?? ''"
    description="卡片 · Card"
    :ui="ui"
    :content="{ onCloseAutoFocus: focusTile }"
  >
    <template #content="{ close }">
      <div
        v-if="card"
        class="flex flex-col items-center gap-3 p-4"
        data-testid="card-overlay"
        @keydown.left.prevent="go(-1)"
        @keydown.right.prevent="go(1)"
      >
        <div class="flex w-full justify-end">
          <UButton
            icon="i-lucide-x"
            color="neutral"
            variant="ghost"
            aria-label="關閉 · Close"
            :class="ghost"
            data-testid="card-close"
            @click="close"
          />
        </div>

        <div
          ref="stage"
          class="stage w-full touch-pan-y select-none"
          @pointerdown="onPointerDown"
          @pointerup="onPointerUp"
          @pointermove="onPointerMove"
          @pointerleave="onPointerLeave"
        >
          <div class="card3d shadow-lg">
            <ProfileCardArt
              :key="card.id"
              :src="card.imageUrl"
              :alt="card.title"
              :finish="card.finish"
              :lazy="false"
            />
          </div>
        </div>

        <p class="text-center text-sm font-semibold text-white">
          {{ CARD_FINISH_LABELS[card.finish] }}
          <span
            v-if="card.count > 1"
            class="ml-1 font-mono text-xs"
          >×{{ card.count }}</span>
        </p>

        <UButton
          v-if="mode === 'ask'"
          size="sm"
          color="neutral"
          variant="outline"
          icon="i-lucide-smartphone"
          label="Tilt with your phone"
          :class="ghost"
          data-testid="card-tilt-permission"
          @click="request"
        />

        <div class="flex w-full items-center justify-between">
          <UButton
            icon="i-lucide-chevron-left"
            color="neutral"
            variant="ghost"
            aria-label="上一張 · Previous card"
            :disabled="index === 0"
            :class="ghost"
            data-testid="card-prev"
            @click="go(-1)"
          />
          <span
            class="font-mono text-sm text-white"
            data-testid="card-overlay-position"
          >#{{ (index ?? 0) + 1 }}/{{ cards.length }}</span>
          <UButton
            icon="i-lucide-chevron-right"
            color="neutral"
            variant="ghost"
            aria-label="下一張 · Next card"
            :disabled="index === last"
            :class="ghost"
            data-testid="card-next"
            @click="go(1)"
          />
        </div>
      </div>
    </template>
  </UModal>
</template>

<style scoped>
/* The art is 4:7: also fit the height, leaving room for the buttons */
.stage {
  --live: 1;
  max-width: min(100%, 22rem, calc((100dvh - 14rem) * 4 / 7));
}
.card3d {
  border-radius: 0.5rem;
  transform: perspective(900px) rotateX(var(--tilt-y, 0deg)) rotateY(var(--tilt-x, 0deg));
  transition: transform 0.15s ease-out;
}
@media (prefers-reduced-motion: reduce) {
  .card3d {
    transform: none;
    transition: none;
  }
}
</style>
