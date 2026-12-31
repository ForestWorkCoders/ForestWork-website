<script setup lang="ts">
// Public member profile. Shown Twitch / YouTube links sit under the intro; the owner also gets a Linked accounts tab (LinkedAccountsPanel). The Mahjong tab shows for members with a linked Mahjong Soul account, the Cards tab for members who own cards, the Channels tab for creators with a channel to show, the Minecraft tab for members with server records; the keys tab only for the signed-in owner and loads lazily (KeysPanel).
import type { Channel } from '~/types/channel'
import type { Achievement } from '~/types/mahjong'

interface Profile {
  discord_id: string
  username: string
  global_name: string | null
  server_nick: string | null
  avatar_url: string
  banner_url: string | null
  account_created_at: string | null
  joined_at: string | null
  in_guild: boolean
  boost: { is_boosting: boolean, since: string | null, historical_months: number }
  wallet: { forest_coins: number, nitro_crystals: number }
  level: { level: number, xp: number, into_level: number, per_level: number }
  bond_status: string | null
  intro: string | null
  mahjong: { account_id: number, nickname: string | null, achievements: Achievement[] } | null
  cards_count: number
  /** Missing from an older API response */
  links?: { provider: 'twitch' | 'youtube', name: string, url: string }[]
  /** Missing from an older API response */
  channels?: Channel[]
  /** Missing from an older API response */
  has_minecraft?: boolean
}

const route = useRoute()
const id = computed(() => String(route.params.id))
const { user, isPending } = useAuth()

const { data: profile, error, status, refresh } = await useFetch<Profile>(() => `/api/members/${encodeURIComponent(id.value)}/profile`)
const notFound = computed(() => [400, 404].includes(error.value?.statusCode ?? 0))

const date = formatUtcDate

const title = computed(() => profile.value?.server_nick || profile.value?.global_name || profile.value?.username || '')
const subtitle = computed(() => {
  const p = profile.value
  return p?.server_nick && p.global_name && p.global_name !== p.server_nick ? p.global_name : null
})

// Banner: the member's own image, then the forest gradient when there is none or it fails to load
const bannerFailed = ref(false)
watch(id, () => (bannerFailed.value = false))

// Auth resolves in the browser after mount: never show the keys tab until it has, so SSR and hydration agree
const isOwner = computed(() => !isPending.value && !!user.value && String(user.value.id) === id.value)
// Edit dialog: focus goes back to the button that opened it
const editOpen = ref(false)
const editButton = ref<{ $el: HTMLElement } | null>(null)
watch(editOpen, (o) => {
  if (!o) nextTick(() => editButton.value?.$el.focus())
})
/** The claim button credited the old StreamElements coins: show the new balance without reloading the page */
function onClaimed(balance: number) {
  if (profile.value) profile.value = { ...profile.value, wallet: { ...profile.value.wallet, forest_coins: balance } }
}
function onSaved(texts: { bond_status: string | null, intro: string | null }) {
  if (profile.value) profile.value = { ...profile.value, ...texts }
}

// On a phone the bubble sits above the avatar, over the banner: give the banner room for long text (~16 chars a line)
const bondLength = computed(() => [...(profile.value?.bond_status ?? '')].length)
const bondMinHeight = computed(() => `${Math.ceil(bondLength.value / 16) * 1.4 + 9}rem`)
// From sm the bubble is wider (~22 chars a line) but the banner is still short up to ~900px: avatar overlap (5rem) + gap + bubble + margin
const bondMinHeightSm = computed(() => `${5 + 0.75 + Math.ceil(bondLength.value / 22) * 1.4 + 1.2 + 0.5}rem`)

