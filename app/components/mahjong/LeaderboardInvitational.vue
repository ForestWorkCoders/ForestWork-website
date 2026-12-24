<script setup>
import { createSortableColumns } from '~/utils/table'

const props = defineProps({
  tournamentId: { type: String, required: true }
})

const { data: response, pending } = await useFetch(`/api/mahjong/tournaments/${props.tournamentId}/invitational-leaderboard`)

const leaderboardColumns = computed(() => {
  const baseColumns = [
    { accessorKey: 'rank', header: '排名', class: 'w-20' },
    { accessorKey: 'name', header: '玩家 (Player)', class: 'min-w-[160px]' },
    { accessorKey: 'total', header: '總積分', class: 'text-left' }
  ]
  const displayMonths = response.value?.meta?.months || []
  const monthCols = displayMonths.map(m => ({
    accessorKey: `month_${m.val}`,
    header: m.label,
    class: 'text-left w-20'
  }))
  return createSortableColumns([...baseColumns, ...monthCols])
})

const tableRows = computed(() => {
  if (!response.value?.data) return []
  const displayMonths = response.value.meta?.months || []
  return response.value.data.map((p) => {
    const row = {
      rank: p.rank,
      rank_diff: p.rank_diff,
      avatar: p.avatar,
      name: p.name,
      discordId: p.discordId,
      total: p.points
    }
    displayMonths.forEach((m) => {
      row[`month_${m.val}`] = p.months[m.val] || '–'
    })
    return row
  })
})

const QUALIFY_RANKS = 9

const getRankColor = rank => (rank <= QUALIFY_RANKS ? 'text-green-700 dark:text-green-400' : 'text-muted')

// 資格線：第 9 名下方加分隔線（border-separate 表格需畫在 td 上）
const tableMeta = {
  class: {
    tr: row => (row.original.rank === QUALIFY_RANKS
      ? '[&>td]:border-b-2 [&>td]:border-b-green-600 dark:[&>td]:border-b-green-500'
      : '')
  }
}
</script>

<template>
  <div class="space-y-6">
    <div class="border-b border-gray-200 dark:border-default pb-4">
      <h2 class="text-2xl font-bold tracking-tight text-gray-900 dark:text-white">
        參賽資格積分榜 · Invitational Standings
      </h2>
      <p class="text-sm text-muted mt-1">
        年度月賽積分明細累計排名。
      </p>
      <p class="text-xs text-muted flex flex-wrap gap-x-4 gap-y-1 mt-2">
        <span class="flex items-center gap-1.5">
          <span
            class="inline-block w-4 h-0.5 bg-green-600 dark:bg-green-500 align-middle"
            aria-hidden="true"
          />
          #1–#{{ QUALIFY_RANKS }} 取得邀請賽資格 · Top {{ QUALIFY_RANKS }} qualify
        </span>
        <span class="flex items-center gap-1.5">
          <UIcon
            name="i-lucide-chevron-up"
            class="w-4 h-4 text-green-700 dark:text-green-400"
            aria-hidden="true"
          />
          <UIcon
            name="i-lucide-chevron-down"
            class="w-4 h-4 text-red-700 dark:text-red-400"
            aria-hidden="true"
          />
          較上月排名變化 · Change vs last month
        </span>
        <span class="flex items-center gap-1.5">
          <UIcon
            name="i-lucide-minus"
            class="w-4 h-4"
            aria-hidden="true"
          />
          持平 · No change
        </span>
        <span class="flex items-center gap-1.5">
          <span
            class="flex items-center justify-center text-blue-700 dark:text-blue-400 bg-blue-500/20 px-1.5 py-0.5 rounded text-xs gap-1"
            aria-hidden="true"
          >
            <UIcon
              name="i-lucide-plus"
              class="w-3 h-3"
            />
          </span>
          新進榜 · New
        </span>
      </p>
    </div>

    <BaseEsportsTable
      :columns="leaderboardColumns"
      :meta="tableMeta"
      :data="tableRows"
      :loading="pending"
      :empty-state="{ icon: 'i-lucide-database', label: '尚無玩家獲得積分' }"
    >
      <template #rank-cell="{ row }">
        <div
          class="text-left font-extrabold text-lg italic"
          :class="getRankColor(row.original.rank)"
        >
          #{{ row.original.rank }}
        </div>
        <MahjongRankTrend :diff="row.original.rank_diff" />
      </template>

      <template #name-cell="{ row }">
        <div class="flex items-center gap-3 min-w-[150px]">
          <UAvatar
            :src="discordAvatarSized(row.original.avatar)"
            loading="lazy"
            :alt="row.original.name"
            size="sm"
          />
          <MahjongPlayerName
            :name="row.original.name"
            :discord-id="row.original.discordId"
            class="font-bold text-gray-900 dark:text-gray-100"
          />
        </div>
      </template>

      <template #total-cell="{ row }">
        <div class="text-left font-extrabold text-lg font-mono text-primary">
          {{ row.original.total }}
        </div>
      </template>

      <template
        v-for="m in response?.meta?.months || []"
        :key="m.val"
        #[`month_${m.val}-cell`]="{ row }"
      >
        <div
          class="text-left font-mono text-sm"
          :class="row.original[`month_${m.val}`] !== '–' ? 'text-gray-900 dark:text-gray-300 font-bold' : 'text-muted'"
        >
          {{ row.original[`month_${m.val}`] }}
        </div>
      </template>
    </BaseEsportsTable>
  </div>
</template>
