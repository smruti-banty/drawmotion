import type { Keyframe } from '../types'

export const clamp01 = (t: number) => (t < 0 ? 0 : t > 1 ? 1 : t)

export const lerp = (a: number, b: number, t: number) => a + (b - a) * t

export function ease(name: Keyframe['easing'], t: number): number {
  const x = clamp01(t)
  switch (name) {
    case 'easeIn':
      return x * x
    case 'easeOut':
      return 1 - (1 - x) * (1 - x)
    case 'easeInOut':
      return x < 0.5 ? 2 * x * x : 1 - 2 * (1 - x) * (1 - x)
    default:
      return x
  }
}

/** Value of a keyframe track at a time; clamps outside the key range. */
export function sampleTrack(keys: Keyframe[], timeMs: number): number | undefined {
  if (keys.length === 0) return undefined
  const sorted = [...keys].sort((a, b) => a.timeMs - b.timeMs)
  if (timeMs <= sorted[0].timeMs) return sorted[0].value
  const last = sorted[sorted.length - 1]
  if (timeMs >= last.timeMs) return last.value

  for (let i = 0; i < sorted.length - 1; i++) {
    const a = sorted[i]
    const b = sorted[i + 1]
    if (timeMs >= a.timeMs && timeMs <= b.timeMs) {
      const span = b.timeMs - a.timeMs
      // ponytail: zero-span keys resolve to the later value, no divide-by-zero
      const raw = span === 0 ? 1 : (timeMs - a.timeMs) / span
      return lerp(a.value, b.value, ease(b.easing, raw))
    }
  }
  return last.value
}
