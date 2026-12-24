// shortcut: @types/markdown-it is not installed, so the instance is untyped; add it when typing matters
// @ts-expect-error no declaration file
import MarkdownIt from 'markdown-it'

let md: InstanceType<typeof MarkdownIt> | undefined

// One shared markdown-it for the tournament pages.
export function useMarkdown() {
  if (md) return md
  md = new MarkdownIt({
    // Raw HTML stays off: the markdown comes from a remote URL and is rendered with v-html.
    html: false,
    breaks: true,
    linkify: true,
    typographer: true
  })

  // The page already has its own <h1> (the tournament title), so every
  // Markdown heading renders one level lower: # → h2, ## → h3, ### → h4.
  md.core.ruler.push('shift_headings', (state: { tokens: { type: string, tag: string }[] }) => {
    for (const t of state.tokens) {
      if (t.type === 'heading_open' || t.type === 'heading_close') {
        t.tag = `h${Math.min(Number(t.tag[1]) + 1, 6)}`
      }
    }
  })
  return md
}
