<script setup lang="ts">
// A lazy picture that never shows as broken: the fallback, or nothing. Size and classes fall through to the <img>.
const props = defineProps<{ src: string, alt: string, fallback?: string }>()
const emit = defineEmits<{ fail: [] }>()

const img = useTemplateRef<HTMLImageElement>('img')
const failed = ref(false)
watch(() => props.src, () => {
  failed.value = false
})
const shown = computed(() => (failed.value ? props.fallback : props.src))
const fail = () => {
  failed.value = true
  emit('fail')
}
// An image that failed before hydration never fires @error
onMounted(() => {
  if (img.value?.complete && img.value.naturalWidth === 0) fail()
})
</script>

<template>
  <img
    v-if="shown"
    ref="img"
    :src="shown"
    :alt="alt"
    loading="lazy"
    @error="fail"
  >
</template>
