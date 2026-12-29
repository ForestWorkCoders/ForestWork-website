<script setup lang="ts">
// An advancement's item icon. The caller sets the size. A file that fails to load becomes a neutral square.
const props = defineProps<{ src: string, earned: boolean }>()

const failed = ref(false)
watch(() => props.src, () => (failed.value = false))
</script>

<template>
  <span
    v-if="failed"
    class="relative rounded-sm bg-(--ui-border-accented)"
    aria-hidden="true"
  />
  <img
    v-else
    :src="src"
    alt=""
    loading="lazy"
    decoding="async"
    draggable="false"
    class="relative object-contain [image-rendering:pixelated]"
    :class="earned ? '' : 'opacity-50 grayscale'"
    @error="failed = true"
  >
</template>
