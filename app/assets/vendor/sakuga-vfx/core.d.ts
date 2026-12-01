// Types for the subset of the vendored SakugaFX core that the site uses.
// core.js is an IIFE: importing it sets window.SakugaFX and exports nothing.

export interface SakugaPoint {
  x: number
  y: number
  w: number
  h: number
}

export interface SakugaPalette {
  fill: string
  shade: string
  line: string
  accent: string
  ink: string
  sfx: [string, string]
}

export interface SakugaFXApi {
  readonly P: SakugaPalette
  readonly calm: boolean
  at(el: Element, fx?: number, fy?: number): SakugaPoint
  puff(x: number, y: number, opts?: { n?: number, size?: number, vx?: number, vy?: number, life?: number, spread?: number }): void
  burst(x: number, y: number, opts?: { r?: number, spikes?: number, life?: number }): void
  shards(x: number, y: number, opts?: { n?: number, speed?: number, size?: number, life?: number, dir?: number, arc?: number, grav?: number }): void
  ticks(x: number, y: number, opts?: { n?: number, r?: number, len?: number, dir?: number, life?: number, fan?: number }): void
  lines(x: number, y: number, opts?: { n?: number, dir?: number, len?: number, spread?: number, life?: number }): void
  sfx(name: 'don' | 'gogo' | 'kachi' | 'pon' | 'shu' | 'zuza', x: number, y: number, opts?: { size?: number, rot?: number, life?: number, col?: string, edge?: string }): void
}

declare global {
  interface Window {
    SakugaFX?: SakugaFXApi
  }
}
