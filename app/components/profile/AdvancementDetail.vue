<script setup lang="ts">
// The selected advancement in words.
import type { AdvancementNode } from '~/types/minecraft'
import { FRAME_LABELS, iconUrl, plainTitle } from '~/utils/advancements'

const props = defineProps<{
  node: AdvancementNode
  iconBase: string
  /** ISO time the account earned it; undefined when it did not */
  earnedAt: string | undefined
  /** Players of the season */
  players: number
}>()

const earned = computed(() => !!props.earnedAt)
const title = computed(() => props.node.title_zh || props.node.title_en)
</script>

<template>
  <aside
    class="flex min-w-0 flex-col gap-3 break-words border-t border-default p-4 md:border-t-0 md:border-l md:p-5"
    aria-live="polite"
    data-testid="advancement-detail"
  >
    <ProfileAdvancementShape
      :frame="node.frame"
      :earned="earned"
      class="size-18"
    >
      <ProfileAdvancementIcon
        :src="iconUrl(iconBase, node.icon)"
        :earned="earned"
        class="size-11"
      />
    </ProfileAdvancementShape>
    <div>
      <h3 class="text-lg font-bold leading-tight">
        <ProfileAdvancementTitle :title="title" />
      </h3>
      <p
        v-if="node.title_en && plainTitle(node.title_en) !== plainTitle(title)"
        class="text-muted"
        lang="en"
      >
        <ProfileAdvancementTitle :title="node.title_en" />
      </p>
    </div>
    <div class="flex flex-wrap gap-1.5">
      <UBadge
        color="neutral"
        variant="outline"
        :label="FRAME_LABELS[node.frame]"
      />
      <UBadge
        :color="earned ? 'primary' : 'neutral'"
        :variant="earned ? 'solid' : 'soft'"
        :label="earned ? '已達成 · Earned' : '未達成 · Not earned'"
      />
      <UBadge
        v-if="node.hidden"
        color="neutral"
        variant="soft"
        label="Hidden · 隱藏"
      />
    </div>
    <p v-if="node.description_zh">
      {{ node.description_zh }}
    </p>
    <p
      v-if="node.description_en"
      class="text-muted"
      lang="en"
    >
      {{ node.description_en }}
    </p>
    <dl class="space-y-2 border-t border-default pt-3 text-sm">
      <div class="flex justify-between gap-3">
        <dt class="text-muted">
          達成日期 · Earned on
        </dt>
        <dd class="font-mono">
          {{ formatTaipeiDate(earnedAt) ?? '–' }}
        </dd>
      </div>
      <div class="flex justify-between gap-3">
        <dt class="text-muted">
          達成玩家 · Players
        </dt>
        <dd class="font-mono">
          {{ node.players }} / {{ players }}
        </dd>
      </div>
    </dl>
  </aside>
</template>
