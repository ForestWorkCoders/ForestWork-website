<script setup lang="ts">
// Owner-only Steam key list. Mounted by the profile page only after the owner opens the keys tab.
// Keys are never logged and never leave this component except to the clipboard and the Steam link.
interface OwnKey {
  game_name: string
  steam_app_id: number | null
  steam_key: string
  sent_at: string | null
  redeemed_at: string | null
}

const keys = ref<OwnKey[]>([])
const loading = ref(true)
const errorText = ref('')
const copiedKey = ref<string | null>(null)
const failedCapsules = ref(new Set<number>())
let copyTimer: ReturnType<typeof setTimeout> | undefined

const dateFormat = new Intl.DateTimeFormat('zh-Hant-TW', { dateStyle: 'medium', timeZone: 'UTC' })
const date = (iso: string | null) => (iso && !Number.isNaN(Date.parse(iso)) ? dateFormat.format(new Date(iso)) : null)
/** Steam's picture of the game; the default one without an app id or once Steam's failed to load */
const capsule = (appId: number | null) => appId === null || failedCapsules.value.has(appId)
  ? '/images/profile/default-steam-capsule.svg'
  : `https://shared.cloudflare.steamstatic.com/store_item_assets/steam/apps/${appId}/capsule_231x87.jpg`
const redeemUrl = (key: string) => `https://store.steampowered.com/account/registerkey?key=${encodeURIComponent(key)}`

async function load() {
  loading.value = true
  errorText.value = ''
  try {
    keys.value = await $fetch<OwnKey[]>('/api/members/me/keys')
  } catch (err) {
    const status = (err as { statusCode?: number }).statusCode
    errorText.value = status === 401 ? '請重新登入 · Please sign in again' : '無法載入金鑰 · Could not load your keys'
  } finally {
    loading.value = false
  }
}

async function copy(key: string) {
  let ok = true
  try {
    await navigator.clipboard.writeText(key)
  } catch {
    // Older browsers and non-secure contexts: select a hidden textarea and copy that
    const box = document.createElement('textarea')
    box.value = key
    box.setAttribute('readonly', '')
    box.style.position = 'fixed'
    box.style.opacity = '0'
    document.body.appendChild(box)
    box.select()
    ok = document.execCommand('copy')
    box.remove()
  }
  if (!ok) return
  copiedKey.value = key
  clearTimeout(copyTimer)
  copyTimer = setTimeout(() => (copiedKey.value = null), 2000)
}

onMounted(load)
onBeforeUnmount(() => clearTimeout(copyTimer))
</script>

<template>
  <div class="space-y-4">
    <div
      class="sr-only"
      aria-live="polite"
    >
      {{ copiedKey ? '已複製 · Copied' : '' }}
    </div>

    <div
      v-if="loading"
      class="space-y-4"
      aria-busy="true"
    >
      <USkeleton
        v-for="n in 2"
        :key="n"
        class="h-44 w-full rounded-xl"
      />
    </div>

    <UAlert
      v-else-if="errorText"
      color="error"
      variant="subtle"
      icon="i-lucide-triangle-alert"
      :title="errorText"
      :actions="[{ label: '重試 · Retry', color: 'neutral', variant: 'outline', onClick: load }]"
    />

    <UCard
      v-else-if="!keys.length"
      :ui="{ root: 'rounded-xl shadow-sm', body: 'flex flex-col items-center gap-3 py-10 text-center' }"
    >
      <UIcon
        name="i-lucide-key-round"
        class="size-8 text-muted"
      />
      <p class="text-base font-bold">
        還沒有金鑰 · No keys yet
      </p>
      <p class="text-sm text-muted">
        在活動中贏得的遊戲金鑰會出現在這裡。
      </p>
    </UCard>

    <template v-else>
      <UCard
        v-for="k in keys"
        :key="k.steam_key"
        :ui="{ root: 'rounded-xl shadow-sm', body: 'space-y-3' }"
      >
        <div class="flex items-center gap-3">
          <img
            :src="capsule(k.steam_app_id)"
            width="116"
            height="44"
            loading="lazy"
            alt=""
            class="h-11 w-[116px] shrink-0 rounded-lg border border-default object-cover"
            @error="k.steam_app_id !== null && failedCapsules.add(k.steam_app_id)"
          >
          <h3 class="min-w-0 break-words text-lg font-bold">
            {{ k.game_name }}
          </h3>
        </div>

        <p class="select-all break-all rounded-lg border border-default bg-elevated p-3 font-mono text-sm">
          {{ k.steam_key }}
        </p>

        <div class="flex flex-col gap-2 sm:flex-row">
          <UButton
            size="md"
            color="neutral"
            variant="outline"
            class="min-h-11 justify-center"
            :icon="copiedKey === k.steam_key ? 'i-lucide-check' : 'i-lucide-copy'"
            :label="copiedKey === k.steam_key ? '已複製 · Copied' : '複製 · Copy'"
            @click="copy(k.steam_key)"
          />
          <UButton
            size="md"
            class="min-h-11 justify-center"
            icon="i-lucide-external-link"
            label="在 Steam 兌換 · Redeem on Steam"
            :to="redeemUrl(k.steam_key)"
            target="_blank"
            rel="noopener noreferrer"
          />
        </div>

        <dl class="flex flex-wrap gap-x-6 gap-y-1 text-xs text-muted">
          <div
            v-if="date(k.sent_at)"
            class="flex gap-2"
          >
            <dt class="font-semibold">
              獲得 · Won
            </dt>
            <dd class="font-mono">
              {{ date(k.sent_at) }}
            </dd>
          </div>
          <div class="flex gap-2">
            <dt class="font-semibold">
              已兌換 · Redeemed
            </dt>
            <dd :class="{ 'font-mono': date(k.redeemed_at) }">
              {{ date(k.redeemed_at) ?? '尚未兌換' }}
            </dd>
          </div>
        </dl>
      </UCard>
    </template>
  </div>
</template>
