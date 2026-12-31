// The `skip` value of a suite that needs the local Supabase stack. REQUIRE_DB=1 makes a missing stack a failure.
import { test } from 'node:test'
import assert from 'node:assert/strict'

export function dbSkip(up: boolean, reason: string): false | string {
  if (up) return false
  if (process.env.REQUIRE_DB === '1') {
    test(`REQUIRE_DB=1: ${reason}`, () => assert.fail(`REQUIRE_DB=1, but ${reason}. Start it with \`pnpm db:start\`.`))
  }
  return reason
}
