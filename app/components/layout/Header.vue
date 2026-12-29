<script setup lang="ts">
import type { NavigationMenuItem } from '@nuxt/ui'

const { user, isPending, login, logout, fetchUser } = useAuth()

// 頁面初次掛載時拉取一次身份
onMounted(() => {
  fetchUser()
})

const profileUrl = computed(() => user.value ? `/profiles/${encodeURIComponent(user.value.id)}` : undefined)

// 下拉選單項（使用 Nuxt UI 標準資料結構）
const dropdownItems = computed(() => [
  [
    // A label, not a link: 我的個人檔案 right below goes to the same page, so the keyboard gets one stop, not two
    {
      type: 'label' as const,
      label: user.value?.global_name || user.value?.username || 'Operator',
      slot: 'account'
    }
  ],
  [
    {
      label: '我的個人檔案',
      icon: 'i-lucide-user-round',
      to: profileUrl.value
    },
    {
      label: '林間小鎮 Discord 伺服器',
      icon: 'i-simple-icons-discord',
      to: DISCORD_SERVER_URL,
      target: '_blank'
    }
  ],
  [
    {
      label: '登出系統',
      icon: 'i-lucide-log-out',
      onSelect: logout
    }
  ]
])

const items = computed<NavigationMenuItem[]>(() => [
  { label: '主頁', icon: 'i-lucide-house', to: '/' },
  {
    label: '麥塊系列',
    icon: 'i-lucide-box',
    defaultOpen: true,
    children: [
      { label: '超極限生存競賽', to: '/games/minecraftuhc' },
      { label: 'UHC 賽事規章', to: '/games/minecraftuhc/rules' },
      { label: '多人生存 · SMP', to: '/games/minecraftsmp' }
    ]
  },
  {
    label: '雀魂麻將',
    icon: 'i-lucide-playing-cards',
    defaultOpen: true,
    children: [
      { label: '戰報一覽', to: '/games/mahjongsoul/' },
      { label: '賽事規章', to: '/games/mahjongsoul/rules' },
      { label: '如何加入比賽場', to: '/games/mahjongsoul/how-to' }
    ]
  },
  {
    label: 'Plazma Burst 2',
    icon: 'i-lucide-crosshair',
    defaultOpen: true,
    children: [
      { label: '戰報一覽', to: '/games/plazmaburst' },
      { label: '賽事規章', to: '/games/plazmaburst/rules' }
    ]
  },
  {
    label: '繪畫系列',
    icon: 'i-lucide-palette',
    defaultOpen: true,
    children: [
      { label: '林間靈魂繪師', to: '/games/garticphone' },
      { label: '林間交換繪', to: 'https://kp06125.github.io/card/', target: '_blank' }
    ]
  },
  {
    label: '謎語人的呻吟',
    icon: 'i-lucide-square-terminal',
    to: '/games/ctf'
  }
])
</script>

