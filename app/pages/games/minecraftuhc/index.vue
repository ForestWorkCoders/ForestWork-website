<script setup lang="ts">
const supabaseUrl = useRuntimeConfig().public.supabase.url
const logo = uhcLogoUrl(supabaseUrl, 'sidebar-logo')
const background = uhcLogoUrl(supabaseUrl, 'background')

const sidebar = {
  name: '超極限生存競賽 · Minecraft UHC',
  desc: [
    'Ultra Hardcore (UHC) is a Minecraft survival contest. Health does not come back on its own, and the last player or team alive wins.',
    '《超極限生存競賽》是 Minecraft 的生存比賽。血量不會自然恢復，存活到最後的玩家或隊伍獲勝。'
  ],
  socialLinks: [
    { icon: 'i-lucide-book-text', url: 'https://eaglepb2.gitbook.io/uhc_report/', label: '半島UHC 戰報 · Partner records' },
    { icon: 'i-lucide-scale', url: '/games/minecraftuhc/rules', label: '賽規 · Rules' }
  ]
}

const { data } = await useFetch('/api/uhc/tournaments')

// The logos start after hydration: an image that fails before it would never fall back to the initials
const mounted = ref(false)
onMounted(() => {
  mounted.value = true
})

const tournaments = computed(() => data.value && {
  past: uhcNewestFirst(data.value.series, data.value.tournaments).map(t => ({
    id: t.id,
    title: uhcName(t),
    keywords: t.player_names,
    icon: mounted.value ? uhcLogoUrl(supabaseUrl, t.id) : undefined,
    avatarText: uhcInitials(t),
    meta: [
      { icon: 'i-lucide-users', text: t.player_count && `${t.player_count} 人` },
      { icon: 'i-lucide-box', text: t.mc_version },
      { icon: 'i-lucide-calendar', text: uhcDate(t), mono: true }
    ]
  }))
})

// The background is a CSS image, which the browser finds late: preload it
useHead({ link: [{ rel: 'preload', as: 'image', href: background, fetchpriority: 'high' }] })

const pageTitle = '超極限生存競賽 · Minecraft UHC · ForestWork'
const pageDescription = '查看超極限生存競賽的歷屆賽事，可用賽事名稱或玩家名稱搜尋。'
useSeoMeta({
  title: pageTitle,
  ogTitle: pageTitle,
  description: pageDescription,
  ogDescription: pageDescription,
  ogImage: SHARE_IMAGE_URL
})
useDiscordPageEmbed({ title: pageTitle, description: pageDescription, image: SHARE_IMAGE_URL, label: 'Minecraft UHC', emoji: '🏆' })
</script>

<template>
  <div
    class="flex-1 flex flex-col bg-gray-50 dark:bg-default bg-cover md:bg-fixed bg-center transition-colors duration-300"
    :style="{ backgroundImage: `url('${background}')` }"
  >
    <div class="flex-1 flex flex-col bg-white/80 dark:bg-black/70 md:bg-white/70 md:dark:bg-black/60 md:backdrop-blur-md py-8 transition-colors duration-300">
      <UContainer>
        <div class="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div class="lg:col-span-8 space-y-4 min-w-0">
            <TournamentList
              :tournaments="tournaments"
              game-slug="minecraftuhc"
            />
          </div>

          <div class="lg:col-span-4 space-y-6">
            <LayoutSidebar
              :game-name="sidebar.name"
              :cover-image-light="logo"
              :cover-image-dark="logo"
              :description="sidebar.desc"
              :links="sidebar.socialLinks"
            />
          </div>
        </div>
      </UContainer>
    </div>
  </div>
</template>
