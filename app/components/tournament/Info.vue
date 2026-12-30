<script setup>
import { computed } from 'vue'

const props = defineProps({
  contentUrl: {
    type: String,
    default: null,
    required: false
  },
  // Markdown given by the page: nothing is fetched, and no full-height or own padding
  markdown: {
    type: String,
    default: null
  },
  // Level of the heading above the Markdown: its headings nest under it (see useMarkdown)
  headingsUnder: {
    type: Number,
    default: undefined
  }
})

// 1. Markdown 解析器（共用，見 useMarkdown）
const md = useMarkdown()

// 2. 從 Supabase Bucket 動態抓取 Markdown 檔案內容
const { data: markdownRaw, pending, error } = await useAsyncData(
  `fetch-md-${props.contentUrl}`,
  async () => {
    if (!props.contentUrl) return ''

    try {
      // 強制純文字解析
      const textContent = await $fetch(props.contentUrl, {
        responseType: 'text'
      })
      return textContent
    } catch (e) {
      console.error('Markdown 抓取失敗:', e)
      throw new Error('無法讀取賽事規章。', { cause: e })
    }
  },
  {
    immediate: !!props.contentUrl,
    watch: [() => props.contentUrl]
  }
)

// 3. 將抓下來的純文字轉換為 HTML
const parsedHtml = computed(() => {
  // ★ 修復：這裡必須使用上面宣告的 markdownRaw！
  const source = props.markdown ?? markdownRaw.value
  if (!source) return ''
  return md.render(source, { headingsUnder: props.headingsUnder })
})
</script>

<template>
  <div
    class="text-gray-900 dark:text-gray-100 transition-colors duration-300"
    :class="{ 'min-h-screen': markdown === null }"
  >
    <div
      v-if="pending"
      class="flex flex-col items-center justify-center py-12 text-muted"
    >
      <UIcon
        name="i-lucide-loader-2"
        class="w-8 h-8 animate-spin mb-4 text-primary"
      />
      <p>正在載入賽事簡介...</p>
    </div>

    <div
      v-else-if="error"
      class="text-red-700 dark:text-red-400 text-center py-8 font-bold"
    >
      無法載入賽事內容，請確認檔案網址是否正確。
    </div>

    <div
      v-else-if="!contentUrl && markdown === null"
      class="text-muted text-center py-8"
    >
      尚未設定賽事內容。
    </div>

    <div
      v-else
      class="markdown-body max-w-8xl mx-auto text-gray-900 dark:text-gray-100"
      :class="[markdown === null ? 'px-4 sm:px-6 py-8' : 'markdown-inline overflow-x-auto wrap-anywhere', { 'markdown-nested': headingsUnder }]"
      v-html="parsedHtml"
    />
  </div>
</template>

<style scoped>
@reference "~/assets/css/main.css";

/* Linus 规则：绝对不要在这里写任何颜色和 dark: 前缀。
  所有的基础颜色由父组件的 div (text-gray-900 / dark:text-gray-100) 决定。
*/

/* Markdown # / ## / ### render as h2 / h3 / h4 (see shift_headings).
   Gap below each heading ≥ its font size (brand spacing rule). */
.markdown-body :deep(h2) {
  @apply text-3xl font-bold mb-8 mt-8;
  /* 自动继承 100% 不透明的父元素文字颜色 */
}

.markdown-body :deep(h3) {
  @apply text-2xl font-bold mb-6 mt-8 border-b pb-2;
  /* The border follows the (90% mixed) text colour via currentColor */
  border-color: currentColor;
  color: color-mix(in srgb, currentColor 90%, transparent);
}

.markdown-body :deep(h4) {
  @apply text-xl font-semibold mb-5 mt-6;
}

/* Under a section heading (headingsUnder, text-xl): the Markdown's headings stay smaller than it */
.markdown-nested :deep(h3) {
  @apply text-lg mb-4 mt-6;
}

.markdown-nested :deep(h4) {
  @apply text-base mb-3 mt-5;
}

.markdown-body :deep(p) {
  @apply mb-4 leading-relaxed;
  /* Soften the text colour, not the element: opacity would also wash out links inside (A11Y-14) */
  color: color-mix(in srgb, currentColor 85%, transparent);
}

.markdown-body :deep(ul), .markdown-body :deep(ol) {
  @apply pl-6 mb-4 space-y-1;
  color: color-mix(in srgb, currentColor 85%, transparent);
}

/* Tailwind's reset removes list markers; bring them back */
.markdown-body :deep(ul) { @apply list-disc; }
.markdown-body :deep(ol) { @apply list-decimal; }
.markdown-body :deep(li ul) { @apply list-[circle]; }

.markdown-body :deep(a) {
  color: var(--ui-primary);
  /* Colour alone does not set a link apart from body text (axe link-in-text-block, WCAG 1.4.1) */
  text-decoration: underline;
}

.markdown-body :deep(blockquote) {
  @apply border-l-4 pl-4 italic my-4;
  border-color: currentColor;
  color: color-mix(in srgb, currentColor 60%, transparent);
}

.markdown-body :deep(> *:first-child) {
  @apply mt-0;
}
/* Inline Markdown (the `markdown` prop): code wraps instead of scrolling a phone sideways, and a quoted
   paragraph keeps AA contrast (60% of 85% is too faint in light mode) */
.markdown-inline :deep(pre) {
  white-space: pre-wrap;
}

.markdown-inline :deep(blockquote) {
  color: color-mix(in srgb, currentColor 85%, transparent);
}

/* 1. 表格外壳：重置边距、加上圆角、边框和阴影，防止超宽挤破版面 */
.markdown-body :deep(table) {
  @apply w-full text-sm text-left border-collapse table-auto;
}

.markdown-body :deep(thead) {
  @apply bg-gray-50 dark:bg-elevated text-gray-700 dark:text-gray-300 border-b border-gray-200 dark:border-default;
}

.markdown-body :deep(th) {
  @apply px-4 py-3 font-semibold tracking-wider m-0;
}

.markdown-body :deep(tbody tr) {
  @apply border-b border-gray-100 dark:border-default hover:bg-gray-50 dark:hover:bg-white/5 transition-colors;
}

.markdown-body :deep(td) {
  @apply px-4 py-3 m-0;
}

.markdown-body :deep(tbody tr:last-child) {
  @apply border-b-0;
}
</style>
