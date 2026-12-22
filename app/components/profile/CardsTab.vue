<script setup lang="ts">
// The Cards tab: the member's cards in two sections, and the overlay. Mounted by the profile page on first open.
import { cardsInDisplayOrder, type OwnedCard } from '~/utils/cards'

const props = defineProps<{ memberId: string }>()

const { data, status, error, refresh } = useFetch<OwnedCard[]>(
  () => `/api/members/${encodeURIComponent(props.memberId)}/cards`,
  { lazy: true }
)

const ordered = computed(() => (error.value ? [] : cardsInDisplayOrder(data.value ?? [])))
const sections = computed(() => [
  { kind: 'souvenir', title: '紀念卡 · Souvenir', cards: ordered.value.filter(c => c.kind === 'souvenir') },
  { kind: 'upgradable', title: '升級卡 · Upgradable', cards: ordered.value.filter(c => c.kind !== 'souvenir') }
].filter(s => s.cards.length))

const openIndex = ref<number | null>(null)
watch(() => props.memberId, () => {
  openIndex.value = null
  data.value = undefined // the previous member's cards must not show while the new ones load
})

const cardUi = { root: 'rounded-xl shadow-sm' }
const gridClass = 'grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6'
</script>

<template>
  <div
    class="space-y-6"
    data-testid="cards-tab"
  >
    <div
      v-if="error"
      class="flex flex-wrap items-center gap-3 text-sm"
      role="alert"
      data-testid="cards-error"
    >
      <UIcon
        name="i-lucide-triangle-alert"
        class="size-4 text-error"
      />
      <span>無法載入卡片 · Could not load the cards</span>
      <UButton
        size="xs"
        color="neutral"
        variant="soft"
        label="重試 · Retry"
        data-testid="cards-retry"
        @click="() => refresh()"
      />
    </div>

    <UCard
      v-else-if="status === 'pending' && !data"
      :ui="cardUi"
    >
      <div
        :class="gridClass"
        aria-busy="true"
        data-testid="cards-skeleton"
      >
        <USkeleton
          v-for="n in 6"
          :key="n"
          class="aspect-[4/7] w-full rounded-lg"
        />
      </div>
    </UCard>

    <UCard
      v-for="s in sections"
      :key="s.kind"
      :ui="cardUi"
      :data-testid="`cards-section-${s.kind}`"
    >
      <template #header>
        <div class="flex items-center gap-3">
          <h2 class="text-lg font-bold">
            {{ s.title }}
          </h2>
          <UBadge
            color="primary"
            variant="subtle"
            class="font-mono"
            :label="String(s.cards.length)"
          />
        </div>
      </template>
      <div :class="gridClass">
        <ProfileCardTile
          v-for="c in s.cards"
          :key="c.id"
          :card="c"
          @open="openIndex = ordered.indexOf(c)"
        />
      </div>
    </UCard>

    <ProfileCardOverlay
      v-model:index="openIndex"
      :cards="ordered"
    />
  </div>
</template>
