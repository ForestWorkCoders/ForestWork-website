<script setup lang="ts">
// 3D skin viewer. skinview3d (with three.js) is imported only here, in the browser, once the Minecraft tab has opened.
import type { SkinViewer } from 'skinview3d'

const props = defineProps<{ uuid: string, name: string, cape: string | null, active: boolean }>()

const canvas = ref<HTMLCanvasElement | null>(null)
const paused = ref(false)
const state = ref<'loading' | 'ready' | 'fallback'>('loading')
const headFailed = ref(false)
const capeLoaded = ref(false)
const back = ref<'cape' | 'elytra'>('cape') // a view preference like pause: kept across accounts
const BACK = [{ value: 'cape', label: '披風 · Cape' }, { value: 'elytra', label: '鞘翅 · Elytra' }] as const
let viewer: SkinViewer | null = null
let gone = false

async function loadImage(src: string) {
  const img = new Image()
  img.crossOrigin = 'anonymous'
  img.src = src
  await img.decode()
  return img
}

/** The image is fetched here, not by the viewer, so a slow earlier account can never overwrite a later one */
async function loadSkin() {
  const uuid = props.uuid
  state.value = 'loading'
  try {
    const skin = await loadImage(`https://mc-heads.net/skin/${encodeURIComponent(uuid)}`)
    if (gone || uuid !== props.uuid) return
    viewer!.loadSkin(skin)
    state.value = 'ready'
  } catch {
    if (uuid === props.uuid) state.value = 'fallback'
  }
}

/** A cape that fails to load leaves no switch and no error */
async function loadCape() {
  const url = props.cape
  capeLoaded.value = false
  viewer!.loadCape(null)
  if (!url) return
  try {
    const cape = await loadImage(url)
    if (gone || url !== props.cape) return
    viewer!.loadCape(cape, { backEquipment: back.value })
    capeLoaded.value = true
  } catch {
    // the skin stays as it is
  }
}

/** While paused, a press also turns the back to the visitor, or the cape could not be seen */
function pickBack(value: 'cape' | 'elytra') {
  back.value = value
  if (!paused.value || !viewer) return
  viewer.resetCameraPose() // undoes a drag, the zoom stays
  viewer.playerWrapper.rotation.y = Math.PI
}

async function createViewer() {
  const { SkinViewer } = await import('skinview3d')
  if (gone) return
  viewer = new SkinViewer({ canvas: canvas.value!, width: 240, height: 320 })
  viewer.autoRotate = !paused.value
  viewer.renderPaused = !props.active
  viewer.controls.enableZoom = false // the wheel scrolls the page
  canvas.value!.style.touchAction = 'pan-y' // and so does a vertical swipe
  await Promise.all([loadSkin(), loadCape()])
}

onMounted(() => {
  paused.value = prefersReducedMotion()
  // No WebGL (or the chunk failed to load): the static head
  createViewer().catch(() => (state.value = 'fallback'))
})
onBeforeUnmount(() => {
  gone = true
  viewer?.dispose()
})

watch(() => props.uuid, () => {
  headFailed.value = false // also without a viewer (no WebGL)
  if (viewer) loadSkin()
})
watch(() => props.cape, () => {
  if (viewer) loadCape()
})
watch(back, (b) => {
  if (viewer && capeLoaded.value) viewer.playerObject.backEquipment = b
})
watch(() => props.active, (active) => {
  if (viewer) viewer.renderPaused = !active
})
watch(paused, (p) => {
  if (viewer) viewer.autoRotate = !p
})
</script>

<template>
  <div class="flex flex-col items-center gap-3">
    <div
      class="flex h-80 w-60 max-w-full items-center justify-center"
      data-testid="minecraft-skin"
      :data-state="state"
      :data-cape="capeLoaded ? back : 'none'"
    >
      <canvas
        v-show="state !== 'fallback'"
        ref="canvas"
        role="img"
        :aria-label="`${name} 的 Minecraft 外觀 · Minecraft skin of ${name}`"
      />
      <template v-if="state === 'fallback'">
        <img
          v-if="!headFailed"
          :src="`https://mc-heads.net/avatar/${encodeURIComponent(uuid)}`"
          :alt="`${name} 的 Minecraft 頭像 · Minecraft head of ${name}`"
          class="size-32 rounded-lg [image-rendering:pixelated]"
          data-testid="minecraft-skin-fallback"
          @error="headFailed = true"
        >
        <p
          v-else
          class="max-w-full break-all rounded-lg border border-default bg-elevated p-4 font-mono text-sm font-bold"
          data-testid="minecraft-skin-fallback"
        >
          {{ name }}
        </p>
      </template>
    </div>
    <div
      v-if="capeLoaded && state !== 'fallback'"
      role="group"
      aria-label="背部裝備 · Back equipment"
      class="flex flex-wrap justify-center gap-1"
      data-testid="minecraft-back-switch"
    >
      <UButton
        v-for="b in BACK"
        :key="b.value"
        size="sm"
        :color="b.value === back ? 'primary' : 'neutral'"
        :variant="b.value === back ? 'solid' : 'soft'"
        :label="b.label"
        class="max-sm:min-h-11"
        :aria-pressed="b.value === back"
        @click="pickBack(b.value)"
      />
    </div>
    <UButton
      v-if="state !== 'fallback'"
      size="sm"
      color="neutral"
      :variant="paused ? 'solid' : 'soft'"
      icon="i-lucide-pause"
      label="暫停旋轉 · Pause rotation"
      class="max-sm:min-h-11"
      :aria-pressed="paused"
      data-testid="minecraft-skin-pause"
      @click="paused = !paused"
    />
  </div>
</template>
