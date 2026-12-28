<script setup lang="ts">
// One tab's tree in a pannable box: buttons over an SVG of connectors. Arrows move the focus, a click selects.
import type { AdvancementNode } from '~/types/minecraft'
import { FRAME_LABELS, connector, iconUrl, layout, move, plainTitle, rootOf, type LayoutNode, type Point } from '~/utils/advancements'

const props = defineProps<{
  /** The nodes of one tab */
  nodes: AdvancementNode[]
  iconBase: string
  earned: ReadonlyMap<string, string>
  selectedId: string
  /** Ids that pass the filter and search; null when neither is on */
  found: ReadonlySet<string> | null
  zoomedOut: boolean
  /** Names the tab for screen readers */
  label: string
}>()
const emit = defineEmits<{ select: [id: string] }>()

const PAD = 14
const ROW = 95
const HEIGHT = 92
const phone = ref(false)
const width = computed(() => (phone.value ? 98 : 108))
const column = computed(() => (phone.value ? 100 : 114))
const zoom = computed(() => (props.zoomedOut ? 0.5 : 1))

const byId = computed(() => new Map(props.nodes.map(n => [n.id, n])))
const places = computed(() => layout(props.nodes))
const placeById = computed(() => new Map(places.value.map(p => [p.id, p])))
const size = computed(() => ({
  width: `${Math.max(0, ...places.value.map(p => p.x)) * column.value + width.value + 2 * PAD}px`,
  height: `${Math.max(0, ...places.value.map(p => p.y)) * ROW + HEIGHT + 2 * PAD}px`,
  zoom: zoom.value
}))
const centre = (p: LayoutNode): Point => ({ x: PAD + p.x * column.value + width.value / 2, y: PAD + p.y * ROW + 30 })

// Earned lines last, so they are on top
const edges = computed(() => places.value
  .flatMap((p) => {
    const parent = p.parent ? placeById.value.get(p.parent) : undefined
    return parent ? [{ id: p.id, on: props.earned.has(p.id), d: connector(centre(parent), centre(p), column.value) }] : []
  })
  .sort((a, b) => Number(a.on) - Number(b.on)))

const buttons = computed(() => places.value.map((p) => {
  const node = byId.value.get(p.id)!
  const on = props.earned.has(p.id)
  const match = props.found && (props.found.has(p.id) ? '符合 Match' : '不符合 No match')
  const name = [plainTitle(node.title_zh), plainTitle(node.title_en), FRAME_LABELS[node.frame], on ? '已達成 Earned' : '未達成 Not earned', node.hidden && '隱藏 Hidden', match]
  return {
    node,
    on,
    name: name.filter(Boolean).join(', '),
    dim: !!props.found && !props.found.has(p.id),
    style: { left: `${PAD + p.x * column.value}px`, top: `${PAD + p.y * ROW}px`, width: `${width.value}px`, height: `${HEIGHT}px` }
  }
}))

// Roving tabindex: the focused node, else the selected one (the first match while filtering)
const focused = ref<string | null>(null)
const tabbable = computed(() => focused.value ?? (props.found && places.value.find(p => props.found!.has(p.id))?.id) ?? props.selectedId)
watch(() => [props.nodes, props.found], () => (focused.value = null))

const pan = useTemplateRef('pan')
const behavior = (): ScrollBehavior => (prefersReducedMotion() ? 'auto' : 'smooth')

/** Scrolls the box only, never the page */
function scrollToNode(id: string, left: 'start' | 'centre', how: ScrollBehavior) {
  const box = pan.value
  const p = placeById.value.get(id)
  if (!box || !p) return
  const { x, y } = centre(p)
  box.scrollTo({ left: left === 'start' ? 0 : x * zoom.value - box.clientWidth / 2, top: y * zoom.value - box.clientHeight / 2, behavior: how })
}
const home = () => scrollToNode(rootOf(props.nodes).id, 'start', 'auto')

watch(() => [props.nodes, props.zoomedOut], home, { flush: 'post' })
watch(() => props.found, (found) => {
  const first = found && places.value.find(p => found.has(p.id))
  if (first) scrollToNode(first.id, 'centre', behavior())
}, { flush: 'post' })

