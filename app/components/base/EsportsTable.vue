<template>
  <div class="w-full">
    <UTable
      v-model:column-pinning="internalPinning"
      :columns="columns"
      :data="data"
      :loading="loading"
      :empty-state="emptyState"
      :meta="meta"
      class="w-full"
      :ui="{
        root: 'overflow-x-auto w-full relative',
        // 核心：w-full 必须写在最前面，大屏撑满 100%，小屏靠 minWidthClass 兜底
        base: ['w-full border-separate border-spacing-0', minWidthClass || 'min-w-[850px]'].join(' '),
        th: 'whitespace-nowrap px-4 py-3.5 font-bold tracking-wider text-muted bg-elevated',
        td: 'whitespace-nowrap px-4 py-3 text-gray-900 dark:text-gray-200 border-b border-gray-50 dark:border-default bg-white dark:bg-default'
      }"
    >
      <template
        v-for="(_, slotName) in $slots"
        #[slotName]="slotProps"
      >
        <slot
          :name="slotName"
          v-bind="slotProps"
        />
      </template>
    </UTable>
  </div>
</template>

<script setup lang="ts" generic="T extends object">
import type { TableColumn } from '@nuxt/ui'
import { ref, watch } from 'vue'

const props = withDefaults(
  defineProps<{
    columns: TableColumn<T>[]
    data: T[]
    loading?: boolean
    emptyState?: { icon: string, label: string }
    minWidthClass?: string
    pinnedLeft?: string[]
    meta?: Record<string, unknown>
  }>(),
  {
    loading: false,
    pinnedLeft: () => []
  }
)

// 响应外部传入的左侧固定列定义
const internalPinning = ref({
  left: props.pinnedLeft,
  right: []
})

watch(
  () => props.pinnedLeft,
  (newPins) => {
    internalPinning.value = { left: newPins, right: [] }
  }
)
</script>
