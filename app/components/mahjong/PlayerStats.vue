<script setup>
import { ref, computed } from 'vue'
import { createSortableColumns } from '~/utils/table'

const props = defineProps({
  tournamentId: { type: String, required: true },
  // Tournament format and the /phases data, both already fetched by the page (same data as the result tab)
  format: { type: String, default: null },
  phases: { type: Array, default: null }
})

// Stats split by phase whenever the tournament has more than one (invitational, relay, multi-table knockout)
const isPhased = computed(() => (props.phases?.length ?? 0) > 1)
const phaseList = computed(() => (isPhased.value ? props.phases ?? [] : []))
// Unset until the reader picks a phase; same default as the result tab (the final, else the last)
const activePhaseId = ref()
const phase = computed(() =>
  phaseList.value.find(p => p.id === activePhaseId.value)
  ?? phaseList.value.find(p => p.final)
  ?? phaseList.value.at(-1))
// Filter only when there is a choice. With one phase every match is in it anyway, and the
// 2023/2024 invitationals' single phase is the engine's made-up "MAIN", which no match is tagged with.
// A phase's matches are tagged with its groups' ids (its tables, or the phase id itself): send them all.
const statsQuery = computed(() => (isPhased.value ? { phase: phase.value.groups.map(g => g.id).join(',') } : {}))

const { data: matchData, pending } = await useFetch(
  `/api/mahjong/tournaments/${props.tournamentId}/stats`,
  { query: statsQuery }
)

const { data: playstyleData, pending: playstylePending } = await useFetch(
  `/api/mahjong/tournaments/${props.tournamentId}/playstyle`,
  { query: statsQuery }
)

const { data: yakumanData, pending: yakumanPending } = await useFetch(
  `/api/mahjong/tournaments/${props.tournamentId}/yakuman`,
  { query: statsQuery }
)

// Uma: a sign only on positive values (a negative already has one), green above 0, red below, muted at 0
const signed = v => (v > 0 ? `+${v}` : `${v}`)
const umaClass = v => (v > 0 ? 'text-emerald-700 dark:text-emerald-400' : v < 0 ? 'text-red-700 dark:text-red-400' : 'text-muted')

const WINDS = ['東', '南', '西', '北']
const yakumanRound = r => `${WINDS[r.chang]}${r.ju + 1}局${r.ben ? ` ${r.ben}本場` : ''}`

// A player needs this many games to get on the podium (1 in a phase or a short event, 8 across a regular tournament).
// A single-phase invitational or relay keeps the short rule it always had.
const shortField = computed(() => isPhased.value || props.format === 'invitational' || props.format === 'relay')
const PODIUM_MIN_GAMES = computed(() => (shortField.value ? 1 : 8))

const podiumEmptyText = computed(() => shortField.value
  ? '此階段尚無對局 · No games in this phase yet'
  : `尚無選手打滿 ${PODIUM_MIN_GAMES.value} 場 · No player has ${PODIUM_MIN_GAMES.value} games yet`)

const top3Players = computed(() => {
  if (!matchData.value) return []

  return [...matchData.value]
    // 1. 过滤：只允许打满 PODIUM_MIN_GAMES 局及以上的玩家入场
    .filter(player => player.play_count >= PODIUM_MIN_GAMES.value)
    // 2. 排序：主要按平均顺位升序 (越低越牛)；如果顺位相同，按打的场数降序 (场数越多含金量越高)
    .sort((a, b) => {
      if (a.avg_rank === b.avg_rank) {
        return b.play_count - a.play_count // Tie-breaker
      }
      return a.avg_rank - b.avg_rank
    })
    // 3. 截取：只拿前三名上领奖台
    .slice(0, 3)
})

// Radar axes from the player's playstyle row. Each axis has its own full mark;
// 放銃 is reversed (0% dealt in = full 20, 20% or more = 0) so bigger is always better.
function playstyleAxes(p) {
  if (!p) return null
  const n = v => Number(v) || 0
  const dealIn = n(p.deal_in_rate)
  return [
    { name: '和牌', max: 50, value: n(p.win_rate), display: `${n(p.win_rate)}%` },
    { name: '打點', max: 10000, value: n(p.avg_win_score), display: n(p.avg_win_score) },
    { name: '副露', max: 80, value: n(p.call_rate), display: `${n(p.call_rate)}%` },
    { name: '放銃', max: 20, value: Math.max(20 - dealIn, 0), display: `${dealIn}%` },
    { name: '立直', max: 80, value: n(p.riichi_rate), display: `${n(p.riichi_rate)}%` },
    { name: '自摸', max: 80, value: n(p.tsumo_rate), display: `${n(p.tsumo_rate)}%` }
  ]
}

