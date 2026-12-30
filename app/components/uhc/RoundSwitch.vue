<script setup lang="ts">
// 第一回合 / 第二回合 ... ; nothing when there is one round. Shared by the teams and result tabs.
defineProps<{ rounds: number[] }>()
const round = defineModel<number>({ required: true })
</script>

<template>
  <div
    v-if="rounds.length > 1"
    class="flex justify-center mb-8"
  >
    <div class="inline-flex flex-wrap justify-center bg-gray-200/50 dark:bg-accented p-1 rounded-xl border border-gray-200 dark:border-default">
      <button
        v-for="n in rounds"
        :key="n"
        type="button"
        :aria-pressed="n === round"
        class="px-4 sm:px-6 py-2 rounded-lg text-sm font-bold"
        :class="n === round ? 'bg-white dark:bg-elevated text-primary shadow-sm' : 'text-toned'"
        @click="round = n"
      >
        第{{ '一二三四五六七八九'[n - 1] ?? n }}回合
      </button>
    </div>
  </div>
</template>
