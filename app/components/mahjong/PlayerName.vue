<script setup lang="ts">
// A Mahjong player's name: a link to their profile (Mahjong tab) when they are linked to a Discord member, plain text otherwise.
// Inherits the surrounding text style; only hover/focus add an underline.
const props = defineProps<{ name?: string | null, discordId?: string | null }>()
const to = computed(() => mahjongProfileLink(props.discordId))
</script>

<template>
  <NuxtLink
    v-if="to"
    :to="to"
    class="hover:text-primary hover:underline focus-visible:underline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary"
  >
    <slot>{{ name }}</slot>
  </NuxtLink>
  <span v-else><slot>{{ name }}</slot></span>
</template>
