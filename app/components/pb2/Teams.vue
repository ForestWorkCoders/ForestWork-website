<script setup>
import { ref } from 'vue'

const props = defineProps({
  tournamentId: {
    type: [String, Number],
    required: true
  }
})

const { data: teams, pending } = await useFetch(`/api/plazmaburst/tournaments/${props.tournamentId}/teams`)

// 1. 狀態管理：記錄哪些隊伍被展開 (儲存 team.id)
const expandedTeams = ref(new Set())

const toggleTeam = (teamId) => {
  if (expandedTeams.value.has(teamId)) {
    expandedTeams.value.delete(teamId)
  } else {
    expandedTeams.value.add(teamId)
  }
}

// 2. 狀態管理：記錄每支隊伍當前的 Tab 狀態 (儲存 teamId -> 'main' | 'sub' | 'history')
const teamTabs = ref({})

const getActiveTab = teamId => teamTabs.value[teamId] || 'main'
const setActiveTab = (teamId, tab) => {
  teamTabs.value[teamId] = tab
}

// 3. 核心過濾邏輯：Dumb UI 的大腦
const getFilteredPlayers = (team) => {
  const tab = getActiveTab(team.id)
  if (!team.players) return []

  if (tab === 'main') {
    return team.players.filter(p => p.status === 'active' && ['manager', 'player'].includes(p.role))
  }
  if (tab === 'sub') {
    return team.players.filter(p => p.status === 'active' && p.role === 'substitute')
  }
  if (tab === 'history') {
    return team.players.filter(p => p.status !== 'active')
  }
  return []
}

// 職位顏色 (保持不變)
const roleDisplay = { manager: 'manager', player: 'player', substitute: 'substitute' }
const roleTone = { manager: 'amber', player: 'blue', substitute: 'slate' }
</script>

<template>
  <section class="animate-fade-in">
    <div
      v-if="pending"
      class="flex justify-center py-12"
    >
      <UIcon
        name="i-lucide-loader-2"
        class="w-8 h-8 animate-spin text-blue-500"
      />
    </div>

    <div
      v-else-if="!teams || teams.length === 0"
      class="text-center py-16 bg-white dark:bg-elevated rounded-xl border border-dashed border-gray-300 dark:border-default"
    >
      <p class="text-muted text-sm mt-1">
        Teams are yet to be announced.
      </p>
    </div>

    <div
      v-else
      class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 items-start"
    >
      <TournamentTeamCard
        v-for="team in teams"
        :key="team.id"
        :name="team.name"
        :short-sign="team.short_sign"
        :colour="team.colour"
        :logo="team.logo || '/default-team-logo.png'"
        :open="expandedTeams.has(team.id)"
        @toggle="toggleTeam(team.id)"
      >
        <div class="p-4 border-b border-gray-100 dark:border-default flex justify-center">
          <div class="inline-flex bg-gray-200/50 dark:bg-accented p-1 rounded-lg border border-gray-200 dark:border-default text-xs font-bold">
            <button
              :class="['px-4 py-1.5 rounded-md transition-all', getActiveTab(team.id) === 'main' ? 'bg-white dark:bg-accented text-blue-700 dark:text-blue-400 shadow-sm' : 'text-muted hover:text-gray-900 dark:hover:text-white']"
              @click="setActiveTab(team.id, 'main')"
            >
              Main
            </button>
            <button
              :class="['px-4 py-1.5 rounded-md transition-all', getActiveTab(team.id) === 'sub' ? 'bg-white dark:bg-accented text-blue-700 dark:text-blue-400 shadow-sm' : 'text-muted hover:text-gray-900 dark:hover:text-white']"
              @click="setActiveTab(team.id, 'sub')"
            >
              Sub
            </button>
            <button
              :class="['px-4 py-1.5 rounded-md transition-all', getActiveTab(team.id) === 'history' ? 'bg-white dark:bg-accented text-red-700 dark:text-red-500 shadow-sm' : 'text-muted hover:text-gray-900 dark:hover:text-white']"
              @click="setActiveTab(team.id, 'history')"
            >
              History
            </button>
          </div>
        </div>

        <div class="p-6 flex flex-col gap-3">
          <TournamentPlayerRow
            v-for="player in getFilteredPlayers(team)"
            :key="player.id || player.name"
            :badge="player.status !== 'active' ? player.status : roleDisplay[player.role] || player.role"
            :tone="player.status !== 'active' ? 'red' : roleTone[player.role] || 'slate'"
            :avatar="discordAvatarSized(player.avatar || '/images/404/default-avatar.webp')"
            :name="player.name"
            :inactive="player.status !== 'active'"
          />

          <div
            v-if="getFilteredPlayers(team).length === 0"
            class="text-sm text-center text-muted py-6 italic"
          >
            無符合條件的選手 (No players found)
          </div>
        </div>
      </TournamentTeamCard>
    </div>
  </section>
</template>
