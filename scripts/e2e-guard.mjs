// node scripts/e2e-guard.mjs: exit 2 if the environment holds anything that could reach production. Values are never printed.
import { pathToFileURL } from 'node:url'

export const PROD_REF = 'efsheupssjxlmrfgmxwp' // same ref as the update:database script in package.json (a test pins it)
const SECRET_NAME = /^(NUXT_)?SUPABASE_(SERVICE_ROLE_KEY|SECRET_KEY|SERVICE_KEY)$/

export function findViolations(env, prodRef = PROD_REF) {
  const out = []
  for (const [k, v] of Object.entries(env)) {
    if (!v) continue
    if (v.includes(prodRef)) out.push(`${k} contains the production project ref`)
    if (/supabase\.co/i.test(v)) out.push(`${k} points at a hosted Supabase project`)
    if (v.includes('sb_secret_')) out.push(`${k} holds a Supabase secret key`)
    if (SECRET_NAME.test(k)) out.push(`${k} is a service-role/secret key variable and must be unset`)
  }
  return out
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const bad = findViolations(process.env)
  for (const m of bad) console.error(`[e2e-guard] refusing: ${m}`)
  if (bad.length) process.exit(2)
  console.log('[e2e-guard] environment is clean')
}