const keysOpened = ref(false)
const linksOpened = ref(false)
const tabs = computed(() => [
  { label: '總覽 · Overview', value: 'overview', icon: 'i-lucide-layout-grid' },
  ...(profile.value?.mahjong ? [{ label: '雀魂 · Mahjong', value: 'mahjong', icon: 'i-lucide-trophy' }] : []),
  ...(profile.value?.cards_count ? [{ label: '卡片 · Cards', value: 'cards', icon: 'i-lucide-layers' }] : []),
  ...(profile.value?.channels?.length ? [{ label: '頻道 · Channels', value: 'channels', icon: 'i-lucide-tv' }] : []),
  ...(profile.value?.has_minecraft ? [{ label: 'Minecraft', value: 'minecraft', icon: 'i-lucide-box' }] : []),
  ...(isOwner.value ? [{ label: '連結 · Links', value: 'links', icon: 'i-lucide-link' }, { label: '我的金鑰 · My keys', value: 'keys', icon: 'i-lucide-key-round' }] : [])
])
// The tab named by ?tab= (a link from a player's name, back/forward, a shared URL); a tab that does not exist here means the Overview
const queryTab = () => String(tabs.value.find(t => t.value === route.query.tab)?.value ?? 'overview')
const tab = ref(queryTab())
// On a phone the tab row scrolls sideways: keep the active tab in view. Only the row's scrollLeft moves, never the page
const tabsRef = ref<{ $el: HTMLElement } | null>(null)
function showActiveTab() {
  const list = tabsRef.value?.$el.querySelector<HTMLElement>('[role="tablist"]')
  const active = list?.querySelector<HTMLElement>('[data-state="active"]')
  if (list && active) list.scrollLeft = active.offsetLeft - (list.clientWidth - active.offsetWidth) / 2
}
onMounted(showActiveTab)
watch([tab, () => tabs.value.length], showActiveTab, { flush: 'post' })
// The sanma stats (and the charts library behind them) load when the Mahjong tab is first opened, never before
const mahjongOpened = ref(tab.value === 'mahjong')
// The cards load the same way: nothing is fetched until the Cards tab is first opened
const cardsOpened = ref(tab.value === 'cards')
// And the Minecraft tab: its data and three.js wait for the first open
const minecraftOpened = ref(tab.value === 'minecraft')
// The URL follows the tab (replace: no history entry per click; other query params stay; the Overview has no param)
watch(tab, (t) => {
  const query = { ...route.query, tab: t === 'overview' ? undefined : t } // vue-router leaves out undefined
  if (route.query.tab !== query.tab) navigateTo({ query }, { replace: true })
  if (t === 'keys') keysOpened.value = true
  if (t === 'links') linksOpened.value = true
  if (t === 'mahjong') mahjongOpened.value = true
  if (t === 'cards') cardsOpened.value = true
  if (t === 'minecraft') minecraftOpened.value = true
})
watch(() => route.query.tab, () => (tab.value = queryTab()))
// Another member: charts load again only if the Mahjong tab is the one on screen
watch(id, () => {
  mahjongOpened.value = tab.value === 'mahjong'
  cardsOpened.value = tab.value === 'cards'
  minecraftOpened.value = tab.value === 'minecraft'
})
watch(isOwner, (owner) => {
  if (owner) return void (tab.value = queryTab()) // a reload on ?tab=keys: the tab exists only now
  tab.value = 'overview'
  keysOpened.value = false
  linksOpened.value = false
})
// After the Discord callback (?linked=… / ?link=…): read the flags once, then drop them from the URL so a reload does not repeat the message
const linkFlags = (() => {
  const one = (v: unknown) => (typeof v === 'string' ? v : undefined)
  const { linked, link } = route.query
  return one(linked) || one(link) ? { linked: one(linked), link: one(link) } : undefined
})()
onMounted(() => {
  if (!('linked' in route.query || 'link' in route.query)) return
  const query = { ...route.query }
  delete query.linked
  delete query.link
  void navigateTo({ query }, { replace: true })
})
// Never leave `tab` on a tab that no longer exists (another member's profile)
watch(profile, () => (tab.value = queryTab()))

