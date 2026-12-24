// Run with: node --test tests/sanitizeMarkdownHtml.test.ts
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { sanitizeMarkdownHtml as clean } from '../app/utils/sanitizeMarkdownHtml.ts'

const YT = '<iframe class="w-full aspect-video rounded-lg shadow-lg mb-8" src="https://www.youtube.com/embed/abc123" title="v" frameborder="0" allow="autoplay; encrypted-media" allowfullscreen></iframe>'

test('a YouTube iframe survives with its class and src', () => {
  const out = clean(YT)
  assert.match(out, /<iframe /)
  assert.match(out, /src="https:\/\/www\.youtube\.com\/embed\/abc123"/)
  assert.match(out, /class="w-full aspect-video rounded-lg shadow-lg mb-8"/)
  assert.match(out, /allowfullscreen/)
})

test('a youtube-nocookie embed survives', () => {
  assert.match(clean('<iframe src="https://www.youtube-nocookie.com/embed/x"></iframe>'), /<iframe /)
})

test('iframes from other hosts, other paths or other schemes are removed', () => {
  for (const src of [
    'https://evil.example/embed/x',
    'https://www.youtube.com/watch?v=x',
    'https://www.youtube.com.evil.example/embed/x',
    'http://www.youtube.com/embed/x',
    'javascript:alert(1)',
    '//www.youtube.com/embed/x'
  ]) {
    assert.doesNotMatch(clean(`<p>a</p><iframe src="${src}"></iframe>`), /iframe/, src)
  }
  assert.doesNotMatch(clean('<iframe></iframe>'), /iframe/)
})

test('iframe keeps only the allowed attributes', () => {
  const out = clean('<iframe src="https://www.youtube.com/embed/x" onload="x()" style="x:y" srcdoc="<b>" sandbox="a" data-x="1"></iframe>')
  assert.doesNotMatch(out, /onload|style|srcdoc|sandbox|data-x/)
})

test('script, event handlers and javascript: URLs are removed', () => {
  assert.doesNotMatch(clean('<p>x</p><script>alert(1)</script>'), /script|alert/)
  assert.doesNotMatch(clean('<img src="https://a.example/x.png" onerror="alert(1)">'), /onerror|alert/)
  assert.doesNotMatch(clean('<a href="javascript:alert(1)">x</a>'), /javascript/)
  assert.doesNotMatch(clean('<a href=" JaVaScRiPt:alert(1)">x</a>'), /javascript/i)
  assert.doesNotMatch(clean('<p onclick="alert(1)">x</p>'), /onclick/)
  assert.doesNotMatch(clean('<style>p{}</style><object data="x"></object><embed src="x">'), /style|object|embed/)
})

test('img keeps https src and class; other schemes lose the src', () => {
  assert.match(clean('<img class="rounded" src="https://x.supabase.co/storage/a.png" alt="a">'), /class="rounded" src="https:\/\/x\.supabase\.co\/storage\/a\.png"/)
  assert.doesNotMatch(clean('<img src="http://a.example/x.png">'), /src=/)
  assert.doesNotMatch(clean('<img src="data:image/svg+xml;base64,PHN2Zz4=">'), /src=/)
})

test('shapes of the 3 live info posts render as HTML, not as text', () => {
  const post = `<center><h1>杯賽</h1></center>\n${YT}\n<blockquote><p>quote</p></blockquote>\n<p><a href="https://example.com/rules">rules</a> <img class="mx-auto" src="https://abc.supabase.co/storage/v1/object/public/x.png" alt="x"></p>`
  const out = clean(post)
  for (const tag of ['<center>', '<h1>', '<iframe ', '<blockquote>', '<a href="https://example.com/rules">', '<img ']) assert.ok(out.includes(tag), tag)
  assert.doesNotMatch(out, /&lt;/)
})

test('markdown-it output (lists, code language class, http links) is unchanged', () => {
  const html = '<ul>\n<li><a href="http://example.com">x</a></li>\n</ul>\n<pre><code class="language-js">1\n</code></pre>\n'
  assert.equal(clean(html), html)
})
