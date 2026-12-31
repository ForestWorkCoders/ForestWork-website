<script setup lang="ts">
const route = useRoute()
const supabaseUrl = useRuntimeConfig().public.supabase.url

const { data: tourney, pending, error } = await useFetch(`/api/uhc/tournaments/${route.params.id}`)
// The page answers with the API's status: 404 for an unknown tournament, not a 200 error page
if (error.value && import.meta.server) setResponseStatus(useRequestEvent()!, error.value.statusCode)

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
  return !!t && [t.banner, t.rules.length, t.terrain, t.map_size, t.map_seed, t.content_md, t.poll].some(Boolean)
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

// Result tab: the standings (their players looked up by team id) and the event timeline
const standings = computed(() => uhcStandings(roundTeams.value))
const teamPeople = computed(() => new Map(roundTeams.value.map(t => [t.id, t.players.map(uhcPerson)])))
const timeline = computed(() => uhcTimeline(tourney.value?.events ?? [], roundTeams.value, round.value))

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
    :not-found="error?.statusCode === 404"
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
      <p
        v-if="noWinner"
        class="mb-6 text-center font-bold text-toned"
      >
        本屆沒有勝者紀錄 · No winner recorded
      </p>
      <section>
        <TournamentSectionTitle>最終結果 · Final Result</TournamentSectionTitle>
        <!-- Phones: wider than the tab's padding, for the five columns -->
        <div class="-mx-5 sm:mx-0">
          <TournamentStandings
            :phase="standings.phase"
            :rows="standings.rows"
            min-width-class="min-w-0"
            compact
          >
            <template #entrant="{ row }">
              <TournamentPerson
                v-if="standings.phase.entrant === 'player'"
                :person="teamPeople.get(row.entrant.id!)![0]!"
                in-cell
                class="text-xs sm:text-sm whitespace-normal"
              />
              <div
                v-else
                class="text-xs sm:text-sm whitespace-normal"
              >
                <p class="font-bold break-words">
                  <span
                    class="inline-block size-3 rounded-full mr-2"
                    :style="{ backgroundColor: row.entrant.colour! }"
                    aria-hidden="true"
                  />{{ row.entrant.name }}
                </p>
                <div class="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs">
                  <TournamentPerson
                    v-for="(person, i) in teamPeople.get(row.entrant.id!)"
                    :key="i"
                    :person="person"
                    :size="20"
                    in-cell
                  />
                </div>
              </div>
            </template>
          </TournamentStandings>
        </div>
      </section>
      <section
        v-if="timeline.length"
        class="mt-9"
      >
        <TournamentSectionTitle>事件時間軸 · Event Timeline</TournamentSectionTitle>
        <TournamentTimeline :items="timeline" />
      </section>
    </template>
    <template #stats>
      <UhcAwards
        :awards="tourney?.awards ?? []"
        :card="tourney?.mvp_image"
      />
    </template>
    <template #vods>
      <TournamentVods :videos="tourney?.videos" />
    </template>
  </TournamentLayout>
</template>
