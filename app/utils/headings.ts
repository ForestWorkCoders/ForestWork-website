// Heading levels of rendered Markdown.

interface Token { type: string, tag: string }

/**
 * By default every heading renders one level lower (# -> h2). With `under`, the level of the heading above
 * the text, the shallowest heading becomes under + 1 and no heading skips a level.
 */
export function shiftHeadings(tokens: Token[], under?: number) {
  const headings = tokens.filter(t => t.type === 'heading_open' || t.type === 'heading_close')
  const offset = under ? under + 1 - Math.min(...headings.map(t => Number(t.tag[1]))) : 1
  let level = under ?? 0
  for (const t of headings) {
    if (t.type === 'heading_open') level = Math.min(Number(t.tag[1]) + offset, under ? level + 1 : 6, 6)
    t.tag = `h${level}`
  }
}
