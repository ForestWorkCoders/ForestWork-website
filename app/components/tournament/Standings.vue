<script setup lang="ts">
// A phase's standings: rank, entrant, then the phase's columns in order.
// Promotion / disqualification marks come from the phase; a final phase gets medals.
import type { Phase, Row } from '~/types/phases'
import { createSortableColumns } from '~/utils/table'

const props = withDefaults(defineProps<{
  phase: Phase
  rows: Row[]
  minWidthClass?: string
  /** Phones: narrow cells, small wrapping headers and no pinned columns, so a few columns fit without scrolling */
  compact?: boolean
}>(), { minWidthClass: 'min-w-[700px]' })

const COMPACT = 'max-sm:[&_th]:px-0.5 max-sm:[&_td]:px-0.5 max-sm:[&_td>div]:px-0 max-sm:[&_td>div>div]:px-0 max-sm:[&_th_button]:px-0 max-sm:[&_th_span]:font-semibold max-sm:[&_th]:text-xs max-sm:[&_th_span]:whitespace-normal max-sm:[&_th_span]:tracking-normal max-sm:[&_th_button]:gap-0 max-sm:[&_th_svg]:hidden'

// Replaces the whole name cell (picture and name)
defineSlots<{ entrant?: (props: { row: Row }) => unknown }>()

// DNF, 取消 (score cancelled by a penalty ruling) and DQ are struck through; '-' (no rank) is an ordinary row
const isDnf = (rank: Row['rank']) => typeof rank !== 'number' && rank !== '-'

// UTable wants flat rows
interface FlatRow {
  rank: Row['rank']
  name: string
  avatar?: string | null
  discordId?: string | null
  [stat: string]: Row['rank'] | string | null | undefined
}
const stat = (row: FlatRow, key: string) => row[key] as number | null | undefined
const data = computed<FlatRow[]>(() => props.rows.map(r => ({ rank: r.rank, name: r.entrant.name, avatar: r.entrant.avatar, discordId: r.entrant.discordId, ...r.stats })))

const MEDALS: Record<number, string> = {
  1: 'text-yellow-700 dark:text-yellow-400 bg-yellow-400/10',
  2: 'text-slate-500 dark:text-slate-300 bg-slate-300/10',
  3: 'text-amber-800 dark:text-amber-600 bg-amber-600/10'
}

// Every badge is the same: coloured text on a 10% fill of that colour. Only the colour differs.
const rankClass = (rank: number) => {
  if (props.phase.final) return MEDALS[rank] ?? 'text-muted'
  if (props.phase.promotedRanks?.includes(rank)) return 'text-green-700 dark:text-green-400 bg-success/10'
  if (props.phase.disqualifiedRanks?.includes(rank)) return 'text-red-700 dark:text-red-400 bg-error/10'
  return 'text-muted'
}

// Rows without a number sort after every rank, 取消 and DQ last
const byRank = (a: { getValue: (id: string) => unknown }, b: { getValue: (id: string) => unknown }, id: string) => {
  const n = (v: unknown) => (v === '取消' || v === 'DQ' ? Infinity : typeof v === 'number' ? v : 1e9)
  return n(a.getValue(id)) - n(b.getValue(id))
}

const columns = computed(() => createSortableColumns([
  {
    id: 'rank', accessorKey: 'rank', header: props.compact ? '#' : 'RANK', size: 72, sortingFn: byRank,
    class: 'text-center w-[72px] min-w-[72px] max-w-[72px] z-[2] bg-white dark:bg-default border-r border-gray-100 dark:border-default'
  },
  {
    id: 'name', accessorKey: 'name', header: props.phase.entrant === 'team' ? 'TEAM' : 'PLAYER', size: 150,
    class: 'text-left w-[150px] min-w-[150px] z-[1] bg-white dark:bg-default pl-3'
  },
  ...props.phase.columns.map(c => ({
    id: c.key, accessorKey: c.key, header: c.label,
    class: c.main ? 'text-center w-16 sm:w-24 min-w-[64px] sm:min-w-[90px] px-1 sm:px-3' : 'text-center w-20'
  }))
]))

const signedClass = (v: number | null | undefined) =>
  v == null || v === 0 ? 'text-muted' : v > 0 ? 'text-green-700 dark:text-green-400' : 'text-red-700 dark:text-red-400'
</script>

<template>
  <BaseEsportsTable
    :columns="columns"
    :data="data"
    :pinned-left="compact ? [] : ['rank', 'name']"
    :min-width-class="minWidthClass"
    :class="compact ? COMPACT : undefined"
  >
    <template #rank-cell="{ row }">
      <div class="flex items-center justify-center w-full px-1">
        <div
          v-if="typeof row.original.rank !== 'number'"
          :title="row.original.rank === '取消' ? '依懲處公告取消當月成績' : undefined"
          class="inline-block text-center font-bold text-xs font-mono tracking-wider px-2 py-0.5 rounded text-muted bg-gray-100 dark:bg-elevated select-none"
          :class="{ 'whitespace-normal break-keep': row.original.rank === 'DQ' }"
        >
          {{ row.original.rank === 'DQ' ? '取消資格 · DQ' : row.original.rank }}
        </div>
        <div
          v-else
          class="inline-block text-center font-extrabold text-base sm:text-lg italic px-2 py-0.5 rounded transition-colors"
          :class="rankClass(row.original.rank)"
        >
          #{{ row.original.rank }}
        </div>
      </div>
    </template>

    <template #name-cell="{ row }">
      <slot
        v-if="$slots.entrant"
        name="entrant"
        :row="rows[row.index]!"
      />
      <div
        v-else
        class="flex items-center gap-2 sm:gap-3 w-full transition-opacity"
        :class="{ 'grayscale-[30%]': isDnf(row.original.rank) }"
      >
        <UAvatar
          :src="discordAvatarSized(row.original.avatar)"
          loading="lazy"
          :alt="row.original.name"
          size="xs"
          class="sm:hidden"
        />
        <UAvatar
          :src="discordAvatarSized(row.original.avatar)"
          loading="lazy"
          :alt="row.original.name"
          size="sm"
          class="hidden sm:inline-flex"
        />
        <MahjongPlayerName
          :name="row.original.name"
          :discord-id="row.original.discordId"
          class="font-bold text-xs sm:text-sm truncate"
          :class="isDnf(row.original.rank) ? 'text-muted' : 'text-gray-900 dark:text-gray-100'"
        />
      </div>
    </template>

    <template
      v-for="col in phase.columns"
      :key="col.key"
      #[`${col.key}-cell`]="{ row }"
    >
      <div
        v-if="col.main && stat(row.original, col.key) != null"
        class="text-center font-bold text-sm sm:text-base font-mono"
        :class="isDnf(row.original.rank) ? 'text-muted line-through' : 'text-primary font-extrabold'"
      >
        {{ stat(row.original, col.key) }}
      </div>
      <div
        v-else
        class="text-center font-mono text-sm font-semibold"
        :class="isDnf(row.original.rank) ? 'text-muted' : col.signed ? signedClass(stat(row.original, col.key)) : ''"
      >
        {{ col.signed && (stat(row.original, col.key) ?? 0) > 0 ? '+' : '' }}{{ stat(row.original, col.key) ?? '-' }}
      </div>
    </template>
  </BaseEsportsTable>
</template>