const podiumEntries = computed(() => top3Players.value.map(player => ({
  key: player.player_id ?? player.nickname,
  name: player.nickname,
  avatar: player.avatar,
  discordId: player.discordId,
  value: player.avg_rank?.toFixed(2) ?? '–',
  sub: `${player.play_count} 場對局`,
  axes: playstyleAxes(playstyleData.value?.find(p => p.player_id === player.player_id))
})))

const items = [{
  value: 'match_stats',
  slot: 'match',
  label: '宏觀戰績 · Match Stats',
  icon: 'i-lucide-trophy'
}, {
  value: 'playstyle_stats',
  slot: 'playstyle',
  label: '打法風格 · Playstyle Stats',
  icon: 'i-lucide-chart-pie'
}]

const matchColumns = createSortableColumns([
  // 注意這裡：你的 SQL 返回的是 nickname，所以 accessorKey 必須是對應的字段名！
  { accessorKey: 'nickname', header: '選手' },
  { accessorKey: 'play_count', header: '場數' },
  { accessorKey: 'avg_rank', header: '平均順位', class: 'font-bold' },
  { accessorKey: 'east_count', header: '東風次數' },
  { accessorKey: 'avg_rank_east', header: '東風平均順位' },
  { accessorKey: 'south_count', header: '南風次數' },
  { accessorKey: 'avg_rank_south', header: '南風平均順位' },
  { accessorKey: 'west_count', header: '西風次數' },
  { accessorKey: 'avg_rank_west', header: '西風平均順位' },
  { accessorKey: 'top_rate_pct', header: '一位率' },
  { accessorKey: 'top2_rate_pct', header: '連對率' },
  { accessorKey: 'busting_rate', header: '被飛率' },
  { accessorKey: 'avg_score', header: '平均馬點' },
  { accessorKey: 'highest_point', header: '最高馬點' },
  { accessorKey: 'lowest_point', header: '最低馬點' }
])

const matchPercentStyles = [
  { key: 'top_rate_pct', color: 'text-amber-700 dark:text-amber-400 font-semibold' },
  { key: 'top2_rate_pct', color: 'text-blue-700 dark:text-blue-400 font-semibold' },
  { key: 'avoid_last_rate_pct', color: 'text-emerald-700 dark:text-emerald-400 font-semibold' },
  { key: 'busting_rate', color: 'text-red-700 dark:text-red-400 font-semibold' }
]

const playstyleColumns = createSortableColumns([
  { accessorKey: 'nickname', header: '選手' },
  { accessorKey: 'win_rate', header: '和牌率' },
  { accessorKey: 'deal_in_rate', header: '放銃率' },
  { accessorKey: 'tsumo_rate', header: '自摸率' },
  { accessorKey: 'dama_rate', header: '默聽率' },
  { accessorKey: 'exhaustive_draw_rate', header: '流局率' },
  { accessorKey: 'draw_tenpai_rate', header: '流局聽牌率' },
  { accessorKey: 'call_rate', header: '副露率' },
  { accessorKey: 'riichi_rate', header: '立直率' },
  { accessorKey: 'avg_turns', header: '平均和牌巡數' },
  { accessorKey: 'avg_win_score', header: '平均打點' },
  { accessorKey: 'avg_deal_in_score', header: '平均銃點' },
  { accessorKey: 'babei_rate_pct', header: '拔北率' },
  { accessorKey: 'avg_baopai', header: '平均寶牌' },
  { accessorKey: 'li_baopai_rate_pct', header: '裏寶率' }
])

const playPercentStyles = [
  { key: 'win_rate', color: 'text-emerald-700 dark:text-emerald-400' },
  { key: 'deal_in_rate', color: 'text-red-700 dark:text-red-400' },
  { key: 'tsumo_rate', color: 'text-blue-700 dark:text-blue-400' },
  { key: 'dama_rate', color: 'text-purple-700 dark:text-purple-400' },
  { key: 'exhaustive_draw_rate', color: 'text-muted' },
  { key: 'draw_tenpai_rate', color: 'text-amber-700 dark:text-amber-400' },
  { key: 'call_rate', color: 'text-orange-700 dark:text-orange-400' },
  { key: 'riichi_rate', color: 'text-rose-700 dark:text-rose-400' },
  { key: 'babei_rate_pct', color: 'text-teal-700 dark:text-teal-400' },
  { key: 'li_baopai_rate_pct', color: 'text-pink-700 dark:text-pink-400' }
]
</script>

