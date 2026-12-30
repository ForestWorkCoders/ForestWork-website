// Run with: pnpm test  (node's built-in test runner)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PANORAMA_HFOV, PANORAMA_KEY_STEP, PANORAMA_MAX_PITCH, PANORAMA_SWIPE_SLOP, panoramaDrag, panoramaKey, panoramaSwipe, panoramaTurn } from '../app/utils/panorama.ts'

const ahead = { yaw: 0, pitch: 0 }
const close = (actual: number, expected: number) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} is not ${expected}`)

test('panoramaTurn: yaw wraps both ways, pitch stops short of the poles', () => {
  close(panoramaTurn(ahead, Math.PI + 0.5, 0).yaw, -Math.PI + 0.5)
  close(panoramaTurn(ahead, -Math.PI - 0.5, 0).yaw, Math.PI - 0.5)
  close(panoramaTurn(ahead, 5 * 2 * Math.PI + 0.25, 0).yaw, 0.25)
  assert.equal(panoramaTurn(ahead, 0, 9).pitch, PANORAMA_MAX_PITCH)
  assert.equal(panoramaTurn(ahead, 0, -9).pitch, -PANORAMA_MAX_PITCH)
  assert.ok(PANORAMA_MAX_PITCH < Math.PI / 2)
})

test('panoramaDrag: the picture follows the pointer, a full width is one field of view', () => {
  const right = panoramaDrag(ahead, 700, 0, 700)
  close(right.yaw, -PANORAMA_HFOV)
  close(right.pitch, 0)
  close(panoramaDrag(ahead, 0, 70, 700).pitch, PANORAMA_HFOV / 10)
  assert.deepEqual(panoramaDrag(ahead, 5, 5, 0), panoramaTurn(ahead, 0, 0))
})

test('panoramaKey: arrows look that way, other keys do nothing', () => {
  close(panoramaKey(ahead, 'ArrowRight')!.yaw, PANORAMA_KEY_STEP)
  close(panoramaKey(ahead, 'ArrowLeft')!.yaw, -PANORAMA_KEY_STEP)
  close(panoramaKey(ahead, 'ArrowUp')!.pitch, PANORAMA_KEY_STEP)
  close(panoramaKey(ahead, 'ArrowDown')!.pitch, -PANORAMA_KEY_STEP)
  for (const key of ['Tab', 'Enter', ' ', 'PageDown']) assert.equal(panoramaKey(ahead, key), null, key)
})

test('panoramaSwipe: judged once it has travelled, sideways turns, anything else scrolls', () => {
  assert.equal(panoramaSwipe(PANORAMA_SWIPE_SLOP - 1, 0), null)
  assert.equal(panoramaSwipe(6, -7), null)
  assert.equal(panoramaSwipe(-PANORAMA_SWIPE_SLOP, 0), 'turn')
  assert.equal(panoramaSwipe(12, -5), 'turn')
  assert.equal(panoramaSwipe(-3, -25), 'scroll')
  assert.equal(panoramaSwipe(20, 20), 'scroll')
})
