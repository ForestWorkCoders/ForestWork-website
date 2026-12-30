// https://nuxt.com/docs/api/configuration/nuxt-config

// Vercel sets VERCEL_ENV at build time: 'production', 'preview' (staging and branches) or unset locally
const isVercelPreview = !!process.env.VERCEL_ENV && process.env.VERCEL_ENV !== 'production'

export default defineNuxtConfig({
  modules: [
    '@nuxt/eslint',
    '@nuxt/ui',
    '@nuxtjs/supabase',
    '@nuxtjs/sitemap'
  ],

  devtools: {
    enabled: true
  },

  app: {
    head: {
      htmlAttrs: { lang: 'zh-Hant' }
    }
  },

  css: ['~/assets/css/main.css'],

  site: {
    url: 'https://forestwork.vercel.app'
  },

  runtimeConfig: {
    // Where the card art is served from; empty = the Supabase public bucket `cards`. Env: NUXT_CARDS_BASE_URL
    cardsBaseUrl: '',
    // Where the advancement icons are served from; empty = the SMP folder of the Supabase public bucket `minecraft-icons`. Env: NUXT_MINECRAFT_ICONS_BASE_URL
    minecraftIconsBaseUrl: ''
  },

  routeRules: {
    // 0. 絕對默認
    '/': { prerender: true },

    // 1. 舊日麻網頁重定向
    '/rules': { redirect: { to: '/games/mahjongsoul/rules', statusCode: 301 } },
    '/pages/rules/': { redirect: { to: '/games/mahjongsoul/rules', statusCode: 301 } },
    '/how-to': { redirect: { to: '/games/mahjongsoul/how-to', statusCode: 301 } },
    '/tournaments/**': { redirect: { to: '/games/mahjongsoul/tournaments/**', statusCode: 301 } },

    // 2.1. 2022 年 6 月 數番盃（精確命中 -> 301 永久重定向）
    '/pages/event_week/2022JuneMahjongEvent': { redirect: { to: '/games/mahjongsoul/tournaments/fec16063-0e19-41ce-a766-aa41eb930ecf', statusCode: 301 } },
    '/pages/event_week/2022JuneMahjongEvent/**': { redirect: { to: '/games/mahjongsoul/tournaments/fec16063-0e19-41ce-a766-aa41eb930ecf', statusCode: 301 } },

    // 2.2. 2023 年 3 月 役滿盃（精確命中 -> 301 永久重定向）
    '/pages/event_week/2023MarchMahjongEvent': { redirect: { to: '/games/mahjongsoul/tournaments/a4626acc-b3c1-4e73-aa2a-3d019b7731c2', statusCode: 301 } },
    '/pages/event_week/2023MarchMahjongEvent/**': { redirect: { to: '/games/mahjongsoul/tournaments/a4626acc-b3c1-4e73-aa2a-3d019b7731c2', statusCode: 301 } },

    // 2.3. 活動周目錄通配保底（消除未知死鏈 -> 302 降級至日麻專區）
    '/pages/event_week/**': { redirect: { to: '/games/mahjongsoul', statusCode: 302 } },

    // 3. Gartic Phone 旧站重定向（301 永久重定向）
    '/gartic_phone': { redirect: { to: '/games/garticphone', statusCode: 301 } },
    '/gartic_phone/**': { redirect: { to: '/games/garticphone', statusCode: 301 } },

    // 4. CTF 旧站重定向（301 永久重定向）
    '/pages/others/Puzzles': { redirect: { to: '/games/ctf', statusCode: 301 } },
    '/pages/others/Puzzles/**': { redirect: { to: '/games/ctf', statusCode: 301 } },

    // 4.1. Brand SVGs renamed by artwork colour (light → white, dark → black)
    '/brand/svg/logo-light.svg': { redirect: { to: '/brand/svg/logo-white.svg', statusCode: 301 } },
    '/brand/svg/logo-dark.svg': { redirect: { to: '/brand/svg/logo-black.svg', statusCode: 301 } },
    '/brand/svg/text-en-light.svg': { redirect: { to: '/brand/svg/text-en-white.svg', statusCode: 301 } },
    '/brand/svg/text-en-dark.svg': { redirect: { to: '/brand/svg/text-en-black.svg', statusCode: 301 } },
    '/brand/svg/text-zh-light.svg': { redirect: { to: '/brand/svg/text-zh-white.svg', statusCode: 301 } },
    '/brand/svg/text-zh-dark.svg': { redirect: { to: '/brand/svg/text-zh-black.svg', statusCode: 301 } },

    // 5. Let Discord embed the activities. CSP frame-ancestors is the whole rule;
    //    X-Frame-Options has no "allow these hosts" value, so it is not sent here.
    '/activities/**': {
      headers: {
        'Content-Security-Policy': 'frame-ancestors \'self\' https://*.discordsays.com https://discord.com'
      }
    },

    // 5.1. Static pictures are not content-hashed, so a changed picture must get a new file name (or the old copy lives a year)
    '/images/**': { headers: { 'Cache-Control': 'public, max-age=31536000, immutable' } },

    // 6. Keep staging and branch previews out of search results; production builds skip this
    ...(isVercelPreview && { '/**': { headers: { 'X-Robots-Tag': 'noindex' } } })
  },

  experimental: {
    // Keep off: with it, a chunk imports the entry as "#entry" but its preload list still names entry.<hash>.css, which is
    // added to the file after it is hashed. A stylesheet-only change then left the chunk under its old name, cached for a
    // year as immutable (nuxt/nuxt#36136). CI checks this: scripts/check-chunk-names.mjs.
    entryImportMap: false
  },

  compatibilityDate: '2026-06-30',

  // Vercel's runtime refuses require(esm): bundle these, or CommonJS sanitize-html cannot load ESM-only htmlparser2
  nitro: {
    externals: { inline: ['sanitize-html', 'htmlparser2'] }
  },

  vite: {
    optimizeDeps: {
      include: [
        '@vercel/speed-insights/vue',
        'echarts/charts',
        'echarts/components',
        'echarts/core',
        'echarts/renderers',
        'markdown-it',
        'vue-echarts'
      ]
    }
  },

  hooks: {
    // @nuxtjs/supabase registers a browser and a server plugin on every page: supabase-js with its Auth and Realtime
    // clients in the entry chunk, and a session lookup on every request. Sign-in here is the Discord session cookie,
    // not Supabase Auth, and pages read through /api. Drop both plugins; the server helpers (#supabase/server) stay.
    // The one browser query (pb2/PlayerStats.vue) builds its own anonymous client.
    'app:resolve'(app) {
      app.plugins = app.plugins.filter(p => !/@nuxtjs[\\/]supabase[\\/].*plugins[\\/]supabase\.(client|server)/.test(p.src))
    },

    // The 360° viewer is for the few tournaments with such a photo: do not prefetch its drawing module.
    // It is imported when such a banner is on screen.
    'build:manifest': (manifest) => {
      for (const chunk of Object.values(manifest)) {
        chunk.dynamicImports = chunk.dynamicImports?.filter(id => !id.endsWith('utils/panoramaGl.ts'))
      }
    }
  },

  eslint: {
    config: {
      stylistic: {
        commaDangle: 'never',
        braceStyle: '1tbs'
      }
    }
  },

  // @nuxt/fonts (bundled with Nuxt UI) self-hosts the families named in main.css.
  // Open Sans tops out at 800. The Chinese fallbacks stay system fonts: never download them.
  fonts: {
    defaults: {
      weights: [400, 500, 600, 700, 800] // 500: Nuxt UI's buttons, tabs, badges, breadcrumbs
    },
    families: [
      { name: 'PingFang TC', provider: 'none' },
      { name: 'Microsoft JhengHei', provider: 'none' },
      { name: 'Noto Sans TC', provider: 'none' }
    ]
  },

  // The signed-in dropdown's icons are named in a script (Header.vue), which the build's icon scan misses:
  // without these the first open of the menu asks api.iconify.design for them
  icon: {
    clientBundle: { icons: ['lucide:user-round', 'lucide:log-out'] }
  },

  sitemap: {
    // 自动整合 Nitro 动态 URL 来源
    sources: [
      '/api/__sitemap__/urls'
    ],
    // 排除纯内部 API 端点，防止泄露给搜索引擎
    exclude: [
      '/api/**',
      '/activities/**',
      '/tools/giveaway'
    ]
  },

  supabase: {
    // 强制关闭所有对外部机器人的全局鉴权检查与重定向
    redirect: false,
    // 或者如果你开启了重定向保护，必须显式排除该路径：
    redirectOptions: {
      login: '/login',
      callback: '/confirm',
      exclude: [
        '/api/discord/**', // ★ 核心：彻底禁止 Supabase 插手 Discord 端点！
        '/api/discord'
      ]
    }
  }
})