const facts = computed(() => {
  const p = profile.value
  if (!p) return []
  const boost = p.boost.is_boosting
    ? { label: '伺服器加成 · Boosting', value: date(p.boost.since) ? `加成中 · ${date(p.boost.since)}` : '加成中' }
    : p.boost.historical_months > 0
      ? { label: '伺服器加成 · Boosting', value: `曾加成 ${p.boost.historical_months} 個月` }
      : null
  return [
    { label: 'Discord 帳號建立 · Account since', value: date(p.account_created_at) },
    { label: '加入伺服器 · Member since', value: date(p.joined_at) },
    boost
  ].filter(f => f?.value)
})

const timeline = computed(() => {
  const p = profile.value
  if (!p) return []
  const items = [
    { label: '建立 Discord 帳號 · Account created', iso: p.account_created_at },
    { label: '加入伺服器 · Joined the server', iso: p.joined_at },
    { label: '開始加成 · Started boosting', iso: p.boost.is_boosting ? p.boost.since : null }
  ].filter(i => date(i.iso))
  return items.sort((a, b) => Date.parse(a.iso!) - Date.parse(b.iso!))
})

useSeoMeta({
  title: () => (profile.value ? `${title.value} · 林間小鎮` : '成員檔案 · 林間小鎮'),
  robots: 'noindex, nofollow'
})

const cardUi = { root: 'rounded-xl shadow-sm' }

// Bar fill 0..100%; a member with no XP gets an empty track
const levelPct = computed(() => {
  const l = profile.value?.level
  return l && l.per_level > 0 ? Math.min(100, Math.max(0, (l.into_level / l.per_level) * 100)) : 0
})
</script>

