<script setup lang="ts">
// A stored title with its struck words as <s>. One element per run, filled by v-text: no template space lands between them.
import { titleRuns } from '~/utils/advancements'

defineProps<{ title: string }>()
</script>

<template>
  <template
    v-for="(run, i) in titleRuns(title)"
    :key="i"
  >
    <s
      v-if="run.struck"
      v-text="run.text"
    />
    <span
      v-else
      v-text="run.text"
    />
  </template>
</template>
