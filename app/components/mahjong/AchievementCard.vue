<script setup lang="ts">
import type { Achievement } from '~/types/mahjong'

defineProps<{ achievement: Achievement }>()
// 載入失敗就退回預設獎盃
const failed = ref(false)
</script>

<template>
  <div class="flex items-center gap-3 p-3 rounded-lg bg-gray-50 dark:bg-accented border border-gray-100 dark:border-default">
    <div class="w-10 h-10 shrink-0 rounded-lg flex items-center justify-center bg-secondary/10">
      <img
        v-if="achievement.iconUrl && !failed"
        :src="achievement.iconUrl"
        loading="lazy"
        decoding="async"
        :alt="achievement.title"
        class="w-8 h-8 object-contain"
        @error="failed = true"
      >
      <UIcon
        v-else
        name="i-lucide-trophy"
        class="w-5 h-5 text-secondary"
      />
    </div>
    <div class="min-w-0">
      <div
        class="text-sm font-bold text-gray-900 dark:text-white truncate"
        :title="achievement.title"
      >
        {{ achievement.title }}
      </div>
      <NuxtLink
        :to="`/games/mahjongsoul/tournaments/${achievement.tournamentId}`"
        class="block text-xs font-mono text-primary truncate hover:underline focus-visible:underline"
        :title="achievement.tournamentTitle"
      >{{ achievement.tournamentTitle }}</NuxtLink>
      <div class="text-xs font-mono text-muted">
        {{ achievement.date }}
      </div>
    </div>
  </div>
</template>
