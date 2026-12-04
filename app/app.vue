<script setup lang="ts">
import { SpeedInsights } from '@vercel/speed-insights/vue';
import { Analytics } from '@vercel/analytics/vue';

// The public address of the page being shown: the production host plus the path, without the query string
// or a trailing slash (so /games/x and /games/x/ are one address).
// Used for og:url and the canonical link, so a shared link describes its own page,
// and copies on other hosts (staging, old aliases) point search engines at production.
const route = useRoute()
const pageUrl = computed(() => `https://forestwork.vercel.app${route.path.replace(/(.)\/+$/, '$1')}`)

// 1. 常规 SEO / 社交平台兜底 (当平台不支持 component-embed 时降级显示)
useSeoMeta({
  title: '林間小鎮 · ForestWork',
  ogTitle: '林間小鎮 · ForestWork',
  description: '林間小鎮賽事網頁',
  ogDescription: '林間小鎮賽事網頁',
  ogImage: SHARE_IMAGE_URL,
  ogUrl: () => pageUrl.value,
  ogType: 'website',
  ogSiteName: 'ForestWork',
  twitterCard: 'summary_large_image',
  themeColor: '#4C7766'
})

useHead({
  link: [
    // Open Sans and JetBrains Mono are self-hosted by @nuxt/fonts (see `fonts` in nuxt.config.ts)
    { rel: 'canonical', href: pageUrl }
  ]
})

// 2. Discord 官方爬虫专属组件树 (静态嵌入式); pages with their own card replace it (same key, see discordEmbed.ts)
useDiscordEmbed(buildDiscordEmbed({
  title: '林間小鎮 · ForestWork',
  description: '林間小鎮賽事歷史與社群活動中心。即時牌譜查閱、賽事積分追蹤與趣味同樂。',
  image: SHARE_IMAGE_URL,
  imageAs: 'banner',
  imageAlt: 'ForestWork Banner',
  buttons: [
    { label: '進入首頁', emoji: '🌲', url: 'https://forestwork.vercel.app/' },
    { label: '日麻賽事', emoji: '🀄', url: 'https://forestwork.vercel.app/games/mahjongsoul' },
    { label: '加入 Discord', emoji: '📌', url: DISCORD_SERVER_URL }
  ]
}))
</script>

<template>
  <div>
    <NuxtLayout>
      <NuxtPage />
    </NuxtLayout>
    <SpeedInsights />
    <Analytics />
  </div>
</template>