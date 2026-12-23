<script setup>
import { ref, computed } from 'vue'

const route = useRoute()
const tournamentId = route.params.id
const matchId = route.params.matchId

// 調用我們剛剛寫好的極致 API
const { data: match, pending, error } = await useFetch(`/api/plazmaburst/tournaments/${tournamentId}/matches/${matchId}`)
// Unknown match: keep the in-page message below, but answer 404 so crawlers don't index it as a soft 404.
if (error.value?.statusCode === 404 && import.meta.server) setResponseStatus(useRequestEvent(), 404)

// 狀態管理：目前選中的 Tab ('all' 或具體的 gameNumber)
// 預設為第一局 (gameNumber: 1)，如果沒有則回退到 'all'
const activeTab = ref('all')

const displayData = computed(() => {
  if (!match.value) return null

  // 模式 A：總覽模式 (All Maps) - 啟動記憶體聚合引擎
  if (activeTab.value === 'all') {
    // 內部輔助函數：將所有地圖的數據揉合在一起
    const aggregateTeamStats = (teamStatsKey) => {
      const totals = {}

      // 遍歷所有單局遊戲
      match.value.games.forEach((game) => {
        const stats = game[teamStatsKey] || []
        stats.forEach((s) => {
          if (!totals[s.id]) {
            // 如果是第一次遇到這個選手，建立一個乾淨的拷貝，並把數值歸零
            totals[s.id] = { ...s, kills: 0, deaths: 0, clutches: 0, aces: 0 }
          }
          // 累加所有地圖的數據 (防禦性編程：轉為 Number 確保不會變成字串拼接)
          totals[s.id].kills += Number(s.kills || 0)
          totals[s.id].deaths += Number(s.deaths || 0)
          totals[s.id].clutches += Number(s.clutches || 0)
          totals[s.id].aces += Number(s.aces || 0)
        })
      })

      // 將字典轉回陣列，重新計算系列賽總 KDR，並按「總擊殺數」降序排列
      return Object.values(totals).map((p) => {
        const k = p.kills
        const d = p.deaths
        p.kdr = d === 0 ? (k === 0 ? '0.00' : k.toFixed(2)) : (k / d).toFixed(2)
        return p
      }).sort((a, b) => b.kills - a.kills)
    }

    return {
      scoreRed: match.value.score.red,
      scoreBlue: match.value.score.blue,
      isOverview: true,
      roundHistory: [], // 總覽不顯示時間軸
      redTeamStats: aggregateTeamStats('redTeamStats'), // 注入聚合後的紅隊總數據
      blueTeamStats: aggregateTeamStats('blueTeamStats') // 注入聚合後的藍隊總數據
    }
  }

  // 單局模式：找到對應的 game
  const game = match.value.games.find(g => g.gameNumber === activeTab.value)
  return {
    scoreRed: game?.score.red,
    scoreBlue: game?.score.blue,
    roundHistory: game?.roundHistory || [],
    redTeamStats: game?.redTeamStats || [], // <--- 新增這行
    blueTeamStats: game?.blueTeamStats || [], // <--- 新增這行
    isOverview: false
  }
})

// 2. 动态注入 Head 和 Open Graph 标签
if (match.value) {
  // 消除边界情况：确保即便某些字段为空，也能优雅降级
  const title = `${match.value.redTeam.name || 'Unknown'} vs ${match.value.blueTeam.name || 'Unknown'} · ${match.value.phase || '?'} · ForestWork`
  const description = `Status: ${match.value.status || 'TBA'} | ${match.value.tournamentTitle}`

  useSeoMeta({
    title: title,
    ogTitle: title,
    description: description,
    ogDescription: description,
    twitterCard: 'summary_large_image'
    // ogImage: 'https://your-domain.com/default-match-banner.jpg' // 如果你有动态生成的封面图，放这里
  })

  // The card adds the score line to the same title and description.
  const { red, blue } = match.value.score ?? {}
  const scoreLine = typeof red === 'number' && typeof blue === 'number'
    ? `\n${match.value.redTeam.name || 'Unknown'} **${red} : ${blue}** ${match.value.blueTeam.name || 'Unknown'}`
    : ''
  useDiscordPageEmbed({ title, description: description + scoreLine, label: '查看對戰', emoji: '⚔️' })
} else {
  // 找不到比赛时的后备方案，Never break userspace
  useSeoMeta({
    title: '找不到對戰 · Match Not Found · ForestWork'
  })
}

