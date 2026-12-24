<template>
  <!-- The app has no <UApp>/TooltipProvider (app.vue is shared), so UTooltip would throw in SSR: this is a small
       disclosure instead. A real <button> is focusable by keyboard and tappable; hover, focus and tap open it, Esc/blur/tap close it.
       Hover is mouse-only so a tap's synthetic leave can't close it. -->
  <button
    :id="id"
    ref="trigger"
    type="button"
    class="cursor-help underline decoration-dotted underline-offset-2 rounded focus-visible:outline-2 focus-visible:outline-primary"
    :aria-describedby="open ? tipId : undefined"
    @click="toggle"
    @focus="show"
    @blur="hide"
    @pointerenter="hover($event, show)"
    @pointerleave="hover($event, hide)"
    @keydown.esc="hide"
  >
    Clutches<span class="sr-only"> (1vN rounds won)</span>
  </button>
  <Teleport
    v-if="open"
    to="body"
  >
    <div
      :id="tipId"
      role="tooltip"
      class="fixed z-50 max-w-60 -translate-x-1/2 rounded-md bg-inverted px-2.5 py-1.5 text-xs font-normal text-inverted shadow-lg"
      :style="{ left: `${pos.x}px`, top: `${pos.y}px` }"
    >
      Clutches: rounds won as the last player alive against N opponents (1vN)
    </div>
  </Teleport>
</template>

<script setup lang="ts">
const id = useId()
const tipId = `${id}-tip`
const trigger = ref<HTMLElement | null>(null)
const open = ref(false)
const pos = reactive({ x: 0, y: 0 })

function show() {
  const r = trigger.value?.getBoundingClientRect()
  if (r) {
    pos.x = Math.min(Math.max(r.left + r.width / 2, 120), window.innerWidth - 120)
    pos.y = r.bottom + 8
  }
  open.value = true
}
const hide = () => {
  open.value = false
}
function hover(e: PointerEvent, action: () => void) {
  if (e.pointerType === 'mouse') action()
}
// a tap focuses first (show), so the click that follows must not close it again
function toggle() {
  if (!open.value) show()
}
</script>
