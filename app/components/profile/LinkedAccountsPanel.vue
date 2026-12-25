<script setup lang="ts">
// Owner-only panel: link, show/hide and unlink Twitch / YouTube accounts. Lives in the owner's "Linked accounts" tab on the profile page.
// Links come from the member's Discord connections (login with ?link=1); the id of an account never reaches the browser.
interface OwnLink {
  provider: 'twitch' | 'youtube'
  name: string
  show_on_profile: boolean
  linked_at: string
}

const PROVIDERS = [
  { id: 'twitch', label: 'Twitch', icon: 'i-simple-icons-twitch' },
  { id: 'youtube', label: 'YouTube', icon: 'i-simple-icons-youtube' }
] as const

const route = useRoute()
const links = ref<OwnLink[]>([])
const loading = ref(true)
const busy = ref<string | null>(null)
const errorText = ref('')

// Nuxt UI's subtle alert text is the 500 shade (2.1:1 on its tint for success/warning, 4.2:1 for error in light mode): darken it in light mode, keep the dark-mode default
const ALERT_TEXT = {
  error: 'text-error-800 dark:text-error',
  warning: 'text-warning-800 dark:text-warning',
  success: 'text-success-800 dark:text-success',
  neutral: ''
}

const linkOf = (provider: string) => links.value.find(l => l.provider === provider)
const loginUrl = (refresh = false) => `/api/auth/discord/login?link=1${refresh ? '&refresh=1' : ''}&redirect=${encodeURIComponent(`${route.path}?tab=links`)}`

// The callback comes back with ?linked=… / ?link=…; the page reads the flags once, clears them from the URL and passes the result in
const props = defineProps<{ flags?: { linked?: string, link?: string } }>()
const status = computed(() => {
  const { linked, link } = props.flags ?? {}
  if (link === 'error') return { color: 'error' as const, text: '無法讀取 Discord 連結的帳號 · Could not read your linked accounts from Discord. Try again.' }
  if (link === 'noprofile') return { color: 'warning' as const, text: '你的成員檔案尚未建立 · Your member profile isn\'t set up yet. Try again after the next sync.' }
  if (link === 'taken') return { color: 'warning' as const, text: '該帳號已連結到其他成員 · That account is already linked to another member.' }
  if (linked === 'none') return { color: 'neutral' as const, text: '沒有找到已驗證的 Twitch 或 YouTube 帳號 · No verified Twitch or YouTube account found on Discord.' }
  if (linked) return { color: 'success' as const, text: `已連結 · Linked: ${linked.split(',').join(', ')}` }
  return null
})

async function load() {
  loading.value = true
  errorText.value = ''
  try {
    links.value = await $fetch<OwnLink[]>('/api/members/linked-accounts')
  } catch (err) {
    errorText.value = (err as { statusCode?: number }).statusCode === 401 ? '請重新登入 · Please sign in again' : '無法載入 · Could not load your linked accounts'
  } finally {
    loading.value = false
  }
}

async function change(provider: string, request: () => Promise<unknown>) {
  busy.value = provider
  errorText.value = ''
  try {
    await request()
    await load()
  } catch {
    errorText.value = '操作失敗，請稍後再試 · That did not work, try again'
  } finally {
    busy.value = null
  }
}

const toggle = (provider: string, show: boolean) =>
  change(provider, () => $fetch(`/api/members/linked-accounts/${provider}`, { method: 'PATCH', body: { show_on_profile: show } }))
const unlink = (provider: string) =>
  change(provider, () => $fetch(`/api/members/linked-accounts/${provider}`, { method: 'DELETE' }))

onMounted(load)
</script>

<template>
  <UCard
    as="section"
    :ui="{ root: 'rounded-xl shadow-sm', body: 'space-y-4' }"
    aria-labelledby="linked-accounts-title"
    data-testid="linked-accounts"
  >
    <template #header>
      <h2
        id="linked-accounts-title"
        class="text-lg font-bold"
      >
        連結帳號 · Linked accounts
      </h2>
    </template>

    <p class="text-sm text-muted">
      ForestWork 會從 Discord 讀取你連結的 Twitch 與 YouTube · Read from your Discord connections. Hidden ones stay private unless you turn on Show on profile.
    </p>

    <p
      class="text-sm text-muted"
      data-testid="twitch-watch-notice"
    >
      連結 Twitch 後，在合作實況主開台時待在其聊天室可獲得林間幣（每天最多 15）；我們只讀取聊天室的在線名單，不讀取訊息 · With Twitch linked, being in a live partner's chat earns 林間幣 (up to 15 a day). We only read who is connected, never the messages.
    </p>

    <div
      role="status"
      aria-live="polite"
    >
      <UAlert
        v-if="status"
        :color="status.color"
        variant="subtle"
        :class="ALERT_TEXT[status.color]"
        :title="status.text"
      />
    </div>

    <UAlert
      v-if="errorText"
      color="error"
      variant="subtle"
      icon="i-lucide-triangle-alert"
      :title="errorText"
    />

    <USkeleton
      v-if="loading"
      class="h-24 w-full rounded-xl"
      aria-busy="true"
    />

    <ul
      v-else
      class="space-y-3"
    >
      <li
        v-for="p in PROVIDERS"
        :key="p.id"
        class="flex flex-wrap items-center gap-3 rounded-xl border border-default p-3"
        :data-testid="`linked-${p.id}`"
      >
        <UIcon
          :name="p.icon"
          class="size-5 shrink-0"
        />
        <div class="min-w-0 flex-1">
          <p class="font-semibold">
            {{ p.label }}
          </p>
          <p class="break-words text-sm text-muted">
            {{ linkOf(p.id)?.name ?? '尚未連結 · Not linked' }}
          </p>
        </div>

        <template v-if="linkOf(p.id)">
          <div class="flex min-h-11 items-center">
            <USwitch
              :model-value="linkOf(p.id)!.show_on_profile"
              :disabled="busy === p.id"
              label="顯示在個人檔案 · Show on profile"
              :aria-label="`${p.label}: 顯示在個人檔案 · Show on profile`"
              @update:model-value="toggle(p.id, $event)"
            />
          </div>
          <UButton
            color="neutral"
            variant="outline"
            class="min-h-11"
            :loading="busy === p.id"
            :aria-label="`${p.label}: 解除連結 · Unlink`"
            label="解除連結 · Unlink"
            @click="unlink(p.id)"
          />
        </template>
        <UButton
          v-else
          class="min-h-11"
          :to="loginUrl()"
          external
          :aria-label="`${p.label}: 連結 · Link`"
          label="連結 · Link"
        />
      </li>
    </ul>

    <UButton
      color="neutral"
      variant="subtle"
      icon="i-lucide-refresh-cw"
      class="min-h-11"
      :to="loginUrl(true)"
      external
      label="重新整理 · Refresh"
    />
  </UCard>
</template>
