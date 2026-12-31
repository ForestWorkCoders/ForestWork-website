<script setup lang="ts">
// Banner, title, map seed, special rules, mode poll and the story, each shown when the tournament has it.
import type { UhcTournament } from '~/types/uhc'

const props = defineProps<{ tournament: UhcTournament }>()

const md = useMarkdown()
const subtitle = computed(() => {
  const t = props.tournament
  return [t.mc_version, t.terrain, t.map_size, t.team_format].filter(Boolean).join(' · ')
})

// The copied seed, not a flag: another tournament's seed never reads as copied
const copiedSeed = ref<string | null>(null)
let copyTimer: ReturnType<typeof setTimeout> | undefined
const copied = computed(() => !!copiedSeed.value && copiedSeed.value === props.tournament.map_seed)

async function copySeed(seed: string) {
  try {
    await navigator.clipboard.writeText(seed)
  } catch (err) {
    // shortcut: no fallback without the clipboard API, the seed can still be selected; add one if visitors need it
    console.error('複製地圖種子失敗:', err)
    return
  }
  copiedSeed.value = seed
  clearTimeout(copyTimer)
  copyTimer = setTimeout(() => (copiedSeed.value = null), 2000)
}

onBeforeUnmount(() => clearTimeout(copyTimer))

const CELL = 'px-3 sm:px-4 py-3 border-b border-default align-top break-words'
</script>

<template>
  <div class="px-4 sm:px-6 py-4 space-y-8 text-gray-900 dark:text-gray-100">
    <TournamentPanorama
      v-if="tournament.banner && tournament.banner_360"
      :key="tournament.banner"
      :src="tournament.banner"
      :label="`${tournament.theme || tournament.title} · 360° 全景 panorama`"
    />
    <TournamentPicture
      v-else-if="tournament.banner"
      :src="tournament.banner"
      alt=""
      class="w-full aspect-[1400/520] object-cover object-center rounded-xl"
    />

    <div class="text-center">
      <h2 class="text-2xl sm:text-3xl font-bold wrap-anywhere">
        {{ tournament.theme || tournament.title }}
      </h2>
      <p
        v-if="subtitle"
        class="mt-1 font-semibold text-toned"
      >
        {{ subtitle }}
      </p>
      <div
        v-if="tournament.map_seed"
        class="mt-2 text-sm"
      >
        <p class="flex flex-wrap items-center justify-center gap-x-2">
          <span class="text-toned">地圖種子 · Map Seed</span>
          <span class="font-mono break-all">{{ tournament.map_seed }}</span>
          <UButton
            color="neutral"
            variant="ghost"
            class="justify-center pointer-coarse:min-h-11 pointer-coarse:min-w-11"
            :icon="copied ? 'i-lucide-check' : 'i-lucide-copy'"
            aria-label="複製地圖種子 · Copy map seed"
            @click="copySeed(tournament.map_seed)"
          />
        </p>
        <!-- Always there, so screen readers hear the change and nothing below moves -->
        <p
          class="h-4 text-xs text-toned"
          aria-live="polite"
        >
          {{ copied ? '已複製 · Copied' : '' }}
        </p>
      </div>
    </div>

    <section v-if="tournament.rules.length">
      <TournamentSectionTitle>特殊規則 · Special Rules</TournamentSectionTitle>
      <div class="overflow-x-auto">
        <table class="w-full text-sm text-left border-separate border-spacing-0">
          <thead class="bg-elevated dark:bg-accented">
            <tr>
              <th :class="CELL">
                特殊規則
              </th>
              <th :class="CELL">
                註解
              </th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="rule in tournament.rules"
              :key="rule.name"
            >
              <td :class="[CELL, 'font-bold']">
                {{ rule.name }}
              </td>
              <!-- useMarkdown sanitises -->
              <td
                :class="[CELL, '[&_a]:text-primary [&_a]:underline [&_p+p]:mt-2']"
                v-html="md.render(rule.note)"
              />
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <UhcPoll
      v-if="tournament.poll"
      :poll="tournament.poll"
    />

    <section v-if="tournament.content_md">
      <TournamentSectionTitle>故事 · Story</TournamentSectionTitle>
      <TournamentInfo
        :markdown="tournament.content_md"
        :headings-under="2"
      />
    </section>
  </div>
</template>
