// The length badge of a video card (#500). Run with: pnpm test
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { formatDuration } from '../app/utils/duration.ts'

test('formatDuration: h:mm:ss from an hour, else m:ss; unknown is empty', () => {
  assert.deepEqual([11313, 3600, 201, 45, 0, -1, Number.NaN].map(formatDuration), ['3:08:33', '1:00:00', '3:21', '0:45', '', '', ''])
})
