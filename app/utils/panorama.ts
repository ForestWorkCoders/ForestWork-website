// Where a 360° viewer looks. Angles in radians: yaw 0 pitch 0 is the middle of the picture, right and up are positive.
export type PanoramaView = { yaw: number, pitch: number }

export const PANORAMA_HFOV = 100 * Math.PI / 180
/** Short of the poles, where the picture pinches to a point */
export const PANORAMA_MAX_PITCH = 60 * Math.PI / 180
export const PANORAMA_KEY_STEP = 5 * Math.PI / 180

const TURN = 2 * Math.PI

/** Yaw wraps into [-π, π), pitch stops at the limit */
export function panoramaTurn(view: PanoramaView, yaw: number, pitch: number): PanoramaView {
  return {
    yaw: (((view.yaw + yaw + Math.PI) % TURN) + TURN) % TURN - Math.PI,
    pitch: Math.min(PANORAMA_MAX_PITCH, Math.max(-PANORAMA_MAX_PITCH, view.pitch + pitch))
  }
}

/** A drag of dx, dy pixels on a viewer `width` pixels wide pulls the picture along with the pointer */
export function panoramaDrag(view: PanoramaView, dx: number, dy: number, width: number): PanoramaView {
  const perPixel = width > 0 ? PANORAMA_HFOV / width : 0
  return panoramaTurn(view, -dx * perPixel, dy * perPixel)
}

const KEYS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }

/** The view after an arrow key; null for any other key */
export function panoramaKey(view: PanoramaView, key: string): PanoramaView | null {
  const step = KEYS[key]
  return step ? panoramaTurn(view, step[0] * PANORAMA_KEY_STEP, step[1] * PANORAMA_KEY_STEP) : null
}

/** Pixels a finger travels before its direction counts: past the wobble of a tap, still felt as immediate */
export const PANORAMA_SWIPE_SLOP = 10

/** What a finger this far from where it went down is doing; null while it is too early to tell */
export function panoramaSwipe(dx: number, dy: number): 'turn' | 'scroll' | null {
  if (Math.hypot(dx, dy) < PANORAMA_SWIPE_SLOP) return null
  return Math.abs(dx) > Math.abs(dy) ? 'turn' : 'scroll'
}
