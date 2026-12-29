<script setup lang="ts">
// One team as a card that opens. The default slot is the body. Used by the PB2 and UHC team tabs.
defineProps<{
  name: string
  colour?: string | null
  open: boolean
  /** No logo = no picture */
  logo?: string
  shortSign?: string | null
  /** Put aria-expanded on the header button */
  announce?: boolean
}>()
defineEmits<{ toggle: [] }>()
</script>

<template>
  <div class="bg-white dark:bg-elevated rounded-xl shadow-sm border border-gray-200 dark:border-default overflow-hidden">
    <button
      class="w-full text-left p-4 md:p-6 flex items-center justify-between hover:bg-gray-50 dark:hover:bg-accented transition-colors relative"
      :style="{ borderLeft: `4px solid ${colour || '#3b82f6'}` }"
      :aria-expanded="announce ? open : undefined"
      @click="$emit('toggle')"
    >
      <div class="flex items-center gap-4">
        <div
          class="absolute top-0 right-0 w-32 h-32 opacity-10 blur-2xl rounded-full"
          :style="{ backgroundColor: colour || 'transparent' }"
        />
        <UAvatar
          v-if="logo"
          :src="logo"
          alt=""
          size="lg"
          class="bg-white"
        />
        <div class="flex flex-col">
          <h3 class="text-lg md:text-xl font-extrabold text-gray-900 dark:text-white flex items-baseline gap-2">
            <span
              v-if="shortSign"
              class="text-sm font-bold text-muted"
            >[{{ shortSign }}]</span>
            {{ name }}
          </h3>
        </div>
      </div>

      <div class="p-2 text-muted flex-shrink-0">
        <UIcon
          name="i-lucide-chevron-down"
          class="w-6 h-6 transition-transform duration-300"
          :class="{ 'rotate-180': open }"
        />
      </div>
    </button>

    <div
      v-show="open"
      class="border-t border-gray-100 dark:border-default bg-gray-50/30 dark:bg-black/10"
    >
      <slot />
    </div>
  </div>
</template>
