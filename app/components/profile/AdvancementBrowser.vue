<script setup lang="ts">
// The loaded advancements: tab row, toolbar, tree and detail panel. The picks live here.
import type { AdvancementFrame, SeasonTree, Unlock } from '~/types/minecraft'
import { FRAME_LABELS, iconUrl, matches, plainTitle, rootOf, tabName, tabSummaries, type AdvancementFilter, type AdvancementTab } from '~/utils/advancements'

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

const finished = (t: AdvancementTab) => t.earned === t.total

/** Finished is gold, with the amber of AdvancementShape; the selected gold tab also gets a ring */
function tabClass(t: AdvancementTab) {
  const on = t.id === tab.value.id
  if (!finished(t)) return on ? 'border-primary bg-primary/10' : 'border-transparent hover:bg-elevated'
  const gold = 'border-amber-700 bg-amber-100 text-amber-800 dark:border-amber-400 dark:bg-amber-950 dark:text-amber-300'
  return [gold, on && 'ring-2 ring-amber-700 dark:ring-amber-400']
}

const FRAMES = Object.keys(FRAME_LABELS) as AdvancementFrame[]
</script>

<template>
  <div class="@container min-w-0">
    <!-- Narrow card: two rows filled column by column. From 75rem, 8 equal columns of 144px: the longest label (Super Challenges) needs 141px, the rest is for wider text rendering.
         A 1280px window with a scrollbar has a 1201px card: keep the switch below that.
         Each button is relative, or its sr-only text escapes the scrolling row and widens the page -->
    <div
      role="group"
      aria-label="分頁 · Tabs"
      class="grid auto-cols-max grid-flow-col grid-rows-2 gap-1 overflow-x-auto border-b border-default p-2.5 @min-[75rem]:grid-flow-row @min-[75rem]:grid-cols-8 @min-[75rem]:grid-rows-none"
      data-testid="advancement-tabs"
    >
      <button
        v-for="t in tabs"
        :key="t.id"
        type="button"
        class="relative flex cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg border-2 px-1 py-1.5 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary"
        :class="tabClass(t)"
        :aria-pressed="t.id === tab.id"
        @click="pickedTab = t.id"
      >
        <ProfileAdvancementIcon
          :src="iconUrl(tree.iconBase, t.icon)"
          :earned="true"
          class="size-7"
        />
        <span>
          <span
            v-for="(name, i) in [t.title_zh, t.title_en].map(plainTitle).filter(Boolean)"
            :key="i"
            class="block"
            :class="i ? ['text-xs', !finished(t) && 'text-toned'] : 'text-sm font-bold'"
          >{{ name }}</span>
          <span
            class="flex items-center gap-1 font-mono text-xs"
            :class="!finished(t) && 'text-toned'"
          >
            {{ t.earned }} / {{ t.total }}
            <template v-if="finished(t)">
              <UIcon
                name="i-lucide-check"
                class="size-3.5"
                data-testid="advancement-tab-done"
              />
              <span class="sr-only">已完成 · Completed</span>
            </template>
          </span>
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
