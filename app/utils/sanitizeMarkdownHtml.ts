import sanitizeHtml from 'sanitize-html'

// Tournament markdown is fetched from a remote URL and rendered with v-html, and it may carry raw HTML
// (YouTube embeds, <center>, <img>). This is the one place that makes that HTML safe, on server and client.

const YOUTUBE_EMBED = /^https:\/\/(www\.youtube\.com|www\.youtube-nocookie\.com)\/embed\//

const options: sanitizeHtml.IOptions = {
  allowedTags: [...sanitizeHtml.defaults.allowedTags, 'img', 'iframe', 'center'],
  allowedAttributes: {
    a: ['href', 'name', 'target', 'rel'],
    img: ['src', 'alt', 'title', 'width', 'height', 'loading', 'class'],
    iframe: ['src', 'class', 'title', 'allow', 'allowfullscreen', 'frameborder', 'width', 'height', 'referrerpolicy'],
    code: ['class'] // markdown-it's language-xxx
  },
  // No javascript: or data: URLs anywhere; images and iframes are https only, links may also be http.
  allowedSchemes: ['https', 'http', 'mailto', 'tel'],
  allowedSchemesByTag: { img: ['https'], iframe: ['https'] },
  allowProtocolRelative: false,
  // An iframe is kept only for a YouTube embed URL; anything else is removed with its content.
  exclusiveFilter: frame => frame.tag === 'iframe' && !YOUTUBE_EMBED.test(frame.attribs.src ?? '')
}

export function sanitizeMarkdownHtml(html: string): string {
  return sanitizeHtml(html, options)
}