<template>
  <UContainer class="py-8">
    <!-- Loading: same shape as the page -->
    <div
      v-if="status === 'pending' && !profile"
      class="space-y-6"
      aria-busy="true"
    >
      <USkeleton class="aspect-[16/7] w-full rounded-xl sm:aspect-[3/1]" />
      <div class="-mt-14 flex items-end gap-4 px-4 sm:-mt-16">
        <USkeleton class="size-24 shrink-0 rounded-full ring-4 ring-(--ui-bg) sm:size-28" />
        <div class="flex-1 space-y-2 pb-2">
          <USkeleton class="h-7 w-2/3" />
          <USkeleton class="h-5 w-1/3" />
        </div>
      </div>
      <USkeleton class="h-10 w-full rounded-xl" />
      <USkeleton class="h-40 w-full rounded-xl" />
    </div>

    <!-- Not found / bad id -->
    <div
      v-else-if="notFound"
      class="mx-auto flex max-w-md flex-col items-center gap-4 py-24 text-center"
    >
      <UIcon
        name="i-lucide-user-round-x"
        class="size-12 text-muted"
      />
      <h1 class="text-2xl font-extrabold">
        找不到這位成員 · Member not found
      </h1>
      <p class="text-sm text-muted">
        這個檔案不存在，或連結有誤。
      </p>
      <UButton
        to="/"
        icon="i-lucide-house"
        label="回首頁 · Back home"
      />
    </div>

    <!-- Other errors -->
    <UAlert
      v-else-if="error || !profile"
      class="mx-auto max-w-xl"
      color="error"
      variant="subtle"
      icon="i-lucide-triangle-alert"
      title="無法載入檔案 · Could not load the profile"
      :actions="[{ label: '重試 · Retry', color: 'neutral', variant: 'outline', onClick: () => refresh() }]"
    />

    <div
      v-else
      class="space-y-6"
    >
      <!-- 1. Banner -->
      <div
        class="relative aspect-[16/7] w-full overflow-hidden rounded-xl bg-linear-to-br from-forest-700 to-forest-900 shadow-sm sm:aspect-[3/1] dark:from-forest-900 dark:to-forest-950"
        :class="profile.bond_status ? 'min-h-(--bond-min) sm:min-h-(--bond-min-sm)' : ''"
        :style="{ '--bond-min': bondMinHeight, '--bond-min-sm': bondMinHeightSm }"
      >
        <img
          v-if="profile.banner_url && !bannerFailed"
          :src="profile.banner_url"
          alt=""
          class="size-full object-cover"
          @error="bannerFailed = true"
        >
        <img
          v-else
          src="/brand/svg/logo-white.svg"
          alt=""
          class="absolute right-6 top-1/2 h-3/5 -translate-y-1/2 opacity-10"
        >
        <!-- Over the banner's corner, out of the flow: auth resolves after the page is drawn, and its late arrival moves nothing.
             Solid, so it reads on any banner image in both themes. -->
        <UButton
          v-if="isOwner"
          ref="editButton"
          class="absolute bottom-3 right-3 z-10 shadow-sm max-sm:min-h-11"
          icon="i-lucide-pencil"
          color="neutral"
          variant="solid"
          size="sm"
          label="編輯簡介 · Edit"
          data-testid="profile-edit-open"
          @click="editOpen = true"
        />
      </div>

      <!-- 2. Header -->
      <div class="flex items-start gap-4 px-4 sm:px-6">
        <div class="relative -mt-[4.5rem] shrink-0 sm:-mt-20">
          <!-- Bond bubble: always visible, tail points down at the avatar -->
          <div
            v-if="profile.bond_status"
            class="absolute bottom-full left-0 z-10 mb-3 w-max max-w-[calc(100vw-4rem)] min-w-[4.5rem] rounded-xl border border-default bg-elevated px-3 py-2 text-sm text-default shadow-sm sm:min-w-20 sm:max-w-sm"
            data-testid="profile-bond"
          >
            <span class="sr-only">羈絆：</span>
            <span class="whitespace-pre-line break-words">{{ profile.bond_status }}</span>
            <span
              class="absolute -bottom-1.5 left-[2.625rem] size-3 rotate-45 sm:left-[3.125rem] border-b border-r border-default bg-elevated"
              aria-hidden="true"
            />
          </div>
          <UAvatar
            :src="profile.avatar_url"
            :alt="title"
            class="size-24 ring-4 ring-(--ui-bg) sm:size-28"
          />
        </div>
        <div class="min-w-0">
          <h1 class="break-words text-2xl font-extrabold leading-tight">
            {{ title }}
          </h1>
          <p
            v-if="subtitle"
            class="break-words text-base font-semibold"
          >
            {{ subtitle }}
          </p>
          <p
            v-if="title !== profile.username"
            class="break-all font-mono text-sm text-muted"
          >
            @{{ profile.username }}
          </p>
          <p
            class="mt-2 whitespace-pre-line break-words text-sm"
            :class="profile.intro ? 'text-default' : 'text-muted'"
            data-testid="profile-intro"
          >
            <template v-if="profile.intro">
              {{ profile.intro }}
            </template>
            <!-- Same text as ever; the last clause never breaks, so 「下……」 can't be left on a line of its own -->
            <template v-else>
              這個人好懶，<span class="whitespace-nowrap">什麽東西都沒留下……</span>
            </template>
          </p>

          <ul
            v-if="profile.links?.length"
            class="mt-3 flex flex-wrap gap-2"
            aria-label="連結帳號 · Linked accounts"
            data-testid="profile-links"
          >
            <li
              v-for="l in profile.links"
              :key="l.provider"
              class="min-w-0 max-w-full"
            >
              <UButton
                :to="l.url"
                target="_blank"
                rel="noopener noreferrer"
                color="neutral"
                variant="outline"
                size="sm"
                class="min-w-0 max-w-full max-sm:min-h-11"
                :icon="l.provider === 'twitch' ? 'i-simple-icons-twitch' : 'i-simple-icons-youtube'"
                :aria-label="`${l.provider === 'twitch' ? 'Twitch' : 'YouTube'}: ${l.name}（新分頁 · new tab）`"
                :data-testid="`profile-link-${l.provider}`"
              >
                <span class="truncate">{{ l.name }}</span>
              </UButton>
            </li>
          </ul>

          <UBadge
            v-if="!profile.in_guild"
            class="mt-2"
            color="neutral"
            variant="subtle"
            :label="profile.joined_at ? '已離開伺服器 · Left the server' : '不在伺服器 · Not in the server'"
          />
        </div>
      </div>

      <ProfileEditTextsModal
        v-if="isOwner"
        v-model:open="editOpen"
        :bond-status="profile.bond_status"
        :intro="profile.intro"
        @saved="onSaved"
      />

      <!-- 3. Tabs: only when there is more than Overview -->
      <UTabs
        v-if="tabs.length > 1"
        ref="tabsRef"
        v-model="tab"
        :items="tabs"
        :content="false"
        :ui="{ list: 'overflow-x-auto scroll-px-1', trigger: 'shrink-0' }"
        class="w-full"
      />

      <!-- 4. Overview -->
      <div
        v-show="tab === 'overview'"
        role="tabpanel"
        aria-label="總覽 · Overview"
        class="space-y-6"
      >
        <UCard
          :ui="cardUi"
          data-testid="level-card"
        >
          <template #header>
            <h2 class="text-lg font-bold">
              等級 · Level
            </h2>
          </template>
          <div class="flex items-baseline justify-between gap-3">
            <p
              class="font-mono text-3xl font-bold text-primary"
              data-testid="level-value"
            >
              Lv. {{ profile.level.level }}
            </p>
            <p
              class="font-mono text-sm"
              data-testid="level-xp"
            >
              {{ profile.level.xp.toLocaleString('en-US') }} XP
            </p>
          </div>
          <div
            class="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-accented"
            role="progressbar"
            aria-label="升級進度 · Progress to next level"
            aria-valuemin="0"
            :aria-valuemax="profile.level.per_level"
            :aria-valuenow="profile.level.into_level"
            data-testid="level-progress"
          >
            <div
              class="h-full rounded-full bg-primary motion-safe:transition-[width] motion-safe:duration-500"
              :style="{ width: `${levelPct}%` }"
            />
          </div>
          <p class="mt-2 font-mono text-sm text-muted">
            {{ profile.level.into_level }} / {{ profile.level.per_level }} 至下一級 · to next level
          </p>
        </UCard>

        <UCard :ui="cardUi">
          <template #header>
            <h2 class="text-lg font-bold">
              基本資料 · Details
            </h2>
          </template>
          <div class="grid gap-3 sm:grid-cols-2">
            <div
              v-for="f in facts"
              :key="f!.label"
              class="rounded-lg border border-default bg-elevated p-3"
            >
              <p class="text-xs font-semibold text-muted">
                {{ f!.label }}
              </p>
              <p class="mt-1 font-mono text-sm">
                {{ f!.value }}
              </p>
            </div>
            <div class="rounded-lg border border-default bg-elevated p-3">
              <p class="text-xs font-semibold text-muted">
                林間幣
              </p>
              <p
                class="mt-1 font-mono text-sm"
                data-testid="wallet-forest-coins"
              >
                {{ profile.wallet.forest_coins.toLocaleString('en-US') }}
              </p>
            </div>
            <div class="rounded-lg border border-default bg-elevated p-3">
              <p class="text-xs font-semibold text-muted">
                Nitro crystals
              </p>
              <p class="mt-1 font-mono text-sm">
                {{ profile.wallet.nitro_crystals.toLocaleString('en-US') }}
              </p>
            </div>
            <ProfileStreamelementsClaim
              v-if="isOwner"
              class="sm:col-span-2"
              @claimed="onClaimed"
            />
          </div>
        </UCard>

        <UCard
          v-if="timeline.length >= 2"
          :ui="cardUi"
        >
          <template #header>
            <h2 class="text-lg font-bold">
              時間軸 · Timeline
            </h2>
          </template>
          <ol class="ml-1.5 border-l border-default">
            <li
              v-for="item in timeline"
              :key="item.label"
              class="relative pb-5 pl-6 last:pb-0"
            >
              <span class="absolute -left-[5px] top-1.5 size-2.5 rounded-full bg-primary ring-4 ring-(--ui-bg-elevated)" />
              <p class="text-sm font-semibold">
                {{ item.label }}
              </p>
              <p class="font-mono text-xs text-muted">
                {{ date(item.iso) }}
              </p>
            </li>
          </ol>
        </UCard>
      </div>

      <!-- 5. Mahjong (public) -->
      <div
        v-if="profile.mahjong"
        v-show="tab === 'mahjong'"
        role="tabpanel"
        aria-label="雀魂 · Mahjong"
      >
        <UCard :ui="cardUi">
          <template #header>
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div class="flex flex-wrap items-center gap-3">
                <h2 class="text-lg font-bold">
                  榮譽與成就 · Achievements
                </h2>
                <UBadge
                  v-if="profile.mahjong.achievements.length"
                  color="primary"
                  variant="outline"
                  :label="`${profile.mahjong.achievements.length} 項榮譽`"
                />
                <span
                  v-if="profile.mahjong.nickname"
                  class="font-mono text-sm text-muted"
                >{{ profile.mahjong.nickname }}</span>
              </div>
            </div>
          </template>
          <div
            v-if="profile.mahjong.achievements.length"
            class="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3"
          >
            <MahjongAchievementCard
              v-for="a in profile.mahjong.achievements"
              :key="`${a.tournamentId}|${a.title}|${a.date}`"
              :achievement="a"
            />
          </div>
          <p
            v-else
            class="py-4 text-center text-sm text-muted"
          >
            尚無榮譽 · No achievements yet
          </p>
        </UCard>

        <!-- Lazy: the chunk (with ECharts) is fetched when the tab first opens. -->
        <LazyMahjongSanmaStats
          v-if="mahjongOpened"
          class="mt-6"
          :account-id="profile.mahjong.account_id"
        />
      </div>

      <!-- 6. Cards (lazy: fetched when the tab first opens) -->
      <div
        v-if="profile.cards_count"
        v-show="tab === 'cards'"
        role="tabpanel"
        aria-label="卡片 · Cards"
      >
        <ProfileCardsTab
          v-if="cardsOpened"
          :member-id="id"
        />
      </div>

      <!-- 7. Channels (public, already in the profile response) -->
      <div
        v-if="profile.channels?.length"
        v-show="tab === 'channels'"
        role="tabpanel"
        aria-label="頻道 · Channels"
      >
        <ProfileChannelsTab
          :key="id"
          :channels="profile.channels"
          :member-id="id"
          :active="tab === 'channels'"
        />
      </div>

      <!-- Minecraft (lazy: fetched when the tab first opens) -->
      <div
        v-if="profile.has_minecraft"
        v-show="tab === 'minecraft'"
        role="tabpanel"
        aria-label="Minecraft"
      >
        <LazyProfileMinecraftTab
          v-if="minecraftOpened"
          :member-id="id"
          :active="tab === 'minecraft'"
        />
      </div>

      <!-- 8. Linked accounts (owner only, loaded on first view) -->
      <div
        v-if="isOwner && linksOpened"
        v-show="tab === 'links'"
        role="tabpanel"
        aria-label="連結帳號 · Linked accounts"
      >
        <ProfileLinkedAccountsPanel :flags="linkFlags" />
      </div>

      <!-- 9. Keys (owner only, loaded on first view) -->
      <ProfileKeysPanel
        v-if="isOwner && keysOpened"
        v-show="tab === 'keys'"
        role="tabpanel"
        aria-label="我的金鑰 · My keys"
      />
    </div>
  </UContainer>
</template>
