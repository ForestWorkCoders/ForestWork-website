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
// Last shown position: stays put while the dialog fades out, so the content does not collapse
const at = ref(index.value ?? 0)
watch(index, (i) => {
  if (i !== null) at.value = i
})
const card = computed(() => props.cards[at.value] ?? null)
const last = computed(() => props.cards.length - 1)
const go = (step: number) => {
  if (index.value !== null) index.value = Math.min(last.value, Math.max(0, index.value + step))
}

const stage = ref<HTMLElement | null>(null)
const { onPointerMove, onPointerLeave } = useCardTilt(stage)
const { mode, request } = useGyroTilt(stage, open)

// Swipe: a mostly-horizontal drag of 50px or more
let start: [number, number] | null = null
const onPointerDown = (e: PointerEvent) => (start = [e.clientX, e.clientY])
const onPointerCancel = () => (start = null)
function onPointerUp(e: PointerEvent) {
  if (!start) return
  const dx = e.clientX - start[0]
  const dy = e.clientY - start[1]
  start = null
  if (Math.abs(dx) >= 50 && Math.abs(dx) > Math.abs(dy) * 1.5) go(dx < 0 ? 1 : -1)
}

// Arrows move whatever has focus inside the overlay (a disabled prev/next button drops focus), except in text fields
function onKey(e: KeyboardEvent) {
  const t = e.target as HTMLElement | null
  if (t?.closest('input, textarea, select, [contenteditable]')) return
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
    e.preventDefault()
    go(e.key === 'ArrowLeft' ? -1 : 1)
  }
}
watch(open, (on) => {
  if (on) document.addEventListener('keydown', onKey)
  else document.removeEventListener('keydown', onKey)
})
onBeforeUnmount(() => import.meta.client && document.removeEventListener('keydown', onKey))

// Focus goes back to the tile of the card on screen (the browser would pick the opener, which may be another card)
function focusTile(e: Event) {
  e.preventDefault()
  document.querySelector<HTMLElement>(`[data-card-id="${CSS.escape(card.value?.id ?? '')}"]`)?.focus()
}

const ui = { overlay: 'bg-black/85 backdrop-blur-none', content: 'bg-transparent shadow-none ring-0 max-w-md w-full' }
const ghost = 'text-white hover:bg-white/15 focus-visible:outline-white disabled:opacity-40'
// Outline button: opaque bg-default + text-default, so it reads on the dark scrim in both colour modes
const chip = 'text-xs font-semibold focus-visible:outline-primary-300'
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
          @pointercancel="onPointerCancel"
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
          :class="chip"
          data-testid="card-tilt-permission"
          @click="request"
        />

        <div class="flex w-full items-center justify-between">
          <UButton
            icon="i-lucide-chevron-left"
            color="neutral"
            variant="ghost"
            aria-label="上一張 · Previous card"
            :disabled="at === 0"
            :class="ghost"
            data-testid="card-prev"
            @click="go(-1)"
          />
          <span
            class="font-mono text-sm text-white"
            data-testid="card-overlay-position"
          >#{{ at + 1 }}/{{ cards.length }}</span>
          <UButton
            icon="i-lucide-chevron-right"
            color="neutral"
            variant="ghost"
            aria-label="下一張 · Next card"
            :disabled="at === last"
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