// 生成回合數陣列 (確保格子數量至少能塞滿歷史紀錄，或者固定最少 15 格)
const totalRounds = computed(() => {
  if (!displayData.value || displayData.value.isOverview) return 0
  const historyLen = displayData.value.roundHistory.length
  return Math.max(historyLen, 15) // 即使沒打滿也預留 15 格的空間，比較好看
})

// 動態麵包屑導航
const breadcrumbLinks = computed(() => {
  return [
    {
      label: '首頁 · Home',
      icon: 'i-lucide-home',
      to: '/'
    },
    {
      label: 'Plazma Burst 2',
      icon: 'i-lucide-gamepad-2',
      to: '/games/plazmaburst'
    },
    {
      // 直接读取后端喂过来的赛事标题。使用可选链 (?.) 和回退操作符 (||) 防止白屏崩溃
      label: match.value?.tournamentTitle || '賽事主頁 · Tournament',
      icon: 'i-lucide-trophy',
      to: `/games/plazmaburst/tournaments/${tournamentId}?tab=result`
    },
    {
      // 動態顯示當前對戰的兩支隊伍
      label: match.value ? `${match.value.redTeam.short_sign} vs ${match.value.blueTeam.short_sign}` : '載入中...',
      icon: 'i-lucide-swords'
    }
  ]
})

const getContrastClass = (hexColor) => {
  // 如果沒有顏色，預設返回白色文字
  if (!hexColor) return 'text-white'

  // 移除 # 號
  const hex = hexColor.replace('#', '')

  // 將 3 碼或 6 碼的 hex 轉換為 RGB
  const r = parseInt(hex.length === 3 ? hex.slice(0, 1).repeat(2) : hex.slice(0, 2), 16)
  const g = parseInt(hex.length === 3 ? hex.slice(1, 2).repeat(2) : hex.slice(2, 4), 16)
  const b = parseInt(hex.length === 3 ? hex.slice(2, 3).repeat(2) : hex.slice(4, 6), 16)

  // 計算 YIQ 亮度 (數值範圍 0-255)
  // 人眼對綠色最敏感 (58.7%)，紅色次之 (29.9%)，藍色最不敏感 (11.4%)
  const yiq = ((r * 299) + (g * 587) + (b * 114)) / 1000

  // 亮度閾值設為 128。大於 128 為亮色背景（用深色字），小於 128 為暗色背景（用淺色字）
  return yiq >= 128 ? 'text-gray-900 drop-shadow-none' : 'text-white drop-shadow-md'
}

