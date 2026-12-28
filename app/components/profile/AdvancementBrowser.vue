<script setup lang="ts">
// The loaded advancements: tab row, toolbar, tree and detail panel. The picks live here.
import type { AdvancementFrame, SeasonTree, Unlock } from '~/types/minecraft'
import { FRAME_LABELS, iconUrl, matches, rootOf, tabName, tabSummaries, type AdvancementFilter } from '~/utils/advancements'

const props = defineProps<{ tree: SeasonTree, unlocks: Unlock[] }>()

const earned = computed(() => new Map(props.unlocks))
const tabs = computed(() => tabSummaries(props.tree.nodes, earned.value))

const pickedTab = ref<string | null>(null)
const tab = computed(() => tabs.value.find(t => t.id === pickedTab.value) ?? tabs.value[0]!)
const nodes = computed(() => props.tree.nodes.filter(n => n.tab === tab.value.id))

const picked = ref<string | null>(null)
const selected = computed(() => nodes.value.find(n => n.id === picked.value) ?? rootOf(nodes.value))

const FILTERS: { value: AdvancementFilter, label: string }[] = [
  { value: 'all', label: '全部 · All' },
  { value: 'earned', label: '已達成 · Earned' },
  { value: 'missing', label: '未達成 · Missing' }
]
const filter = ref<AdvancementFilter>('all')
const query = ref('')
const zoomedOut = ref(false)
const found = computed(() => {
  if (filter.value === 'all' && !query.value.trim()) return null
  return new Set(nodes.value.filter(n => matches(n, earned.value.has(n.id), filter.value, query.value)).map(n => n.id))
})

const detail = useTemplateRef('detail')

/** On phones the panel is below the tree: bring it into view */
async function select(id: string) {
  picked.value = id
  if (!window.matchMedia('(max-width: 767px)').matches) return
  await nextTick()
  detail.value?.$el.scrollIntoView({ block: 'nearest', behavior: prefersReducedMotion() ? 'auto' : 'smooth' })
}

const FRAMES = Object.keys(FRAME_LABELS) as AdvancementFrame[]
</script>

<template>
  <div class="min-w-0">
    <div
      role="group"
      aria-label="分頁 · Tabs"
      class="flex gap-1 overflow-x-auto border-b border-default p-2.5"
      data-testid="advancement-tabs"
    >
      <button
        v-for="t in tabs"
        :key="t.id"
        type="button"
        class="flex shrink-0 cursor-pointer items-center gap-2 whitespace-nowrap rounded-lg border-2 py-1.5 pr-3 pl-2 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary"
        :class="t.id === tab.id ? 'border-primary bg-primary/10' : 'border-transparent hover:bg-elevated'"
        :aria-pressed="t.id === tab.id"
        @click="pickedTab = t.id"
      >
        <ProfileAdvancementIcon
          :src="iconUrl(tree.iconBase, t.icon)"
          :earned="true"
          class="size-7"
        />
        <span>
          <span class="block text-sm font-bold">{{ tabName(t) }}</span>
          <span class="block font-mono text-xs text-toned">{{ t.earned }} / {{ t.total }}</span>
        </span>
      </button>
    </div>

    <div class="flex flex-wrap items-center gap-x-4 gap-y-2.5 border-b border-default px-3.5 py-3">
      <UInput
        v-model="query"
        type="search"
        icon="i-lucide-search"
        placeholder="搜尋 · Search"
        aria-label="搜尋進度 · Search advancements"
        class="w-full sm:w-56"
        :ui="{ base: 'pointer-coarse:min-h-11' }"
      />
      <div
        role="group"
        aria-label="篩選 · Filter"
        class="flex flex-wrap gap-1"
      >
        <UButton
          v-for="f in FILTERS"
          :key="f.value"
          size="sm"
          :color="filter === f.value ? 'primary' : 'neutral'"
          :variant="filter === f.value ? 'solid' : 'soft'"
          :label="f.label"
          :class="['pointer-coarse:min-h-11', filter === f.value && 'hover:bg-primary active:bg-primary']"
          :aria-pressed="filter === f.value"
          @click="filter = f.value"
        />
      </div>
      <UButton
        size="sm"
        :color="zoomedOut ? 'primary' : 'neutral'"
        :variant="zoomedOut ? 'solid' : 'soft'"
        label="縮小總覽 · Zoom out"
        :class="['pointer-coarse:min-h-11', zoomedOut && 'hover:bg-primary active:bg-primary']"
        :aria-pressed="zoomedOut"
        @click="zoomedOut = !zoomedOut"
      />
      <ul
        class="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted md:ml-auto"
        aria-label="圖例 · Legend"
      >
        <li
          v-for="frame in FRAMES"
          :key="frame"
          class="flex items-center gap-1"
        >
          <ProfileAdvancementShape
            :frame="frame"
            :earned="true"
            class="size-4.5"
          />
          {{ FRAME_LABELS[frame] }}
        </li>
        <li
          v-for="on in [true, false]"
          :key="String(on)"
          class="flex items-center gap-1"
        >
          <ProfileAdvancementShape
            frame="task"
            :earned="on"
            class="size-4.5"
          />
          {{ on ? '已達成 · Earned' : '未達成 · Missing' }}
        </li>
      </ul>
      <p
        class="sr-only"
        aria-live="polite"
        data-testid="advancement-matches"
      >
        {{ found ? `符合 ${found.size} 項 · ${found.size} matches` : '' }}
      </p>
    </div>

    <div class="grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_300px]">
      <ProfileAdvancementTree
        :nodes="nodes"
        :icon-base="tree.iconBase"
        :earned="earned"
        :selected-id="selected.id"
        :found="found"
        :zoomed-out="zoomedOut"
        :label="`${tabName(tab)} 進度樹 · tree`"
        @select="select"
      />
      <ProfileAdvancementDetail
        ref="detail"
        :node="selected"
        :icon-base="tree.iconBase"
        :earned-at="earned.get(selected.id)"
        :players="tree.players"
      />
    </div>
  </div>
</template>
