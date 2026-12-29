<script setup lang="ts">
// The Minecraft tab: account switch, 3D skin, then one section per kind of data. Mounted by the profile page on first open.
import type { MinecraftAccount } from '~/types/minecraft'
import { ProfileMinecraftSmp } from '#components'

const props = defineProps<{ memberId: string, active: boolean }>()

const { data, status, error, refresh } = useFetch<{ accounts: MinecraftAccount[] }>(
  () => `/api/members/${encodeURIComponent(props.memberId)}/minecraft`,
  { lazy: true }
)

// The server orders the accounts by play time: the first one is the default
const accounts = computed(() => (error.value ? [] : data.value?.accounts ?? []))
const picked = ref<string | null>(null)
const account = computed(() => accounts.value.find(a => a.uuid === picked.value) ?? accounts.value[0])
watch(() => props.memberId, () => {
  picked.value = null
  data.value = undefined // the previous member's accounts must not show while the new ones load
})

// A section shows only when the account has its data; a new kind (UHC) is one more entry here
const sections = computed(() => [
  { key: 'smp', component: ProfileMinecraftSmp, props: { memberId: props.memberId, uuid: account.value?.uuid ?? '', seasons: account.value?.smp ?? [] }, shown: !!account.value?.smp.length }
].filter(s => s.shown))
</script>

<template>
  <div
    class="space-y-6"
    data-testid="minecraft-tab"
  >
    <div
      v-if="error"
      class="flex flex-wrap items-center gap-3 text-sm"
      role="alert"
      data-testid="minecraft-error"
    >
      <UIcon
        name="i-lucide-triangle-alert"
        class="size-4 text-error"
      />
      <span>無法載入 Minecraft 資料 · Could not load the Minecraft data</span>
      <UButton
        size="xs"
        color="neutral"
        variant="soft"
        label="重試 · Retry"
        data-testid="minecraft-retry"
        @click="() => refresh()"
      />
    </div>

    <div
      v-else-if="status === 'pending' && !data"
      class="space-y-6"
      aria-busy="true"
      data-testid="minecraft-skeleton"
    >
      <USkeleton class="h-96 w-full rounded-xl" />
      <USkeleton class="h-64 w-full rounded-xl" />
    </div>

    <p
      v-else-if="!account"
      class="py-4 text-center text-sm text-muted"
    >
      尚無 Minecraft 紀錄 · No Minecraft records yet
    </p>

    <template v-else>
      <UCard :ui="{ root: 'rounded-xl shadow-sm' }">
        <div class="flex flex-col items-center gap-3">
          <div
            v-if="accounts.length > 1"
            role="group"
            aria-label="帳號 · Account"
            class="flex flex-wrap justify-center gap-1"
            data-testid="minecraft-account-switch"
          >
            <UButton
              v-for="a in accounts"
              :key="a.uuid"
              size="sm"
              :color="a.uuid === account.uuid ? 'primary' : 'neutral'"
              :variant="a.uuid === account.uuid ? 'solid' : 'soft'"
              :label="a.name"
              class="font-mono max-sm:min-h-11"
              :aria-pressed="a.uuid === account.uuid"
              @click="picked = a.uuid"
            />
          </div>
          <h2
            class="max-w-full break-all font-mono text-lg font-bold"
            data-testid="minecraft-name"
          >
            {{ account.name }}
          </h2>
          <ProfileMinecraftSkin
            :uuid="account.uuid"
            :name="account.name"
            :cape="account.cape"
            :active="active"
          />
        </div>
      </UCard>

      <component
        :is="s.component"
        v-for="s in sections"
        :key="`${account.uuid}-${s.key}`"
        v-bind="s.props"
      />
    </template>

    <footer
      class="space-y-1 text-xs text-muted"
      data-testid="minecraft-footer"
    >
      <p lang="en">
        NOT AN OFFICIAL MINECRAFT SERVICE. NOT APPROVED BY OR ASSOCIATED WITH MOJANG OR MICROSOFT
      </p>
      <p>進度資料包 · Advancements: BlazeandCave's Advancements Pack by Cavinator1</p>
      <p>繁體中文 · Traditional Chinese: TorchGod</p>
      <p>圖示 · Icons: ccvaults</p>
    </footer>
  </div>
</template>