// Team colours come from the database (e.g. #FFFFFF). Where one is under 3:1 against the card
// (white in light mode, #161B22 in dark), its score/dot gets a thin edge in that mode only.
const luminance = (hex) => {
  const h = hex.replace('#', '')
  const full = h.length === 3 ? [...h].map(c => c + c).join('') : h
  const [r, g, b] = [0, 2, 4].map((i) => {
    const v = parseInt(full.slice(i, i + 2), 16) / 255
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const contrast = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}
const teamEdge = (hex) => {
  if (!/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(hex || '')) return ''
  return [
    contrast(hex, '#FFFFFF') < 3 && 'team-edge-light',
    contrast(hex, '#161B22') < 3 && 'team-edge-dark'
  ].filter(Boolean).join(' ')
}

const isAbnormalMatch = computed(() => {
  return ['Walkover_Blue', 'Walkover_Red', 'Cancelled'].includes(match.value?.status)
})

const abnormalMatchMessage = computed(() => {
  switch (match.value?.status) {
    case 'Walkover_Blue':
      return `${match.value.redTeam.name} abstain the match, therefore ${match.value.blueTeam.name} wins by Walkover.`
    case 'Walkover_Red':
      return `${match.value.blueTeam.name} abstain the match, therefore ${match.value.redTeam.name} wins by Walkover.`
    case 'Cancelled':
      return 'The Match is Cancelled as both team are unable to compete.'
    default:
      return ''
  }
})
</script>

<template>
  <div
    v-if="pending"
    class="min-h-screen flex items-center justify-center"
  >
    <UIcon
      name="i-lucide-loader-2"
      class="w-10 h-10 animate-spin text-blue-500"
    />
  </div>
  <div
    v-else-if="error"
    class="min-h-screen flex items-center justify-center text-red-700 dark:text-red-500 font-bold"
  >
    加載失敗：{{ error.message }}
  </div>

  <div
    v-else-if="match"
    class="w-full max-w-6xl mx-auto p-4 md:p-8 space-y-6 animate-fade-in"
  >
    <!-- w-full: in the layout's flex column, mx-auto stops the stretch, so without it the page sizes to its widest content -->
    <div class="mb-8 px-2 animate-fade-in">
      <UBreadcrumb
        :items="breadcrumbLinks"
        separator="i-lucide-chevron-right"
        :ui="{
          wrapper: 'flex flex-wrap items-center gap-1.5',
          li: 'flex items-center gap-1.5',
          base: 'text-xs md:text-sm font-bold tracking-wide transition-colors',
          active: 'text-gray-900 dark:text-white cursor-default',
          inactive: 'text-muted hover:text-blue-700 dark:text-gray-400 dark:hover:text-blue-400',
          icon: { base: 'w-4 h-4', active: 'text-blue-700 dark:text-blue-500', inactive: 'text-dimmed' },
          separator: { base: 'w-4 h-4 text-dimmed' }
        }"
      />
    </div>

    <div
      v-if="isAbnormalMatch"
      class="text-center bg-gray-50 dark:bg-elevated border border-red-900/50 p-6 md:p-8 rounded-xl shadow-sm space-y-10"
    >
      <UIcon
        name="i-lucide-shield-alert"
        class="w-16 h-16 text-red-500 mb-4 mx-auto opacity-80"
      />
      <h2 class="text-2xl font-bold dark:text-white mb-2 uppercase tracking-wider">
        Match Terminated
      </h2>
      <p class="text-lg text-gray-300 font-semibold">
        {{ abnormalMatchMessage }}
      </p>
    </div>

    <template v-else>
      <!-- 1. 地圖切換 Tabs (Wireframe 頂部) -->
      <!-- One row that scrolls sideways on phones, instead of wrapping into a pile or running off the screen -->
      <div class="flex gap-2 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <button
          class="shrink-0 whitespace-nowrap px-4 md:px-6 py-3 font-bold text-sm transition-colors border border-gray-200 dark:border-default"
          :class="activeTab === 'all' ? 'bg-primary text-inverted border-primary' : 'bg-white text-gray-600 hover:bg-gray-50 dark:bg-elevated dark:text-gray-400 dark:hover:bg-accented'"
          @click="activeTab = 'all'"
        >
          All Maps
        </button>
        <button
          v-for="game in match.games"
          :key="game.id"
          class="shrink-0 whitespace-nowrap px-4 md:px-6 py-3 font-bold text-sm transition-colors border border-gray-200 dark:border-default"
          :class="activeTab === game.gameNumber ? 'bg-primary text-inverted border-primary' : 'bg-white text-gray-600 hover:bg-gray-50 dark:bg-elevated dark:text-gray-400 dark:hover:bg-accented'"
          @click="activeTab = game.gameNumber"
        >
          Map {{ game.gameNumber }} - {{ game.map.name }}
        </button>
      </div>

      <!-- 2. 核心對戰面板區塊 -->
      <div
        class="bg-gray-50 dark:bg-elevated border border-gray-200 dark:border-default p-6 md:p-8 rounded-xl shadow-sm space-y-10"
      >
        <!-- Header: 隊伍與大比分 -->
        <div class="flex items-center justify-between">
          <!-- 紅隊 (左側) -->
          <!-- min-w-0 lets the column shrink below the name's width; long names take 2 lines on phones, 1 line + "…" from md -->
          <div class="flex items-center gap-2 md:gap-4 flex-1 min-w-0">
            <!-- 分數：動態讀取，並注入隊伍主題色 -->
            <div
              class="text-4xl md:text-5xl font-extrabold w-10 md:w-12 shrink-0 text-center"
              :class="teamEdge(match.redTeam.colour)"
              :style="{ color: match.redTeam.colour || '#ef4444' }"
            >
              {{ displayData.scoreRed ?? '-' }}
            </div>
            <UAvatar
              :src="match.redTeam.logo"
              alt=""
              size="lg"
              class="hidden md:block shrink-0 bg-white shadow-sm"
              :ui="{ rounded: 'rounded-md' }"
            />
            <div
              :title="match.redTeam.name"
              class="min-w-0 font-extrabold text-lg md:text-3xl leading-tight tracking-tight text-gray-900 dark:text-white line-clamp-2 break-words md:line-clamp-1"
            >
              {{ match.redTeam.name }}
            </div>
          </div>

          <!-- VS 標籤 -->
          <div class="shrink-0 px-2 md:px-4 text-muted font-extrabold text-sm uppercase tracking-widest">
            VS
          </div>

          <!-- 藍隊 (右側) -->
          <div class="flex items-center gap-2 md:gap-4 flex-1 min-w-0 justify-end">
            <div
              :title="match.blueTeam.name"
              class="min-w-0 font-extrabold text-lg md:text-3xl leading-tight tracking-tight text-gray-900 dark:text-white line-clamp-2 break-words md:line-clamp-1 text-right"
            >
              {{ match.blueTeam.name }}
            </div>
            <UAvatar
              :src="match.blueTeam.logo"
              alt=""
              size="lg"
              class="hidden md:block shrink-0 bg-white shadow-sm"
              :ui="{ rounded: 'rounded-md' }"
            />
            <div
              class="text-4xl md:text-5xl font-extrabold w-10 md:w-12 shrink-0 text-center"
              :class="teamEdge(match.blueTeam.colour)"
              :style="{ color: match.blueTeam.colour || '#3b82f6' }"
            >
              {{ displayData.scoreBlue ?? '-' }}
            </div>
          </div>
        </div>

        <!-- 3. 回合時間軸 (Round Timeline) -->
        <!-- 只在具體的地圖 Tab 下顯示，All Maps 模式不顯示回合軸 -->
        <div
          v-if="!displayData.isOverview && displayData.roundHistory.length > 0"
          class="relative"
        >
          <!-- 滾動容器：隱藏滾動條但保持可滾動 -->
          <div class="overflow-x-auto pb-4 [&::-webkit-scrollbar]:hidden">
            <div class="inline-flex min-w-full">
              <!-- 隊伍標籤列 (Sticky 吸附在左側，不會被滾走) -->
              <div
                class="sticky left-0 z-10 bg-gray-50 dark:bg-elevated pr-4 flex flex-col justify-end gap-1 border-r border-gray-200 dark:border-default mr-2 shadow-[4px_0_10px_rgba(0,0,0,0.05)] dark:shadow-[4px_0_10px_rgba(0,0,0,0.2)]"
              >
                <!-- 第一行為了對齊頂部的回合數字留空 -->
                <div class="h-6" />
                <div class="h-8 flex items-center justify-end">
                  <span class="text-sm font-bold text-gray-700 dark:text-gray-300 truncate max-w-[100px]">{{
                    match.redTeam.short_sign }}</span>
                </div>
                <div class="h-8 flex items-center justify-end">
                  <span class="text-sm font-bold text-gray-700 dark:text-gray-300 truncate max-w-[100px]">{{
                    match.blueTeam.short_sign }}</span>
                </div>
              </div>

              <!-- 時間軸格子區 -->
              <div class="flex gap-1.5">
                <div
                  v-for="roundNum in totalRounds"
                  :key="roundNum"
                  class="flex flex-col gap-1 w-8 items-center"
                >
                  <!-- 頂部回合數字 -->
                  <div class="h-6 text-xs font-bold text-muted flex items-end justify-center pb-1">
                    {{ roundNum }}
                  </div>

                  <!-- 紅隊結果格子 (完美修復版) -->
                  <!-- 只在勝出時應用內聯顏色，否則交給 Tailwind 處理深淺色 -->
                  <div
                    class="w-full h-8 flex items-center justify-center rounded-sm transition-colors shadow-sm"
                    :style="displayData.roundHistory[roundNum - 1] === 1 ? { backgroundColor: match.redTeam.colour || '#ef4444' } : {}"
                    :class="displayData.roundHistory[roundNum - 1] === 1 ? '' : 'bg-gray-200 dark:bg-accented'"
                  >
                    <UIcon
                      v-if="displayData.roundHistory[roundNum - 1] === 1"
                      name="i-lucide-crosshair"
                      class="w-4 h-4"
                      :class="getContrastClass(match.redTeam.colour)"
                    />
                  </div>

                  <!-- 藍隊結果格子 (完美修復版) -->
                  <!-- 2 代表藍隊贏 -->
                  <div
                    class="w-full h-8 flex items-center justify-center rounded-sm transition-colors shadow-sm"
                    :style="displayData.roundHistory[roundNum - 1] === 2 ? { backgroundColor: match.blueTeam.colour || '#3b82f6' } : {}"
                    :class="displayData.roundHistory[roundNum - 1] === 2 ? '' : 'bg-gray-200 dark:bg-accented'"
                  >
                    <UIcon
                      v-if="displayData.roundHistory[roundNum - 1] === 2"
                      name="i-lucide-crosshair"
                      class="w-4 h-4"
                      :class="getContrastClass(match.blueTeam.colour)"
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- No games (not loaded): the series score above is all there is -->
        <div
          v-else-if="!match.games.length"
          data-testid="pb2-match-no-games"
          class="py-8 text-center text-sm font-bold text-muted border-t border-dashed border-gray-200 dark:border-default pt-12"
        >
          沒有對局紀錄 · No game records
        </div>

        <!-- 總覽模式：顯示所有地圖的比分總結 -->
        <div
          v-else-if="displayData.isOverview"
          class="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4 pt-4 border-t border-gray-200 dark:border-default"
        >
          <div
            v-for="game in match.games"
            :key="game.id"
            class="bg-white dark:bg-elevated p-4 border border-gray-200 dark:border-default rounded-lg flex flex-col items-center gap-2 cursor-pointer hover:border-gray-400 transition-colors"
            @click="activeTab = game.gameNumber"
          >
            <span class="text-xs font-bold text-muted tracking-widest uppercase">Map {{ game.gameNumber }}</span>
            <span class="text-sm font-extrabold truncate max-w-full">{{ game.map.name }}</span>
            <div class="flex items-center gap-3 mt-1 font-mono text-lg font-bold">
              <span
                :class="teamEdge(match.redTeam.colour)"
                :style="{ color: match.redTeam.colour }"
              >{{ game.score.red ?? '-' }}</span>
              <span class="text-muted text-sm">:</span>
              <span
                :class="teamEdge(match.blueTeam.colour)"
                :style="{ color: match.blueTeam.colour }"
              >{{ game.score.blue ?? '-' }}</span>
            </div>
          </div>
        </div>

        <!-- 如果沒有回合數據的空狀態提示 -->
        <div
          v-else
          class="py-8 text-center text-sm font-bold text-muted uppercase tracking-widest border-t border-dashed border-gray-200 dark:border-default pt-12"
        >
          Timeline data not available
        </div>

        <!-- 4. 選手 KDR 統計表 (Player Stats) -->
        <!-- 只在單局地圖模式下顯示，並用 lg:grid-cols-2 實現大螢幕左右分欄，手機端自動上下堆疊 -->
        <div
          v-if="match.games.length"
          class="grid grid-cols-1 lg:grid-cols-2 gap-8 pt-8 border-t border-gray-200 dark:border-default mt-8"
        >
          <!-- 紅隊統計表 (左側) -->
          <div class="space-y-3">
            <div class="flex items-center gap-2 mb-4">
              <div
                class="w-3 h-3 rounded-full"
                :class="teamEdge(match.redTeam.colour)"
                :style="{ backgroundColor: match.redTeam.colour || '#ef4444' }"
              />
              <h4 class="font-extrabold text-gray-900 dark:text-white uppercase tracking-wider text-sm">
                {{
                  match.redTeam.name }}
              </h4>
            </div>
            <div class="overflow-x-auto [&::-webkit-scrollbar]:hidden">
              <table class="w-full text-right text-sm whitespace-nowrap">
                <thead>
                  <tr class="text-xs text-muted border-b border-gray-200 dark:border-default">
                    <th class="py-2 pr-4 text-left font-semibold sticky">
                      Player
                    </th>
                    <th class="py-2 px-3 font-semibold w-12">
                      K
                    </th>
                    <th class="py-2 px-3 font-semibold w-12">
                      D
                    </th>
                    <th class="py-2 px-3 font-bold text-gray-600 dark:text-gray-300 w-16">
                      K/D
                    </th>
                    <th
                      class="py-2 px-3 font-semibold w-16"
                      title="Clutches (1vN rounds won)"
                    >
                      CL
                    </th>
                    <th
                      class="py-2 pl-3 font-semibold w-12"
                      title="Aces"
                    >
                      ACE
                    </th>
                  </tr>
                </thead>
                <tbody>
                  <tr
                    v-for="player in displayData.redTeamStats"
                    :key="player.id"
                    class="border-b border-gray-50 dark:border-default hover:bg-gray-50 dark:hover:bg-accented transition-colors"
                  >
                    <td class="py-2.5 pr-4 text-left font-bold text-gray-900 dark:text-gray-100">
                      {{ player.name }}
                    </td>
                    <td class="py-2.5 px-3 font-mono">
                      {{ player.kills }}
                    </td>
                    <td class="py-2.5 px-3 font-mono text-muted">
                      {{ player.deaths }}
                    </td>
                    <!-- 品味細節：KDR 大於等於 1 顯示高亮色，小於 1 顯示暗色 -->
                    <td
                      class="py-2.5 px-3 font-mono font-bold"
                      :class="Number(player.kdr) >= 1 ? 'text-gray-900 dark:text-white' : 'text-muted'"
                    >
                      {{ player.kdr }}
                    </td>
                    <td class="py-2.5 px-3 font-mono text-muted">
                      {{ player.clutches }}
                    </td>
                    <td
                      class="py-2.5 pl-3 font-mono font-bold"
                      :class="player.aces > 0 ? 'text-amber-700 dark:text-amber-500' : 'text-gray-300 dark:text-gray-700'"
                    >
                      {{ player.aces
                        || '-' }}
                    </td>
                  </tr>
                </tbody>
              </table>
              <!-- 無數據防呆 -->
              <div
                v-if="!displayData.redTeamStats || displayData.redTeamStats.length === 0"
                class="py-8 text-center text-xs text-muted italic"
              >
                No player stats available
              </div>
            </div>
          </div>

          <!-- 藍隊統計表 (右側) -->
          <div class="space-y-3">
            <div class="flex items-center gap-2 mb-4">
              <div
                class="w-3 h-3 rounded-full"
                :class="teamEdge(match.blueTeam.colour)"
                :style="{ backgroundColor: match.blueTeam.colour || '#3b82f6' }"
              />
              <h4 class="font-extrabold text-gray-900 dark:text-white uppercase tracking-wider text-sm">
                {{
                  match.blueTeam.name }}
              </h4>
            </div>
            <div class="overflow-x-auto [&::-webkit-scrollbar]:hidden">
              <table class="w-full text-right text-sm whitespace-nowrap">
                <thead>
                  <tr class="text-xs text-muted border-b border-gray-200 dark:border-default">
                    <th class="py-2 pr-4 text-left font-semibold sticky">
                      Player
                    </th>
                    <th class="py-2 px-3 font-semibold w-12">
                      K
                    </th>
                    <th class="py-2 px-3 font-semibold w-12">
                      D
                    </th>
                    <th class="py-2 px-3 font-bold text-gray-600 dark:text-gray-300 w-16">
                      K/D
                    </th>
                    <th
                      class="py-2 px-3 font-semibold w-16"
                      title="Clutches (1vN rounds won)"
                    >
                      CL
                    </th>
                    <th
                      class="py-2 pl-3 font-semibold w-12"
                      title="Aces"
                    >
                      ACE
                    </th>
                  </tr>
                </thead>
                <tbody>
                  <tr
                    v-for="player in displayData.blueTeamStats"
                    :key="player.id"
                    class="border-b border-gray-50 dark:border-default hover:bg-gray-50 dark:hover:bg-accented transition-colors"
                  >
                    <td class="py-2.5 pr-4 text-left font-bold text-gray-900 dark:text-gray-100">
                      {{ player.name }}
                    </td>
                    <td class="py-2.5 px-3 font-mono">
                      {{ player.kills }}
                    </td>
                    <td class="py-2.5 px-3 font-mono text-muted">
                      {{ player.deaths }}
                    </td>
                    <!-- 品味細節：KDR 變色 -->
                    <td
                      class="py-2.5 px-3 font-mono font-bold"
                      :class="Number(player.kdr) >= 1 ? 'text-gray-900 dark:text-white' : 'text-muted'"
                    >
                      {{ player.kdr }}
                    </td>
                    <td class="py-2.5 px-3 font-mono text-muted">
                      {{ player.clutches }}
                    </td>
                    <!-- 有 ACE 時用醒目的琥珀色 -->
                    <td
                      class="py-2.5 pl-3 font-mono font-bold"
                      :class="player.aces > 0 ? 'text-amber-700 dark:text-amber-500' : 'text-gray-300 dark:text-gray-700'"
                    >
                      {{ player.aces
                        || '-' }}
                    </td>
                  </tr>
                </tbody>
              </table>
              <!-- 無數據防呆 -->
              <div
                v-if="!displayData.blueTeamStats || displayData.blueTeamStats.length === 0"
                class="py-8 text-center text-xs text-muted italic"
              >
                No player stats available
              </div>
            </div>
          </div>
        </div>
      </div>
    </template>
  </div>
</template>

<style>
/* teamEdge(): a 1px muted edge around a team colour that is too close to the card.
   Text (scores) gets a text outline; the empty dots get a ring. */
.team-edge-light:not(:empty) {
  text-shadow: -1px -1px 0 var(--ui-text-muted), 1px -1px 0 var(--ui-text-muted),
    -1px 1px 0 var(--ui-text-muted), 1px 1px 0 var(--ui-text-muted);
}
.team-edge-light:empty { box-shadow: inset 0 0 0 1px var(--ui-text-muted); }
.dark .team-edge-light:not(:empty) { text-shadow: none; }
.dark .team-edge-light:empty { box-shadow: none; }

.dark .team-edge-dark:not(:empty) {
  text-shadow: -1px -1px 0 var(--ui-text-muted), 1px -1px 0 var(--ui-text-muted),
    -1px 1px 0 var(--ui-text-muted), 1px 1px 0 var(--ui-text-muted);
}
.dark .team-edge-dark:empty { box-shadow: inset 0 0 0 1px var(--ui-text-muted); }
</style>
