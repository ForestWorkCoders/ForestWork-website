<script setup lang="ts">
// One row per player with their awards. No ranking: ordered by name.
import type { UhcAward } from '~/types/uhc'

const props = defineProps<{ awards: UhcAward[] }>()

const LABELS: Record<string, string> = {
  miner: '矿工', rich: '大富豪', mob_slayer: '杀怪王', first_blood: '第一滴血', first_streamer: '第一主播',
  pvp_god: 'PvP战神', thunder_god: '雷神', mvp: 'MvP', pvm: 'PvM', gapple: 'Gapple', diamond: 'Diamond',
  arrow: 'Arrow', blocker: 'Blocker'
}
// The icon files are named by the Chinese label; an award without one shows the medal
const ICONS = ['miner', 'rich', 'mob_slayer', 'first_blood', 'first_streamer', 'pvp_god', 'thunder_god']

// Pictures start after hydration: an image that fails before it would never fall back
const mounted = ref(false)
onMounted(() => {
  mounted.value = true
})
const supabaseUrl = useRuntimeConfig().public.supabase.url
const icon = (award: string) => (mounted.value && ICONS.includes(award) ? uhcLogoUrl(supabaseUrl, `awards/award-${award}`) : undefined)
const value = (a: UhcAward) => [a.amount, a.detail].filter(v => v !== null).join(' · ')

// Not Map.groupBy: Safari has it only from 17.4
const players = computed(() => {
  const byPlayer = new Map<string, { id: string, name: string, awards: UhcAward[] }>()
  for (const a of props.awards) {
    const player = byPlayer.get(a.player_id) ?? { id: a.player_id, name: a.player_name, awards: [] }
    player.awards.push(a)
    byPlayer.set(a.player_id, player)
  }
  return [...byPlayer.values()].sort((a, b) => a.name.localeCompare(b.name, 'en'))
})

const TH = 'text-sm px-3 sm:px-4 py-3.5 font-bold tracking-wider text-muted bg-elevated border-b border-default text-left'
</script>

<template>
  <div>
    <h2 class="text-xl sm:text-2xl font-bold tracking-wide border-b border-gray-200 dark:border-default pb-4 mb-6">
      選手獎項 · Player Awards
    </h2>
    <table class="w-full border-separate border-spacing-0">
      <thead>
        <tr>
          <th :class="TH">
            PLAYER
          </th>
          <th :class="TH">
            AWARDS
          </th>
        </tr>
      </thead>
      <tbody>
        <tr
          v-for="player in players"
          :key="player.id"
        >
          <td class="px-3 sm:px-4 py-3 border-b border-default">
            <div class="flex items-center gap-3">
              <UAvatar
                src="/images/404/default-avatar.webp"
                alt=""
                size="sm"
                class="hidden sm:inline-flex"
              />
              <span class="text-sm font-bold break-all">{{ player.name }}</span>
            </div>
          </td>
          <td class="px-3 sm:px-4 py-3 border-b border-default">
            <ul class="flex flex-wrap gap-2">
              <li
                v-for="a in player.awards"
                :key="a.award"
                class="flex items-center gap-2 p-2 rounded-lg border border-gray-200 dark:border-default bg-gray-50 dark:bg-default"
              >
                <UAvatar
                  :src="icon(a.award)"
                  alt=""
                  icon="i-lucide-award"
                  :ui="{ root: 'rounded-none bg-transparent shrink-0', image: 'rounded-none object-contain' }"
                />
                <div class="min-w-0">
                  <p class="text-xs font-bold text-toned">
                    {{ LABELS[a.award] ?? a.award }}
                  </p>
                  <p
                    v-if="value(a)"
                    class="text-sm font-semibold break-words"
                  >
                    {{ value(a) }}
                  </p>
                </div>
              </li>
            </ul>
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>