<template>
  <div class="px-4 md:px-6 mt-8 space-y-8 animate-fade-in pb-12">
    <!-- One sub-tab per phase (2+ phases), styled like the result tab's toggle -->
    <div
      v-if="phaseList.length > 1"
      class="flex justify-center"
    >
      <div class="inline-flex flex-wrap justify-center bg-gray-100 dark:bg-accented p-1 rounded-xl border border-gray-200 dark:border-default">
        <button
          v-for="p in phaseList"
          :key="p.id"
          type="button"
          :aria-pressed="p.id === phase.id"
          class="px-4 sm:px-6 py-2 rounded-lg text-sm font-bold transition-all duration-200"
          :class="p.id === phase.id
            ? 'bg-white dark:bg-elevated text-primary shadow-sm'
            : 'text-muted hover:text-gray-900 dark:hover:text-white'"
          @click="activePhaseId = p.id"
        >
          {{ p.title }}
        </button>
      </div>
    </div>

    <!-- Previous phase stays on screen, dimmed, while the next one loads -->
    <div
      class="space-y-8 transition-opacity duration-200"
      :class="pending || playstylePending || yakumanPending ? 'opacity-60' : ''"
    >
      <!-- Early in a cup nobody has enough games yet; the podium says so instead of showing nothing -->
      <LazyTournamentPodium
        :entries="podiumEntries"
        value-label="AVG RANK"
        sub-icon="i-lucide-swords"
        :empty-text="podiumEmptyText"
      />

      <section>
        <div class="mb-6 border-b border-gray-200 dark:border-default pb-4 flex justify-between items-end">
          <h2 class="text-2xl font-bold text-gray-900 dark:text-white tracking-wide">
            綜合數據 · Overall Statistics
          </h2>
        </div>

        <div
          class="bg-white dark:bg-elevated rounded-xl border border-gray-200 dark:border-default shadow-sm w-full overflow-hidden detailed-stats-section"
        >
          <UTabs
            :items="items"
            default-value="match_stats"
            class="w-full"
          >
            <!-- 1. 宏观战绩 Tab -->
            <template #match>
              <BaseEsportsTable
                :columns="matchColumns"
                :data="matchData"
                :loading="pending"
                :pinned-left="['nickname']"
                min-width-class="min-w-[1600px]"
              >
                <!-- 选手列保持头像 + 名字 -->
                <template #nickname-cell="{ row }">
                  <div class="flex items-center gap-3">
                    <UAvatar
                      :src="discordAvatarSized(row.original.avatar)"
                      loading="lazy"
                      :alt="row.original.nickname"
                      size="sm"
                    />
                    <MahjongPlayerName
                      :name="row.original.nickname"
                      :discord-id="row.original.discordId"
                      class="font-bold text-sm text-gray-900 dark:text-gray-100"
                    />
                  </div>
                </template>

                <!-- 平均顺位加粗高亮 -->
                <template #avg_rank-cell="{ row }">
                  <span class="font-mono font-extrabold text-gray-900 dark:text-white text-sm">
                    {{ row.original.avg_rank != null ? row.original.avg_rank.toFixed(2) : '–' }}
                  </span>
                </template>

                <!-- 核心优化：动态驱动所有百分比字段（一位率、连对率、避四率、被飞率），带防空与 % -->
                <template
                  v-for="col in matchPercentStyles"
                  #[`${col.key}-cell`]="{ row }"
                  :key="col.key"
                >
                  <span :class="['font-mono text-sm', col.color]">
                    {{ row.original[col.key] != null ? `${row.original[col.key]}%` : '–' }}
                  </span>
                </template>

                <!-- 最高马点 -->
                <template #highest_point-cell="{ row }">
                  <span
                    class="font-mono font-semibold"
                    :class="umaClass(row.original.highest_point)"
                  >
                    {{ row.original.highest_point != null ? signed(row.original.highest_point) : '–' }}
                  </span>
                </template>

                <!-- 最低马点 -->
                <template #lowest_point-cell="{ row }">
                  <span
                    class="font-mono font-semibold"
                    :class="umaClass(row.original.lowest_point)"
                  >
                    {{ row.original.lowest_point != null ? signed(row.original.lowest_point) : '–' }}
                  </span>
                </template>
              </BaseEsportsTable>
            </template>

            <!-- 2. 打法风格 Tab -->
            <template #playstyle>
              <BaseEsportsTable
                :columns="playstyleColumns"
                :data="playstyleData"
                :loading="playstylePending"
                :pinned-left="['nickname']"
                min-width-class="min-w-[1800px]"
              >
                <template #nickname-cell="{ row }">
                  <div class="flex items-center gap-3">
                    <UAvatar
                      :src="discordAvatarSized(row.original.avatar)"
                      loading="lazy"
                      :alt="row.original.nickname"
                      size="sm"
                    />
                    <MahjongPlayerName
                      :name="row.original.nickname"
                      :discord-id="row.original.discordId"
                      class="font-bold text-sm"
                    />
                  </div>
                </template>

                <template
                  v-for="col in playPercentStyles"
                  #[`${col.key}-cell`]="{ row }"
                  :key="col.key"
                >
                  <span :class="['font-mono', col.color]">
                    {{ row.original[col.key] != null ? `${row.original[col.key]}%` : '–' }}
                  </span>
                </template>

                <template #avg_win_score-cell="{ row }">
                  <span class="font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                    {{ row.original.avg_win_score != null ? `+${row.original.avg_win_score}` : '–' }}
                  </span>
                </template>

                <template #avg_deal_in_score-cell="{ row }">
                  <span class="font-mono font-semibold text-red-700 dark:text-red-400">
                    {{ row.original.avg_deal_in_score != null ? `-${row.original.avg_deal_in_score}` : '–' }}
                  </span>
                </template>

                <template #avg_baopai-cell="{ row }">
                  <span class="font-mono font-bold text-amber-700 dark:text-amber-500">
                    {{ row.original.avg_baopai ?? '–' }}
                  </span>
                </template>
              </BaseEsportsTable>
            </template>
          </UTabs>
        </div>
      </section>

      <section data-testid="yakuman-section">
        <div class="mb-6 border-b border-gray-200 dark:border-default pb-4 flex justify-between items-end">
          <h2 class="text-2xl font-bold text-gray-900 dark:text-white tracking-wide">
            役滿紀錄 · Yakuman
          </h2>
        </div>

        <p
          v-if="!yakumanData?.length"
          data-testid="yakuman-empty"
          class="text-center text-gray-600 dark:text-gray-300 py-8"
        >
          本階段無役滿 · No yakuman in this phase
        </p>
        <ul
          v-else
          class="space-y-3"
        >
          <li
            v-for="r in yakumanData"
            :key="`${r.match_id}-${r.chang}-${r.ju}-${r.ben}-${r.player_id}`"
            data-testid="yakuman-row"
            class="bg-white dark:bg-elevated rounded-xl border border-gray-200 dark:border-default shadow-sm p-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4"
          >
            <div class="text-sm text-gray-600 dark:text-gray-300 sm:w-64 sm:whitespace-nowrap shrink-0">
              {{ r.played_on }} · Game {{ r.game_no }} · {{ yakumanRound(r) }}
            </div>
            <div class="flex items-center gap-3 sm:w-48 shrink-0">
              <UAvatar
                :src="discordAvatarSized(r.avatar)"
                loading="lazy"
                :alt="r.nickname"
                size="sm"
              />
              <MahjongPlayerName
                :name="r.nickname"
                :discord-id="r.discordId"
                class="font-bold text-sm text-gray-900 dark:text-white"
              />
            </div>
            <div class="flex-1 font-semibold text-gray-900 dark:text-white">
              {{ r.is_counted ? `累計役滿 (${r.han_total}翻)` : r.yaku_names.join(' + ') }}
            </div>
            <div class="flex items-center gap-3 text-sm">
              <span class="text-gray-700 dark:text-gray-200">{{ r.won_type === 'zimo' ? '自摸' : '榮和' }}</span>
              <span class="font-mono font-semibold text-emerald-700 dark:text-emerald-400">+{{ r.points.toLocaleString('en-US') }}</span>
            </div>
          </li>
        </ul>
      </section>
    </div>
  </div>
</template>
