<script setup lang="ts">
// SMP section of the Minecraft tab: one season's figures. Keyed by account in the parent, so the pick resets with it.
import type { MinecraftSeason } from '~/types/minecraft'

/** Played seasons only, ascending */
const props = defineProps<{ memberId: string, uuid: string, seasons: MinecraftSeason[] }>()

const picked = ref<number | null>(null)
const current = computed(() => props.seasons.find(s => s.season === picked.value) ?? props.seasons.at(-1)!)

const num = (n: number) => n.toLocaleString('en-US')
const km = (n: number) => `${num(n)} km`

const meta = computed(() => {
  const s = current.value
  const dates = [s.started_on, s.ended_on].filter(Boolean).join(' ~ ')
  return [s.mc_version && `Minecraft ${s.mc_version}`, dates].filter(Boolean).join(' · ')
})

const tileGroups = computed(() => {
  const s = current.value
  return [
    {
      label: '綜合 · Overall', cols: 'sm:grid-cols-4',
      tiles: [
        { label: '遊玩時間 · Play time', value: `${num(s.play_time_hours)} h` },
        { label: '擊殺生物 · Mobs killed', value: num(s.mob_kills) },
        { label: '擊殺玩家 · Players killed', value: num(s.player_kills) },
        { label: '死亡次數 · Deaths', value: num(s.deaths) }
      ]
    },
    {
      label: '移動距離 · Distance', cols: 'sm:grid-cols-3',
      tiles: [
        { label: '奔跑 · Run', value: km(s.sprint_km) },
        { label: '步行 · Walked', value: km(s.walk_km) },
        { label: '鞘翅 · Elytra', value: km(s.elytra_km) }
      ]
    },
    {
      label: '挖掘礦物 · Ores mined', cols: 'sm:grid-cols-5',
      tiles: [
        { label: '鑽石 · Diamond', value: num(s.mined_diamond) },
        { label: '鐵 · Iron', value: num(s.mined_iron) },
        { label: '金 · Gold', value: num(s.mined_gold) },
        { label: '煤 · Coal', value: num(s.mined_coal) },
        { label: '遠古遺骸 · Ancient debris', value: num(s.mined_ancient_debris) }
      ]
    },
    {
      label: '進度 · Advancements', cols: 'sm:grid-cols-3',
      tiles: [{ label: '已完成 / 總數 · Earned / total', value: `${num(s.advancements_earned)} / ${num(s.advancements_total)}` }]
    }
  ]
})
</script>

<template>
  <UCard :ui="{ root: 'rounded-xl shadow-sm' }">
    <template #header>
      <div class="flex flex-wrap items-center justify-between gap-3">
        <h2 class="text-lg font-bold">
          多人生存 · SMP
        </h2>
        <div
          role="group"
          aria-label="賽季 · Season"
          class="flex flex-wrap gap-1"
          data-testid="minecraft-season-switch"
        >
          <UButton
            v-for="s in seasons"
            :key="s.season"
            size="sm"
            :color="s.season === current.season ? 'primary' : 'neutral'"
            :variant="s.season === current.season ? 'solid' : 'soft'"
            :label="`第 ${s.season} 季 · S${s.season}`"
            class="max-sm:min-h-11"
            :aria-pressed="s.season === current.season"
            @click="picked = s.season"
          />
        </div>
      </div>
    </template>

    <div
      class="space-y-5"
      data-testid="minecraft-stats"
    >
      <p
        v-if="meta"
        class="font-mono text-xs text-muted"
      >
        {{ meta }}
      </p>
      <section
        v-for="group in tileGroups"
        :key="group.label"
      >
        <h3 class="mb-2 text-xs font-bold tracking-wider text-toned">
          {{ group.label }}
        </h3>
        <dl
          class="grid grid-cols-2 gap-3 font-mono"
          :class="group.cols"
        >
          <div
            v-for="tile in group.tiles"
            :key="tile.label"
            class="rounded-lg border border-default bg-elevated p-3"
          >
            <dt class="text-xs text-toned">
              {{ tile.label }}
            </dt>
            <dd class="mt-1 text-lg font-bold">
              {{ tile.value }}
            </dd>
          </div>
        </dl>
      </section>
    </div>
  </UCard>

  <!-- A new season (and, through the parent's key, a new account) is a new instance: nothing stale can show -->
  <LazyProfileSmpAdvancements
    :key="current.season"
    :member-id="memberId"
    :uuid="uuid"
    :season="current.season"
  />
</template>