onMounted(() => {
  const narrow = window.matchMedia('(max-width: 767px)')
  const update = () => (phone.value = narrow.matches)
  update()
  narrow.addEventListener('change', update)
  onBeforeUnmount(() => narrow.removeEventListener('change', update))
  nextTick(home)
})

// Not every browser focuses a clicked button
function select(id: string) {
  focused.value = id
  emit('select', id)
}

function onKeydown(event: KeyboardEvent, id: string) {
  if (!/^(Arrow(Left|Right|Up|Down)|Home|End)$/.test(event.key) || event.altKey || event.ctrlKey || event.metaKey) return
  event.preventDefault()
  const next = move(places.value, id, event.key)
  const el = pan.value?.querySelector<HTMLElement>(`[data-id="${CSS.escape(next)}"]`)
  el?.focus({ preventScroll: true })
  el?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: behavior() })
}

// Mouse drag pans; touch scrolls natively. Once it is a drag the box captures the pointer, so no node gets the click.
let drag: { x: number, y: number, left: number, top: number } | null = null

function onPointerdown(event: PointerEvent) {
  if (event.pointerType !== 'mouse' || event.button !== 0) return
  drag = { x: event.clientX, y: event.clientY, left: pan.value!.scrollLeft, top: pan.value!.scrollTop }
}

function onPointermove(event: PointerEvent) {
  if (!drag || !event.buttons) return void (drag = null)
  const [dx, dy] = [event.clientX - drag.x, event.clientY - drag.y]
  const box = pan.value!
  if (!box.hasPointerCapture(event.pointerId)) {
    if (Math.hypot(dx, dy) <= 4) return
    box.setPointerCapture(event.pointerId)
  }
  box.scrollTo(drag.left - dx, drag.top - dy)
}
</script>

<template>
  <div
    ref="pan"
    class="relative h-[420px] min-w-0 cursor-grab select-none overflow-auto overscroll-x-contain bg-[radial-gradient(var(--ui-border)_1px,transparent_1px)] bg-[size:22px_22px] active:cursor-grabbing md:h-[560px]"
    role="group"
    :aria-label="`${label}：以方向鍵移動 · Use the arrow keys to move`"
    data-testid="advancement-tree"
    @pointerdown="onPointerdown"
    @pointermove="onPointermove"
    @pointerup="drag = null"
    @pointercancel="drag = null"
  >
    <div
      class="relative"
      :style="size"
    >
      <svg
        class="pointer-events-none absolute inset-0 size-full"
        fill="none"
        aria-hidden="true"
      >
        <path
          v-for="edge in edges"
          :key="edge.id"
          :d="edge.d"
          :class="edge.on ? 'stroke-primary stroke-[2.5]' : 'stroke-(--ui-border-accented) stroke-2 [stroke-dasharray:4_3]'"
        />
      </svg>
      <button
        v-for="b in buttons"
        :key="b.node.id"
        type="button"
        class="group absolute flex cursor-pointer flex-col items-center rounded-md focus-visible:outline-2 focus-visible:outline-primary motion-safe:transition-opacity"
        :class="b.dim ? 'opacity-15 focus-visible:opacity-100' : ''"
        :style="b.style"
        :tabindex="b.node.id === tabbable ? 0 : -1"
        :aria-label="b.name"
        :aria-current="b.node.id === selectedId ? 'true' : undefined"
        :data-id="b.node.id"
        @click="select(b.node.id)"
        @focus="focused = b.node.id"
        @keydown="onKeydown($event, b.node.id)"
      >
        <ProfileAdvancementShape
          :frame="b.node.frame"
          :earned="b.on"
          :selected="b.node.id === selectedId"
          class="size-15"
        >
          <ProfileAdvancementIcon
            :src="iconUrl(iconBase, b.node.icon)"
            :earned="b.on"
            class="size-9"
          />
        </ProfileAdvancementShape>
        <span
          class="mt-0.5 line-clamp-2 rounded bg-default px-1 text-center text-xs leading-[15px]"
          :class="[
            b.node.id === selectedId ? 'text-primary' : b.on ? 'text-default' : 'text-muted',
            b.on ? 'font-semibold' : '',
            b.dim || zoomedOut ? 'invisible' : ''
          ]"
        ><ProfileAdvancementTitle :title="b.node.title_zh || b.node.title_en" /></span>
      </button>
    </div>
  </div>
</template>
