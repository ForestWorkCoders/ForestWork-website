<script setup lang="ts">
// Rank and team (the player in a solo round) for one round.
import type { UhcTeam } from '~/types/uhc'

const props = defineProps<{
  teams: UhcTeam[]
  /** No team of the whole tournament has a placement */
  noWinner: boolean
}>()

const solo = computed(() => uhcIsSolo(props.teams))

const MEDAL: Record<number, string> = {
  1: 'text-yellow-700 dark:text-yellow-400 bg-yellow-400/10',
  2: 'text-slate-600 dark:text-slate-300 bg-slate-300/10',
  3: 'text-amber-800 dark:text-amber-500 bg-amber-600/10'
}
const TH = 'text-sm px-3 sm:px-4 py-3.5 font-bold tracking-wider text-muted bg-elevated border-b border-default'
</script>

<template>
  <div>
    <p
      v-if="noWinner"
      class="mb-6 text-center font-bold text-toned"
    >
      本屆沒有勝者紀錄 · No winner recorded
    </p>
    <div class="overflow-x-auto">
      <table class="w-full border-separate border-spacing-0">
        <thead>
          <tr>
            <th :class="[TH, 'text-center w-20']">
              RANK
            </th>
            <th :class="[TH, 'text-left']">
              {{ solo ? 'PLAYER' : 'TEAM' }}
            </th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="team in teams"
            :key="team.id"
          >
            <td class="px-3 sm:px-4 py-3 text-center border-b border-default">
              <span
                v-if="team.disqualified"
                class="text-xs font-bold text-red-700 dark:text-red-400"
              >取消資格 · DQ</span>
              <span
                v-else-if="team.placement === null"
                class="inline-block text-xs font-bold font-mono px-2 py-0.5 rounded text-toned bg-gray-100 dark:bg-elevated"
              >-</span>
              <span
                v-else
                class="inline-block font-extrabold text-base sm:text-lg italic px-2 py-0.5 rounded"
                :class="MEDAL[team.placement] ?? 'text-muted'"
              >#{{ team.placement }}</span>
            </td>
            <td class="px-3 sm:px-4 py-3 border-b border-default font-bold text-sm break-all">
              <span
                v-if="!solo"
                class="inline-block size-3 rounded-full mr-2"
                :style="{ backgroundColor: uhcTeamColour(team) }"
                aria-hidden="true"
              />{{ uhcResultLabel(team, solo) }}
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>
