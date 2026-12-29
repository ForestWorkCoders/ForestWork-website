<script setup lang="ts">
const route = useRoute()
const supabaseUrl = useRuntimeConfig().public.supabase.url

const { data: tourney, pending, error } = await useFetch(`/api/uhc/tournaments/${route.params.id}`)

const GAME = {
  name: 'Minecraft UHC',
  icon: 'i-lucide-package',
  to: '/games/minecraftuhc',
  background: '/images/minecraftuhc/bg.webp',
  rules: '/games/minecraftuhc/rules'
}

const name = computed(() => (tourney.value ? uhcName(tourney.value) : ''))

// The logo starts after hydration: an image that fails before it would never fall back to the initials
const mounted = ref(false)
onMounted(() => {
  mounted.value = true
})
const header = computed(() => tourney.value && {
  title: name.value,
  imageUrl: mounted.value ? uhcLogoUrl(supabaseUrl, `logo/${tourney.value.code}`) : undefined,
  status: '已結束 · Ended'
})

const facts = computed(() => {
  const t = tourney.value
  if (!t) return []
  return [
    { label: '時程 · Duration', value: uhcDate(t) },
    { label: '狀態 · Status', value: '已結束 · Ended' },
    { label: '主辦方 · Organizer', value: uhcOrganiser(t.series_id) },
    { label: '遊戲版本 · Version', value: t.mc_version ?? '' },
    { label: '玩家人數 · Players', value: t.player_count ?? '' },
    { label: '隊伍形式 · Format', value: t.team_format ?? '' },
    // wrap-anywhere: a name without spaces must not widen the phone grid
    { label: '標誌設計 · Logo', value: t.logo_credit ?? '', class: 'wrap-anywhere' }
  ].filter(f => f.value)
})

const hasInfo = computed(() => {
  const t = tourney.value
  return !!t && [t.rules.length, t.terrain, t.map_size, t.content_md, t.poll].some(Boolean)
})

const TABS = computed(() => [
  { label: '參賽隊伍 · Teams', slot: 'teams', hidden: !tourney.value?.teams.length },
  { label: '賽事結果 · Result', slot: 'result', hidden: !tourney.value?.teams.length },
  { label: '玩家數據 · Player Stats', slot: 'stats', hidden: !tourney.value?.awards.length },
  { label: '比賽影片 · VODs', slot: 'vods', hidden: !tourney.value?.videos.length }
])

// One round switch for the teams and result tabs
const rounds = computed(() => [...new Set(tourney.value?.teams.map(t => t.round))].sort((a, b) => a - b))
const picked = ref<number>()
const round = computed({ get: () => picked.value ?? rounds.value[0] ?? 1, set: n => picked.value = n })
const roundTeams = computed(() => tourney.value?.teams.filter(t => t.round === round.value) ?? [])
const noWinner = computed(() => !!tourney.value?.teams.every(t => t.placement === null))

const videos = computed(() => (tourney.value?.videos ?? []).map((v, i) => {
  const id = v.url.match(/(?:v=|youtu\.be\/)([\w-]{11})/)?.[1]
  return { id: String(i), url: v.url, title: v.title || '比賽影片', duration: '', date: '', thumbnail: id ? `https://i.ytimg.com/vi/${id}/mqdefault.jpg` : '' }
}))

const pageTitle = computed(() => (name.value ? `${name.value} · Minecraft UHC` : 'Minecraft UHC'))
const pageDescription = computed(() => `查看 ${name.value || '超極限生存競賽'} 的參賽隊伍、賽事結果與比賽影片。`)

useSeoMeta({
  title: pageTitle,
  ogTitle: pageTitle,
  description: pageDescription,
  ogDescription: pageDescription,
  ogImage: SHARE_IMAGE_URL
})
// Unknown tournament: no card (the default stays).
useDiscordPageEmbed(() => tourney.value
  ? { title: pageTitle.value, description: pageDescription.value, image: SHARE_IMAGE_URL, label: '查看賽事', emoji: '🏆' }
  : null)
</script>

<template>
  <TournamentLayout
    :tournament="header"
    :pending="pending"
    :error="error"
    :game="GAME"
    :tabs="TABS"
    :facts="facts"
    :has-info="hasInfo"
    :avatar-text="tourney ? uhcInitials(tourney) : undefined"
  >
    <template #info>
      <UhcInfo
        v-if="tourney"
        :tournament="tourney"
      />
    </template>
    <template #teams>
      <UhcRoundSwitch
        v-model="round"
        :rounds="rounds"
      />
      <UhcTeams :teams="roundTeams" />
    </template>
    <template #result>
      <UhcRoundSwitch
        v-model="round"
        :rounds="rounds"
      />
      <UhcResult
        :teams="roundTeams"
        :no-winner="noWinner"
      />
    </template>
    <template #stats>
      <UhcAwards :awards="tourney?.awards ?? []" />
    </template>
    <template #vods>
      <TournamentVods :archives="videos" />
    </template>
  </TournamentLayout>
</template>
