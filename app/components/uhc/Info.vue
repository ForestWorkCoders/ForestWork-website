<script setup lang="ts">
// Banner, title, special rules, mode poll and the story, each shown when the tournament has it.
import type { UhcTournament } from '~/types/uhc'

const props = defineProps<{ tournament: UhcTournament }>()

const md = useMarkdown()
const subtitle = computed(() => {
  const t = props.tournament
  return [t.mc_version, t.terrain, t.map_size, t.team_format].filter(Boolean).join(' · ')
})

const CELL = 'px-3 sm:px-4 py-3 border-b border-default align-top break-words'
</script>

<template>
  <div class="px-4 sm:px-6 py-4 space-y-8 text-gray-900 dark:text-gray-100">
    <TournamentPanorama
      v-if="tournament.banner && tournament.banner_360"
      :key="tournament.banner"
      :src="tournament.banner"
      :label="`${tournament.theme || tournament.title} · 360° 全景 panorama`"
    />
    <TournamentPicture
      v-else-if="tournament.banner"
      :src="tournament.banner"
      alt=""
      class="w-full aspect-[1400/520] object-cover object-center rounded-xl"
    />

    <div class="text-center">
      <h2 class="text-2xl sm:text-3xl font-bold wrap-anywhere">
        {{ tournament.theme || tournament.title }}
      </h2>
      <p
        v-if="subtitle"
        class="mt-1 font-semibold text-toned"
      >
        {{ subtitle }}
      </p>
    </div>

    <section v-if="tournament.rules.length">
      <TournamentSectionTitle>特殊規則 · Special Rules</TournamentSectionTitle>
      <div class="overflow-x-auto">
        <table class="w-full text-sm text-left border-separate border-spacing-0">
          <thead class="bg-elevated dark:bg-accented">
            <tr>
              <th :class="CELL">
                特殊規則
              </th>
              <th :class="CELL">
                註解
              </th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="rule in tournament.rules"
              :key="rule.name"
            >
              <td :class="[CELL, 'font-bold']">
                {{ rule.name }}
              </td>
              <!-- useMarkdown sanitises -->
              <td
                :class="[CELL, '[&_a]:text-primary [&_a]:underline [&_p+p]:mt-2']"
                v-html="md.render(rule.note)"
              />
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <UhcPoll
      v-if="tournament.poll"
      :poll="tournament.poll"
    />

    <section v-if="tournament.content_md">
      <TournamentSectionTitle>故事 · Story</TournamentSectionTitle>
      <TournamentInfo
        :markdown="tournament.content_md"
        :headings-under="2"
      />
    </section>
  </div>
</template>
