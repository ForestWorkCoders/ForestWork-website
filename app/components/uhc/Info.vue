<script setup lang="ts">
// Special rules, map, mode poll and the story, each shown when the tournament has it.
import type { UhcTournament } from '~/types/uhc'

const props = defineProps<{ tournament: UhcTournament }>()

const md = useMarkdown()
const map = computed(() => [
  { label: '地形', value: props.tournament.terrain },
  { label: '地圖大小', value: props.tournament.map_size }
].filter(f => f.value))

const HEADING = 'text-xl font-bold mb-4'
const CELL = 'px-3 sm:px-4 py-3 border-b border-default align-top break-words'
</script>

<template>
  <div class="px-4 sm:px-6 py-4 space-y-8 text-gray-900 dark:text-gray-100">
    <section v-if="tournament.rules.length">
      <h2 :class="HEADING">
        特殊規則 · Special Rules
      </h2>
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

    <section v-if="map.length">
      <h2 :class="HEADING">
        地圖 · Map
      </h2>
      <ul class="list-disc pl-6 text-sm space-y-1">
        <li
          v-for="f in map"
          :key="f.label"
        >
          {{ f.label }}：{{ f.value }}
        </li>
      </ul>
    </section>

    <UhcPoll
      v-if="tournament.poll"
      :poll="tournament.poll"
    />

    <TournamentInfo
      v-if="tournament.content_md"
      :markdown="tournament.content_md"
    />
  </div>
</template>
