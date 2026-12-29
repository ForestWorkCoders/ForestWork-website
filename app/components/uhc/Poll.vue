<script setup lang="ts">
// The closed mode vote held before a tournament. A bar's width is its share of all votes.
import type { UhcPoll } from '~/types/uhc'

const props = defineProps<{ poll: UhcPoll }>()

const total = computed(() => props.poll.options.reduce((n, o) => n + o.votes, 0))
const share = (votes: number) => (total.value ? votes / total.value * 100 : 0)
</script>

<template>
  <section>
    <h2 class="text-xl font-bold mb-4">
      模式投票 · Mode Poll
    </h2>
    <div class="max-w-2xl border border-gray-200 dark:border-default rounded-xl p-4 sm:p-5 bg-default">
      <p class="font-bold text-lg">
        {{ poll.question }}
      </p>
      <p
        v-if="poll.intro"
        class="text-sm text-toned"
      >
        {{ poll.intro }}
      </p>
      <p
        v-if="poll.max_choices"
        class="text-xs text-toned"
      >
        最多複選 {{ poll.max_choices }} 個 · Select up to {{ poll.max_choices }}
      </p>
      <ul class="grid gap-2 my-4">
        <li
          v-for="option in poll.options"
          :key="option.label"
          class="relative overflow-hidden flex items-center gap-3 px-3 sm:px-4 py-3 rounded-lg border bg-elevated"
          :class="option.won ? 'border-primary' : 'border-gray-200 dark:border-default'"
        >
          <span
            class="absolute inset-y-0 left-0"
            :class="option.won ? 'bg-primary/20' : 'bg-slate-500/15'"
            :style="{ width: `${share(option.votes)}%` }"
            aria-hidden="true"
          />
          <div class="relative flex-1 min-w-0 break-words">
            <b>{{ option.label }}</b>
            <span
              v-if="option.text"
              class="block text-[0.8125rem] leading-normal text-toned"
            >{{ option.text }}</span>
          </div>
          <span
            v-if="option.won"
            class="relative inline-flex text-primary"
            role="img"
            aria-label="入選 · Chosen"
          >
            <UIcon
              name="i-lucide-circle-check"
              class="size-5"
            />
          </span>
          <span class="relative text-right whitespace-nowrap text-[0.8125rem]">
            <b class="block text-[0.9375rem]">{{ Math.round(share(option.votes)) }}%</b>
            {{ option.votes }} 票
          </span>
        </li>
      </ul>
      <p class="text-xs text-toned">
        {{ total }} 票 · 投票已結束 Poll closed{{ poll.posted_on ? ` · ${poll.posted_on}` : '' }}
      </p>
    </div>
  </section>
</template>
