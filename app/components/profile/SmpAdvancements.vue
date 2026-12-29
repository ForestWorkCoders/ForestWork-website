<script setup lang="ts">
// The advancement card under the SMP figures. Nothing is fetched until it is on screen.
// One instance per account and season (the parents key it), so its data is never another one's.
import type { SeasonTree, Unlock } from '~/types/minecraft'

const props = defineProps<{ memberId: string, uuid: string, season: number }>()

const options = { lazy: true, server: false, immediate: false } as const
const tree = useFetch<SeasonTree>(() => `/api/smp/${props.season}/advancements`, options)
const mine = useFetch<{ unlocks: Unlock[] }>(() => `/api/members/${encodeURIComponent(props.memberId)}/minecraft/unlocks`, {
  ...options,
  query: { uuid: props.uuid, season: props.season }
})

const load = () => Promise.all([tree.refresh(), mine.refresh()])
// The tree route answers 404 for a season without advancements: nothing to retry
const empty = computed(() => tree.error.value?.statusCode === 404)
const failed = computed(() => !!(tree.error.value || mine.error.value))
const loaded = computed(() => (tree.data.value && mine.data.value ? { tree: tree.data.value, unlocks: mine.data.value.unlocks } : null))

const total = computed(() => {
  if (!loaded.value) return null
  const ids = new Set(loaded.value.tree.nodes.map(n => n.id))
  return `${loaded.value.unlocks.filter(([id]) => ids.has(id)).length} / ${ids.size}`
})

const root = useTemplateRef('root')
onMounted(() => {
  const observer = new IntersectionObserver((entries) => {
    if (!entries.some(e => e.isIntersecting)) return
    observer.disconnect()
    load()
  })
  observer.observe(root.value!)
  onBeforeUnmount(() => observer.disconnect())
})
</script>

<template>
  <div
    ref="root"
    data-testid="advancements"
  >
    <UCard :ui="{ root: 'rounded-xl shadow-sm', body: 'p-0 sm:p-0' }">
      <template #header>
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h2 class="text-lg font-bold">
            進度樹 · Advancements
          </h2>
          <span
            v-if="total"
            class="font-mono text-sm text-toned"
            data-testid="advancements-total"
          >{{ total }}</span>
        </div>
      </template>

      <p
        v-if="empty"
        class="p-4 text-center text-sm text-muted"
        data-testid="advancements-empty"
      >
        本季尚無進度資料 · No advancement data for this season
      </p>

      <div
        v-else-if="failed"
        class="flex flex-wrap items-center gap-3 p-4 text-sm"
        role="alert"
        data-testid="advancements-error"
      >
        <UIcon
          name="i-lucide-triangle-alert"
          class="size-4 text-error"
        />
        <span>無法載入進度 · Could not load the advancements</span>
        <UButton
          size="xs"
          color="neutral"
          variant="soft"
          label="重試 · Retry"
          class="pointer-coarse:min-h-11"
          data-testid="advancements-retry"
          @click="load"
        />
      </div>

      <LazyProfileAdvancementBrowser
        v-else-if="loaded"
        :tree="loaded.tree"
        :unlocks="loaded.unlocks"
      />

      <div
        v-else
        class="p-3"
        aria-busy="true"
        data-testid="advancements-skeleton"
      >
        <!-- Not USkeleton: its role="alert" would stay announced until the card is scrolled to -->
        <div class="h-[68rem] motion-safe:animate-pulse rounded-lg bg-elevated md:h-[49rem]" />
      </div>
    </UCard>
  </div>
</template>
