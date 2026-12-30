<script setup lang="ts">
// The heading of a section inside a tournament tab.
defineProps<{ icon?: string }>()
</script>

<template>
  <h2 class="flex items-center gap-2 text-xl font-bold text-gray-900 dark:text-white border-b border-gray-200 dark:border-default pb-2 mb-4">
    <UIcon
      v-if="icon"
      :name="icon"
      class="size-5 shrink-0"
      aria-hidden="true"
    />
    <slot />
  </h2>
</template>
