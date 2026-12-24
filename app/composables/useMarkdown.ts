// shortcut: @types/markdown-it is not installed, so the instance is untyped; add it when typing matters
// @ts-expect-error no declaration file
import MarkdownIt from 'markdown-it'

let md: InstanceType<typeof MarkdownIt> | undefined

// One shared markdown-it for the tournament pages.
export function useMarkdown() {
  if (md) return md
  md = new MarkdownIt({
    // The 3 info posts embed raw HTML (YouTube iframe, <img>, <center>); render() sanitises it below.
    html: true,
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

  // Every render() goes through the sanitiser. A plain function, not a bound one, so an instance made with
  // Object.create(md) (PostRows swaps the image rule) keeps its own renderer.
  md.render = function (this: InstanceType<typeof MarkdownIt>, src: string, env?: unknown) {
    return sanitizeMarkdownHtml(MarkdownIt.prototype.render.call(this, src, env))
  }
  return md
}
