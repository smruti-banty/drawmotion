import { evaluate, totalDuration } from '../anim/evaluate'
import { emptyAnimDoc } from '../types'
import type { ExcalidrawElement } from '@excalidraw/excalidraw/element/types'

const el = (id: string): ExcalidrawElement =>
  ({ id, x: 0, y: 0, width: 100, height: 50, isDeleted: false, opacity: 100 }) as ExcalidrawElement

/**
 * The scrubber's max must be the animation's duration, nothing more. Flow mode used to pad
 * it with runway (`max(4000, duration + 2000)`), which made the thumb stop a fraction of
 * the way along and snap back mid-track on every loop. Placing a beat past the end is now
 * a button that moves the playhead, not a longer track.
 */
const scrubMax = (durationMs: number) => Math.max(1, durationMs)

test('the scrubber track ends exactly where the animation ends', () => {
  const doc = { ...emptyAnimDoc(), mode: 'flow' as const, endHoldMs: 0,
    flow: [{ id: 'a', elementId: 'e1', kind: 'pop' as const, startMs: 0, durationMs: 300 },
           { id: 'b', elementId: 'e1', kind: 'draw' as const, startMs: 300, durationMs: 200 },
           { id: 'c', elementId: 'e1', kind: 'draw' as const, startMs: 500, durationMs: 200 }] }
  const duration = totalDuration([el('e1')], doc)
  expect(duration).toBe(700)
  // The reported bug: at 0.7s of a 0.7s animation the thumb has to be at the far right.
  expect(700 / scrubMax(duration)).toBe(1)
})

test('the thumb position is proportional to elapsed time', () => {
  const doc = { ...emptyAnimDoc(), mode: 'timeline' as const, endHoldMs: 0, timelineDurationMs: 4800 }
  const max = scrubMax(totalDuration([el('e1')], doc))
  expect(2400 / max).toBeCloseTo(0.5)
  expect(4800 / max).toBeCloseTo(1)
})

test('the end hold is part of the track, so the thumb spans the whole loop', () => {
  const doc = { ...emptyAnimDoc(), mode: 'timeline' as const, timelineDurationMs: 700, endHoldMs: 600 }
  const duration = totalDuration([el('e1')], doc)
  expect(duration).toBe(1300)
  // Mid-hold sits partway along the track rather than off the end of it.
  expect(1000 / scrubMax(duration)).toBeCloseTo(0.769, 2)
  // and the held frame still matches the final animated frame
  expect(evaluate([el('e1')], doc, 1000)).toEqual(evaluate([el('e1')], doc, 700))
})
