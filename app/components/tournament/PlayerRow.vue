<script setup lang="ts">
// One player of a team card: role badge, picture, name. Used by the PB2 and UHC team tabs.
const TONES = {
  amber: 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-400 border border-amber-200 dark:border-amber-800',
  blue: 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400',
  slate: 'bg-gray-100 text-gray-700 dark:bg-accented dark:text-gray-400',
  red: 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400'
}

defineProps<{
  badge: string
  tone: keyof typeof TONES
  avatar: string
  name: string
  /** Muted text after the name */
  alias?: string | null
  /** Struck through */
  inactive?: boolean
}>()
</script>

<template>
  <div class="flex items-center gap-4 hover:bg-white dark:hover:bg-accented p-2 -mx-2 rounded-lg transition-colors border border-transparent hover:border-gray-200 dark:hover:border-default">
    <span
      class="w-24 shrink-0 text-center text-xs font-extrabold tracking-widest uppercase py-1.5 rounded shadow-sm"
      :class="TONES[tone]"
    >
      {{ badge }}
    </span>

    <div class="flex items-center gap-3 flex-1 min-w-0">
      <UAvatar
        :src="avatar"
        loading="lazy"
        :alt="name"
        size="sm"
      />
      <span
        class="text-sm font-bold text-gray-700 dark:text-gray-200 truncate"
        :class="{ 'line-through opacity-50': inactive }"
      >
        {{ name }}
        <span
          v-if="alias"
          class="text-muted font-normal"
        >{{ alias }}</span>
      </span>
    </div>
  </div>
</template>
