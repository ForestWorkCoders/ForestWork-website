// Anime "impact" click effects (vendored SakugaFX core). Client-only: the core
// touches window/document at load, so it is imported dynamically and never on the server.
// Every export is a safe fire-and-forget no-op on the server, with a null element,
// or when the visitor prefers reduced motion.

import type { SakugaFXApi } from '~/assets/vendor/sakuga-vfx/core'

export type FxDirection = 'up' | 'down' | 'left' | 'right'

let corePromise: Promise<SakugaFXApi | null> | null = null

function applyPalette(fx: SakugaFXApi) {
  const p = fx.P
  p.fill = '#ffffff'
  p.shade = '#fbbf24'
  p.line = '#000000'
  p.accent = '#fb7185'
  p.ink = '#000000'
  p.sfx = ['#fbbf24', '#000000']
}

function loadCore(): Promise<SakugaFXApi | null> {
  if (!import.meta.client) return Promise.resolve(null)
  if (!corePromise) {
    corePromise = import('~/assets/vendor/sakuga-vfx/core.js')
      .then(() => {
        const fx = window.SakugaFX ?? null
        if (fx) applyPalette(fx)
        return fx
      })
      .catch(() => null)
  }
  return corePromise
}

export function isCalm(): boolean {
  if (!import.meta.client) return true
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

// Load the core ahead of the first click.
export function preload() {
  if (isCalm()) return
  void loadCore()
}

function run(el: Element | null | undefined, effect: (fx: SakugaFXApi, el: Element) => void) {
  if (!import.meta.client || !el || isCalm()) return
  void loadCore().then((fx) => {
    if (fx && el.isConnected) effect(fx, el)
  })
}

// Canvas angle (0 = right, PI/2 = down) and the button edge the motion leaves from.
const DIRECTIONS: Record<FxDirection, { angle: number, fx: number, fy: number, vx: number, vy: number }> = {
  up: { angle: -Math.PI / 2, fx: 0.5, fy: 0, vx: 0, vy: 26 },
  down: { angle: Math.PI / 2, fx: 0.5, fy: 1, vx: 0, vy: -26 },
  left: { angle: Math.PI, fx: 0, fy: 0.5, vx: 26, vy: 0 },
  right: { angle: 0, fx: 1, fy: 0.5, vx: -26, vy: 0 }
}

// Small directional hit when a navigation button fires.
export function light(el: Element | null | undefined, dir: FxDirection) {
  run(el, (fx, target) => {
    const d = DIRECTIONS[dir]
    const { x, y } = fx.at(target, d.fx, d.fy)
    fx.ticks(x, y, { n: 3, dir: d.angle, life: 0.4 })
    fx.puff(x, y, { n: 3, size: 9, vx: d.vx, vy: d.vy, life: 0.45 })
  })
}

// Big impact at the element's top-right corner.
export function full(el: Element | null | undefined) {
  run(el, (fx, target) => {
    const { x, y } = fx.at(target, 0.88, 0.12)
    fx.burst(x, y, { r: 56 })
    fx.shards(x, y, { n: 9, dir: -Math.PI / 2, arc: Math.PI * 0.9 })
    fx.sfx('don', x, y - 40, { size: 72 })
  })
}

export function useSakugaFx() {
  return { light, full, isCalm, preload }
}