<template>
  <UHeader title="ForestWork">
    <!-- 🟢 1. 消除 <a> 套 <a> 的致命 Bug，并将 PNG 替换为矢量 SVG -->
    <template #title>
      <div class="flex-shrink-0 flex items-center gap-2">
        <!-- 1. Emblem 图案标 -->
        <UColorModeImage
          light="/brand/svg/logo-black.svg"
          dark="/brand/svg/logo-white.svg"
          alt="ForestWork Emblem"
          class="h-5 w-auto"
        />
        <!-- 2. Text 文字标（取代原本的 HTML 纯文本，自动响应浅/深色模式） -->
        <!--    Show/hide sits on a wrapper: classes on UColorModeImage reach both of its images, so sm:block would un-hide the dark-mode one -->
        <!--    lg–xl: the full nav needs the room, so only the emblem shows there -->
        <span class="hidden sm:flex lg:hidden xl:flex">
          <UColorModeImage
            light="/brand/svg/text-en-black.svg"
            dark="/brand/svg/text-en-white.svg"
            alt="ForestWork"
            class="h-3.5 w-auto"
          />
        </span>
      </div>
    </template>

    <!-- lg–xl: six groups only fit beside the logo and login without their icons -->
    <UNavigationMenu
      :items="items"
      class="w-full justify-center"
      content-orientation="vertical"
      :ui="{ linkLeadingIcon: 'lg:max-xl:hidden' }"
    />

    <!-- 🟢 2. 使用 ClientOnly 防御 SSR 与客户端身份状态脱节引发的水合警告 -->
    <template #right>
      <UColorModeButton />

      <ClientOnly>
        <!-- 載入中骨架屏佔位 -->
        <div
          v-if="isPending"
          class="w-8 h-8 rounded-full bg-accented animate-pulse hidden lg:block"
        />

        <!-- 已登入：渲染 Discord 頭像與下拉操作選單 -->
        <UDropdownMenu
          v-else-if="user"
          :items="dropdownItems"
          :popper="{ placement: 'bottom-end' }"
        >
          <UButton
            color="secondary"
            variant="ghost"
            class="flex items-center gap-2 p-1 rounded-full hover:bg-elevated"
          >
            <UAvatar
              :src="user.avatar || undefined"
              :alt="user.username"
              size="sm"
              class="border border-primary/50"
            />
            <span class="text-xs font-mono text-primary font-bold hidden xl:inline-block pr-1">
              {{ user.username }}
            </span>
            <UIcon
              name="i-lucide-chevron-down"
              class="w-4 h-4 text-slate-400"
            />
          </UButton>

          <template #account="{ item }">
            <div
              class="text-left font-mono"
              data-testid="header-profile-account"
            >
              <p class="text-xs text-muted">
                目前登入身份
              </p>
              <p class="truncate font-bold text-xs text-primary">
                {{ item.label }}
              </p>
            </div>
          </template>
        </UDropdownMenu>

        <!-- 未登入：Discord 登入按鈕 -->
        <UButton
          v-else
          color="primary"
          variant="solid"
          icon="i-simple-icons-discord"
          class="hidden lg:inline-flex whitespace-nowrap font-mono text-xs font-bold"
          @click="login"
        >
          Discord 登入
        </UButton>

        <template #fallback>
          <div class="w-20 h-8 rounded-md bg-accented animate-pulse hidden lg:block" />
        </template>
      </ClientOnly>
    </template>

    <!-- 🟢 3. 彻底拔掉静态 SVG 身上有害的 <ClientOnly> -->
    <template #toggle="{ open, toggle, ui }">
      <UButton
        size="sm"
        variant="ghost"
        color="neutral"
        square
        :class="ui.toggle({ toggleSide: 'right' })"
        :aria-label="open ? '關閉選單' : '開啟選單'"
        :aria-expanded="open"
        @click="toggle"
      >
        <svg
          xmlns="http://www.w3.org/2000/svg"
          class="size-5"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          aria-hidden="true"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <line
            x1="4"
            y1="6"
            x2="20"
            y2="6"
          />
          <line
            x1="4"
            y1="12"
            x2="20"
            y2="12"
          />
          <line
            x1="4"
            y1="18"
            x2="20"
            y2="18"
          />
        </svg>
      </UButton>
    </template>

    <template #body>
      <UNavigationMenu
        :items="items"
        orientation="vertical"
        class="px-2 mt-4"
      />

      <div class="mt-6 pt-6 border-t border-gray-200 dark:border-default px-4">
        <UButton
          :to="DISCORD_SERVER_URL"
          target="_blank"
          color="primary"
          variant="solid"
          block
        >
          加入Discord
        </UButton>

        <!-- 未登入：手機選單的 Discord 登入（桌面版按鈕在 lg 以下隱藏） -->
        <ClientOnly>
          <UButton
            v-if="!isPending && !user"
            color="primary"
            variant="outline"
            icon="i-simple-icons-discord"
            block
            class="mt-3"
            @click="login"
          >
            Discord 登入
          </UButton>
          <!-- 已登入：前往自己的個人檔案（路由切換時 UHeader 會自動收起選單） -->
          <UButton
            v-else-if="user"
            :to="profileUrl"
            color="neutral"
            variant="outline"
            block
            class="mt-3 min-h-11 text-sm font-semibold"
            data-testid="header-profile-mobile"
          >
            <UAvatar
              :src="user.avatar || undefined"
              :alt="`${user.global_name || user.username} 的頭像`"
              size="xs"
            />
            我的個人檔案
          </UButton>
        </ClientOnly>
      </div>
    </template>
  </UHeader>
</template>
