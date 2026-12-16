<script setup lang="ts">
import { ref, computed, watch } from 'vue'

interface PlayerItem {
    id: number
    label: string
}

interface MahjongMeResponse {
    loggedIn: boolean
    linked: boolean
    discordUser?: any
    player?: {
        accountId: number
        nickname: string
    } | null
}

const { data: myMahjongStatus } = await useFetch<MahjongMeResponse>('/api/mahjong/me')

// 2. 選手列表載入
const { data: playerItemsData } = await useFetch<PlayerItem[]>('/api/mahjong/players')
const playerItems = computed(() => playerItemsData.value || [])

const route = useRoute()
// ?player=<account_id> wins over the signed-in member and the first player, when it names a known player
const queryPlayerId = computed(() => {
    const id = Number.parseInt(String(route.query.player ?? ''), 10)
    return playerItems.value.some(p => p.id === id) ? id : null
})

const initialPlayerId = computed(() => {
    if (queryPlayerId.value) return queryPlayerId.value
    if (myMahjongStatus.value?.linked && myMahjongStatus.value.player) {
        return myMahjongStatus.value.player.accountId
    }
    return playerItems.value[0]?.id || 9577962
})

const selectedPlayerId = ref<number>(initialPlayerId.value)

watch(myMahjongStatus, (status) => {
    if (!queryPlayerId.value && status?.linked && status.player) {
        selectedPlayerId.value = status.player.accountId
    }
}, { immediate: true })

const isViewingSelf = computed(() => {
    return Boolean(
        myMahjongStatus.value?.linked &&
        myMahjongStatus.value?.player?.accountId === selectedPlayerId.value
    )
})

const switchToMyself = () => {
    if (myMahjongStatus.value?.player?.accountId) {
        selectedPlayerId.value = myMahjongStatus.value.player.accountId
    }
}

const currentPlayer = computed(() => playerItems.value.find(p => p.id === selectedPlayerId.value))

const pageTitle = computed(() => currentPlayer.value?.label
  ? `${currentPlayer.value.label} · 三麻選手數據 · ForestWork`
  : '三麻選手數據 · Sanma Player Stats · ForestWork')
useSeoMeta({ title: pageTitle, ogTitle: pageTitle })
// Fixed title: the server renders an arbitrary default player and the page has no ?player= link, so a name would mislead.
useDiscordPageEmbed({
  title: '三麻選手數據 · Sanma Player Stats · ForestWork',
  description: '查看雀魂三麻選手的生涯戰績與對局數據。',
  label: '選手數據',
  emoji: '📊'
})

// 好品味互動：點擊對手卡片瞬間切換主視角，全頁自動重算該對手數據
const inspectOpponent = (oppAccountId: number) => {
    if (!oppAccountId) return
    selectedPlayerId.value = oppAccountId
}
</script>

<template>
    <div class="max-w-6xl w-full mx-auto px-4 py-8 space-y-8">
        <MahjongSanmaStats :account-id="selectedPlayerId" @inspect="inspectOpponent">
            <template #header>
            <div class="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                    <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
                        <h1 class="min-w-0 break-words text-2xl font-bold text-gray-900 dark:text-white">{{ currentPlayer?.label ?? '三麻選手數據' }}</h1>
                        <UBadge v-if="isViewingSelf" color="primary" variant="solid" size="md">
                            我的主頁 · You
                        </UBadge>
                    </div>
                    <p class="text-sm text-muted mt-2">三麻選手數據 · Sanma Player Stats</p>
                </div>

                <div class="flex items-center gap-2 w-full md:w-auto">
                    <UButton v-if="myMahjongStatus?.linked && !isViewingSelf" size="xs" color="neutral" variant="soft"
                        icon="i-lucide-user" class="font-mono" @click="switchToMyself">
                        回我的主頁
                    </UButton>

                    <div class="w-full md:w-auto flex flex-col md:flex-row md:items-center gap-1 md:gap-2">
                        <label for="sanma-player-picker" class="text-xs font-bold text-toned whitespace-nowrap">選手 · Player</label>
                        <USelectMenu id="sanma-player-picker" v-model="selectedPlayerId" :items="playerItems"
                            value-key="id" placeholder="選擇選手..."
                            class="w-full md:w-64" />
                    </div>
                </div>
            </div>
            </template>

            <!-- 8. 榮譽與成就 (WL5：mahjong.achievements，主辦手動維護) -->
            <template #after="{ achievements }">
        <div v-if="achievements.length > 0"
            class="bg-white dark:bg-elevated border border-gray-200 dark:border-default rounded-xl p-6 shadow-sm">
            <div class="flex flex-wrap items-center justify-between gap-2 mb-4 border-b border-gray-100 dark:border-default pb-3">
                <div class="flex flex-wrap items-center gap-x-3 gap-y-4.5">
                    <h2 class="text-lg font-bold text-gray-900 dark:text-white">榮譽與成就 · Achievements</h2>
                    <UBadge color="primary" variant="outline" size="md">{{ achievements.length }} 項榮譽</UBadge>
                </div>
                <div class="text-xs text-muted font-mono">賽事主辦手動維護</div>
            </div>

            <div class="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                <MahjongAchievementCard v-for="ach in achievements" :key="`${ach.tournamentId}|${ach.title}|${ach.date}`" :achievement="ach" />
            </div>
        </div>
            </template>
        </MahjongSanmaStats>
    </div>
</template>
