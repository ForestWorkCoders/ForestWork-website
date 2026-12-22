// Maps a pointer or the phone's orientation to the CSS custom properties the card finishes read:
//   --tilt-x / --tilt-y (deg), --glare-x / --glare-y (%), --foil-shift (%)
// The CSS does all the drawing; nothing here touches the layout.

const MAX_TILT = 12
const clamp = (n: number) => Math.min(1, Math.max(0, n))

/** Reduced motion: no tilt, no moving glare, no gyro. The still finish layer stays (CSS). */
export const prefersReducedMotion = () => import.meta.client && window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** x, y in 0..1 across the card (0.5, 0.5 = centre). */
function setTilt(el: HTMLElement, x: number, y: number) {
  const s = el.style
  s.setProperty('--tilt-x', `${((x - 0.5) * 2 * MAX_TILT).toFixed(2)}deg`)
  s.setProperty('--tilt-y', `${((0.5 - y) * 2 * MAX_TILT).toFixed(2)}deg`)
  s.setProperty('--glare-x', `${(x * 100).toFixed(1)}%`)
  s.setProperty('--glare-y', `${(y * 100).toFixed(1)}%`)
  s.setProperty('--foil-shift', `${(((x + y) / 2) * 100).toFixed(1)}%`)
}

const resetTilt = (el: HTMLElement) => setTilt(el, 0.5, 0.5)

/** Mouse hover tilt. Touch and pen are ignored: a swipe or a tap must not tilt. */
export function useCardTilt(target: Ref<HTMLElement | null>) {
  function onPointerMove(e: PointerEvent) {
    const el = target.value
    if (!el || e.pointerType !== 'mouse' || prefersReducedMotion()) return
    const r = el.getBoundingClientRect()
    setTilt(el, clamp((e.clientX - r.left) / r.width), clamp((e.clientY - r.top) / r.height))
  }
  const onPointerLeave = () => target.value && resetTilt(target.value)
  return { onPointerMove, onPointerLeave }
}

type OrientationPermission = { requestPermission?: () => Promise<'granted' | 'denied'> }
const orientationApi = () => (window as unknown as { DeviceOrientationEvent?: OrientationPermission }).DeviceOrientationEvent
// Chromium desktop also defines requestPermission: only a touch device gets the ask button
const isTouchDevice = () => window.matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0
async function askPermission() {
  try {
    return (await orientationApi()?.requestPermission?.()) === 'granted'
  } catch {
    return false
  }
}

/**
 * Phone tilt while `active`. mode: 'off' = nothing to do, 'ask' = iOS needs a tap, 'on' = listening, 'denied' = static for good.
 * Permission is only ever requested from request(), which the caller wires to a tap.
 */
export function useGyroTilt(target: Ref<HTMLElement | null>, active: Ref<boolean>) {
  const mode = ref<'off' | 'ask' | 'on' | 'denied'>('off')

  // Held at ~45deg is "neutral": beta runs front-back, gamma left-right; +-30deg spans the card
  function onOrientation(e: DeviceOrientationEvent) {
    if (!target.value || e.beta == null || e.gamma == null) return // desktops fire one empty event
    setTilt(target.value, clamp(0.5 + e.gamma / 60), clamp(0.5 + (e.beta - 45) / 60))
  }
  const listen = () => {
    window.addEventListener('deviceorientation', onOrientation)
    mode.value = 'on'
  }
  const stop = () => window.removeEventListener('deviceorientation', onOrientation)

  function begin() {
    const api = orientationApi()
    if (!api || prefersReducedMotion() || mode.value === 'denied') return
    if (typeof api.requestPermission !== 'function') return listen()
    if (mode.value !== 'on' && isTouchDevice()) mode.value = 'ask'
    else if (mode.value === 'on') listen()
  }
  async function request() {
    if (await askPermission()) listen()
    else mode.value = 'denied'
  }

  watch(active, (on) => {
    if (!import.meta.client) return
    if (on) begin()
    else stop()
  }, { immediate: true })
  onBeforeUnmount(() => import.meta.client && stop())

  return { mode, request }
}
