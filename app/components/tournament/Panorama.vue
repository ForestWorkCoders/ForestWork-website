<script setup lang="ts">
// A 360° (equirectangular) picture to look around in. It is the flat picture until the viewer has drawn over it,
// and stays flat without WebGL2 or when the viewer's code cannot be downloaded. The parent keys it by `src`.
import { panoramaDrag, panoramaKey, panoramaSwipe, type PanoramaView } from '~/utils/panorama'
import type { createPanorama } from '~/utils/panoramaGl'

const props = defineProps<{ src: string, label: string }>()

const root = useTemplateRef<HTMLDivElement>('root')
const canvas = useTemplateRef<HTMLCanvasElement>('canvas')
const ready = ref(false)
const failed = ref(false)
// The hint has done its job once the view has been turned: it stays away, also after leaving and coming back
const turned = useState(`panorama-turned:${props.src}`, () => false)
let started = false
let gone = false
let view: PanoramaView = { yaw: 0, pitch: 0 }
let viewer: ReturnType<typeof createPanorama> = null
let observer: ResizeObserver | undefined
// The one pointer that is dragging: a second finger is ignored until it ends
let held: { id: number, x: number, y: number, swipe: ReturnType<typeof panoramaSwipe> } | null = null

function stop() {
  observer?.disconnect()
  viewer?.dispose()
  viewer = null
  ready.value = false
}

async function start(image: HTMLImageElement) {
  if (started) return
  started = true
  // Loaded on demand: the flat picture never depends on this download
  const gl = await import('~/utils/panoramaGl').catch(() => null)
  if (gone || !canvas.value) return
  viewer = gl?.createPanorama(canvas.value, image, stop) ?? null
  if (!viewer) return
  viewer.draw(view)
  ready.value = true
  observer = new ResizeObserver(() => viewer?.draw(view))
  observer.observe(canvas.value)
}

function look(next: PanoramaView) {
  // Wrapping the yaw leaves rounding noise, which is not a turn
  turned.value ||= Math.abs(next.yaw - view.yaw) + Math.abs(next.pitch - view.pitch) > 1e-9
  view = next
  viewer?.draw(view)
}

function press(e: PointerEvent) {
  if (e.button !== 0 || held) return
  // A mouse drags at once; a finger first has to show which way it is going
  held = { id: e.pointerId, x: e.clientX, y: e.clientY, swipe: e.pointerType === 'touch' ? null : 'turn' }
  canvas.value?.setPointerCapture(e.pointerId)
}

function move(e: PointerEvent) {
  if (held?.id !== e.pointerId || held.swipe === 'scroll') return
  const dx = e.clientX - held.x
  const dy = e.clientY - held.y
  if (!held.swipe) {
    held.swipe = panoramaSwipe(dx, dy)
    // The turn starts where it is recognised, so nothing jumps
    if (held.swipe === 'turn') Object.assign(held, { x: e.clientX, y: e.clientY })
    return
  }
  // A finger turns sideways only: up and down scrolls the page
  look(panoramaDrag(view, dx, e.pointerType === 'touch' ? 0 : dy, canvas.value!.clientWidth))
  Object.assign(held, { x: e.clientX, y: e.clientY })
}

function release(e: PointerEvent) {
  if (held?.id === e.pointerId) held = null
}

function key(e: KeyboardEvent) {
  const next = e.altKey || e.ctrlKey || e.metaKey ? null : panoramaKey(view, e.key)
  if (!next) return
  e.preventDefault()
  look(next)
}

// A picture that loaded before hydration never fires @load
onMounted(() => {
  const image = root.value?.querySelector('img')
  if (image?.complete && image.naturalWidth) start(image)
})
onBeforeUnmount(() => {
  gone = true
  stop()
})
</script>

<template>
  <div
    v-if="!failed"
    ref="root"
    class="relative"
  >
    <TournamentPicture
      :src="src"
      alt=""
      crossorigin="anonymous"
      class="w-full aspect-[1400/520] object-cover object-center rounded-xl"
      @load="(e: Event) => start(e.target as HTMLImageElement)"
      @fail="failed = true"
    />
    <canvas
      ref="canvas"
      tabindex="0"
      role="application"
      :aria-label="`${label} · 拖曳或用方向鍵環顧 · drag or use arrow keys to look around`"
      class="absolute inset-0 size-full rounded-xl touch-pan-y select-none cursor-grab active:cursor-grabbing focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
      :class="{ invisible: !ready }"
      @pointerdown="press"
      @pointermove="move"
      @lostpointercapture="release"
      @keydown="key"
    />
    <p
      v-if="ready && !turned"
      class="pointer-events-none absolute bottom-2 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-black/70 px-3 py-1 text-xs text-white"
    >
      拖曳環顧 · Drag<span class="max-sm:hidden"> to look around</span>
    </p>
  </div>
</template>
