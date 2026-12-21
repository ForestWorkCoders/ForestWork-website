<script setup lang="ts">
// A tournament's notices as collapsed rows (native <details>, keyboard-accessible).
// The text is fetched from the post's content_url on first expand. Renders nothing without posts.
const props = withDefaults(defineProps<{
  tournamentId: string
  kind?: 'penalty' | 'report' | 'news'
}>(), { kind: 'penalty' })

interface Post { id: string, kind: string, published_on: string, title: string, content_url: string }

// Never break SSR: a failed fetch just means no rows
const { data: posts } = await useFetch<Post[]>(
  () => `/api/mahjong/tournaments/${props.tournamentId}/posts?kind=${props.kind}`,
  { default: () => [] }
)

// Evidence images are cleaned at source; drop any that remain. Own instance so the shared one stays intact.
const md = Object.create(useMarkdown()) as ReturnType<typeof useMarkdown>
md.renderer = Object.create(md.renderer)
md.renderer.rules = { ...md.renderer.rules, image: () => '' }

const html = reactive<Record<string, string>>({})
const loading = reactive<Record<string, boolean>>({})
const failed = reactive<Record<string, boolean>>({})

async function load(post: Post, e: Event) {
  if (!(e.target as HTMLDetailsElement).open || html[post.id] !== undefined || loading[post.id]) return
  loading[post.id] = true
  failed[post.id] = false
  try {
    html[post.id] = md.render(await $fetch<string>(post.content_url, { responseType: 'text' }))
  } catch {
    failed[post.id] = true
  } finally {
    loading[post.id] = false
  }
}
</script>

<template>
  <div
    v-if="posts?.length"
    class="space-y-2"
  >
    <details
      v-for="post in posts"
      :key="post.id"
      class="group rounded-lg border border-warning bg-warning/10"
      @toggle="load(post, $event)"
    >
      <summary
        class="flex cursor-pointer list-none items-center gap-2 px-4 py-3 text-sm font-semibold text-amber-800 dark:text-warning [&::-webkit-details-marker]:hidden"
      >
        <UIcon
          name="i-lucide-gavel"
          class="shrink-0"
        />
        <span class="flex-1">{{ post.published_on }} · {{ post.title }}</span>
        <UIcon
          name="i-lucide-chevron-down"
          class="shrink-0 transition-transform group-open:rotate-180"
        />
      </summary>
      <div class="border-t border-warning/30 px-4 py-3 text-sm text-gray-900 dark:text-gray-100">
        <p
          v-if="loading[post.id]"
          class="text-muted"
        >
          載入中…
        </p>
        <p
          v-else-if="failed[post.id]"
          class="font-bold text-red-700 dark:text-red-400"
        >
          無法載入公告內容
        </p>
        <div
          v-else
          class="markdown-body"
          v-html="html[post.id]"
        />
      </div>
    </details>
  </div>
</template>

<style scoped>
@reference "~/assets/css/main.css";

/* Minimum of Info.vue's prose styles; notices are short */
.markdown-body :deep(h2), .markdown-body :deep(h3), .markdown-body :deep(h4) { @apply font-bold mb-3 mt-4; }
.markdown-body :deep(p) { @apply mb-3 leading-relaxed; }
.markdown-body :deep(ul), .markdown-body :deep(ol) { @apply pl-6 mb-3 space-y-1; }
.markdown-body :deep(ul) { @apply list-disc; }
.markdown-body :deep(ol) { @apply list-decimal; }
.markdown-body :deep(a) { color: var(--ui-primary); text-decoration: underline; }
.markdown-body :deep(blockquote) { @apply border-l-4 pl-4 italic my-3; border-color: currentColor; color: color-mix(in srgb, currentColor 70%, transparent); }
.markdown-body :deep(table) { @apply w-full text-left border-collapse; }
.markdown-body :deep(th), .markdown-body :deep(td) { @apply px-3 py-2 border-b border-gray-200 dark:border-default; }
.markdown-body :deep(> *:first-child) { @apply mt-0; }
.markdown-body :deep(> *:last-child) { @apply mb-0; }
</style>
