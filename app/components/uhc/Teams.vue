<script setup lang="ts">
// The teams of one round. A solo round is one open card with every player.
import type { UhcPlayer, UhcTeam } from '~/types/uhc'

const props = defineProps<{ teams: UhcTeam[] }>()

const cards = computed(() => uhcIsSolo(props.teams)
  ? [{ id: `solo-${props.teams[0]?.round}`, name: '參賽選手 · Players', colour: 'var(--color-forest-700)', startOpen: true, players: props.teams.flatMap(t => t.players) }]
  : props.teams.map(t => ({ id: t.id, name: uhcTeamLabel(t), colour: uhcTeamColour(t), startOpen: false, players: t.players })))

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
  <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 items-start">
    <TournamentTeamCard
      v-for="card in cards"
      :key="card.id"
      :name="card.name"
      :colour="card.colour"
      :open="card.startOpen !== clicked.has(card.id)"
      announce
      @toggle="toggle(card.id)"
    >
      <div class="p-4 sm:p-6 flex flex-col gap-3">
        <TournamentPlayerRow
          v-for="player in card.players"
          :key="player.player_uuid"
          :badge="badge(player)"
          :tone="BADGE_TONE[badge(player)]"
          avatar="/images/404/default-avatar.webp"
          :name="player.name"
          :alias="alias(player)"
        />
      </div>
    </TournamentTeamCard>
  </div>
</template>
