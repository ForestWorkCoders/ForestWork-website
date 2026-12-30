<script setup lang="ts">
// The teams of one round. A solo round is one open, full-width card with every player.
import type { UhcPlayer, UhcTeam } from '~/types/uhc'

const props = defineProps<{ teams: UhcTeam[] }>()

const solo = computed(() => uhcIsSolo(props.teams))
const withPerson = (players: UhcPlayer[]) => players.map(p => ({ ...p, person: uhcPerson(p) }))
const cards = computed(() => solo.value
  ? [{ id: `solo-${props.teams[0]?.round}`, name: '參賽選手 · Players', colour: 'var(--color-forest-700)', startOpen: true, players: withPerson(props.teams.flatMap(t => t.players)) }]
  : props.teams.map(t => ({ id: t.id, name: uhcTeamLabel(t), colour: uhcTeamColour(t), startOpen: false, players: withPerson(t.players) })))

// Cards the reader has clicked: each is the opposite of how it starts
const clicked = ref(new Set<string>())
const toggle = (id: string) => {
  if (!clicked.value.delete(id)) clicked.value.add(id)
}

const BADGE_TONE = { captain: 'amber', spy: 'slate', player: 'blue' } as const
const badge = (p: UhcPlayer) => p.role ?? 'player'
const alias = (p: UhcPlayer) => (p.played_as === p.name ? null : p.played_as)
</script>

<template>
  <div
    class="grid grid-cols-1 gap-6 items-start"
    :class="{ 'md:grid-cols-2 lg:grid-cols-3': !solo }"
  >
    <!-- The cards are h3: without this they skip a level under the page's h1 -->
    <h2 class="sr-only">
      參賽隊伍 · Teams
    </h2>
    <TournamentTeamCard
      v-for="card in cards"
      :key="card.id"
      :name="card.name"
      :colour="card.colour"
      :open="card.startOpen !== clicked.has(card.id)"
      announce
      @toggle="toggle(card.id)"
    >
      <div
        class="p-4 sm:p-6 grid grid-cols-1 gap-3"
        :class="{ 'md:grid-cols-2 lg:grid-cols-3 md:gap-x-5': solo }"
      >
        <TournamentPlayerRow
          v-for="player in card.players"
          :key="player.player_uuid"
          :badge="badge(player)"
          :tone="BADGE_TONE[badge(player)]"
          :avatar="player.person.avatar"
          :name="player.name"
          :alias="alias(player)"
          :to="player.person.to"
          :badge-class="solo ? 'max-sm:hidden' : undefined"
        >
          <template #picture>
            <TournamentPicture
              :src="player.person.avatar"
              :fallback="player.person.fallback"
              alt=""
              class="size-8 shrink-0 rounded [image-rendering:pixelated]"
            />
          </template>
        </TournamentPlayerRow>
      </div>
    </TournamentTeamCard>
  </div>
</template>
