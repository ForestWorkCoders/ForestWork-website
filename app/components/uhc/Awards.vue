<script setup lang="ts">
// One row per winner, grouped by award; the winners' picture card below.
import type { UhcAward } from '~/types/uhc'

const props = defineProps<{ awards: UhcAward[], card?: string | null }>()

const groups = computed(() => uhcAwardGroups(props.awards))
const hasDetails = computed(() => groups.value.some(g => g.winners.some(w => w.details)))
const cardFailed = ref(false)

const TH = 'text-xs sm:text-sm px-1.5 sm:px-4 py-3.5 font-bold text-muted bg-elevated border-b border-default'
const TD = 'px-1.5 sm:px-4 py-3 border-b border-default'
</script>

<template>
  <div class="space-y-9">
    <section>
      <TournamentSectionTitle>獎項 · Award</TournamentSectionTitle>
      <table class="w-full border-separate border-spacing-0 text-sm">
        <thead>
          <tr>
            <th :class="[TH, 'text-left']">
              獎項 · Award
            </th>
            <th :class="[TH, 'text-left']">
              玩家 · Player
            </th>
            <th
              v-if="hasDetails"
              :class="[TH, 'text-right']"
            >
              詳情 · Details
            </th>
          </tr>
        </thead>
        <tbody
          v-for="group in groups"
          :key="group.award"
        >
          <tr
            v-for="(winner, i) in group.winners"
            :key="i"
          >
            <th
              v-if="i === 0"
              scope="rowgroup"
              :rowspan="group.winners.length"
              :class="[TD, 'text-left']"
            >
              <span class="flex flex-col sm:flex-row items-start sm:items-center gap-1 sm:gap-3">
                <span class="flex size-8 sm:size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                  <UIcon
                    :name="group.icon"
                    class="size-5"
                    aria-hidden="true"
                  />
                </span>
                <span class="break-words">{{ group.label }}</span>
              </span>
            </th>
            <td :class="TD">
              <TournamentPerson
                :person="winner.person"
                in-cell
              />
            </td>
            <td
              v-if="hasDetails"
              :class="[TD, 'text-right font-extrabold tabular-nums break-words']"
            >
              {{ winner.details }}
            </td>
          </tr>
        </tbody>
      </table>
    </section>

    <section v-if="card && !cardFailed">
      <TournamentSectionTitle>玩家賀圖 · Player's Card</TournamentSectionTitle>
      <TournamentPicture
        :src="card"
        alt="玩家賀圖 · Player's Card"
        class="w-full rounded-xl"
        @fail="cardFailed = true"
      />
    </section>
  </div>
</template>
