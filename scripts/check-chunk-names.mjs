// Run after `pnpm build`. Fails if a chunk could change its contents without changing its name: it imports the entry
// as "#entry" (so the entry's hash never reaches its name) and also lists the entry stylesheet in its preload list,
// which is written into the file after it is hashed. /_nuxt/* is cached as immutable (nuxt/nuxt#36136).
import { readdirSync, readFileSync } from 'node:fs'

const dir = process.argv[2] ?? '.output/public/_nuxt'
const chunks = readdirSync(dir).filter(f => f.endsWith('.js'))
const bad = chunks.filter((f) => {
  const code = readFileSync(`${dir}/${f}`, 'utf8')
  return /["']#entry["']/.test(code) && /["'][^"']*entry\.[\w-]+\.css["']/.test(code)
})

if (!chunks.length || bad.length) {
  console.error(chunks.length ? `Stale-cache risk, name does not cover contents: ${bad.join(', ')}` : `No chunks in ${dir}`)
  process.exit(1)
}
console.log(`${chunks.length} chunks checked`)
