// The one rule for specs that write data: they run only against this machine, and only when `pnpm e2e:local` started the site.
// `pnpm e2e` on the default http://localhost:3000 is a dev server that reads whatever .env points at, which is production,
// so "localhost" alone is not proof of a throwaway database. e2e:local also hands the tests the session secret of the server it
// started (E2E_SESSION_SECRET); no other way of running the suite has it, and without it a minted cookie would not verify anyway.
// Used twice: playwright.config.ts leaves the write specs out of every other run, and write-fixtures.ts throws before a test starts.

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1'])

/** Why write specs may not run against `baseURL`, or null when they may. */
export function writeRefusal(baseURL: string | undefined, env: Record<string, string | undefined> = process.env): string | null {
  let host: string
  try {
    host = new URL(baseURL ?? '').hostname
  } catch {
    return `base URL "${baseURL}" is not a URL`
  }
  if (!LOCAL_HOSTS.has(host)) return `host "${host}" is not localhost or 127.0.0.1`
  if (!env.E2E_SESSION_SECRET) return 'E2E_SESSION_SECRET is not set (only `pnpm e2e:local` sets it; plain localhost may be a dev server on the live database)'
  return null
}

export function assertWriteAllowed(baseURL: string | undefined, env: Record<string, string | undefined> = process.env): void {
  const why = writeRefusal(baseURL, env)
  if (why) throw new Error(`Refusing to run a write spec: ${why}. Write specs run only through \`pnpm e2e:local\`.`)
}
