import { evaluate, totalDuration } from './evaluate'
import { emptyAnimDoc } from '../types'
import type { ExcalidrawElement } from '@excalidraw/excalidraw/element/types'

const el = (id: string, x = 0): ExcalidrawElement =>
  ({ id, x, y: 0, width: 10, height: 10, angle: 0, opacity: 100, type: 'rectangle' } as unknown as ExcalidrawElement)

/** These tests measure each mode's own length, so the end hold is pinned out of the way. */
const noHold = () => ({ ...emptyAnimDoc(), endHoldMs: 0 })

test('drawin mode reports duration from element count', () => {
  const doc = {
    ...noHold(),
    mode: 'drawin' as const,
    drawin: { order: [], perElementMs: 1000, staggerMs: 500 },
  }
  expect(totalDuration([el('a'), el('b')], doc)).toBe(1500)
})

test('drawin mode attaches per-element draw progress', () => {
  const doc = {
    ...emptyAnimDoc(),
    mode: 'drawin' as const,
    drawin: { order: [], perElementMs: 1000, staggerMs: 500 },
  }
  const out = evaluate([el('a'), el('b')], doc, 500)
  expect(out.find((s) => s.element.id === 'a')!.drawProgress).toBeCloseTo(0.5)
  expect(out.find((s) => s.element.id === 'b')!.drawProgress).toBe(0)
})

test('scenes mode ignores the live element list and uses the scenes', () => {
  const doc = {
    ...noHold(),
    mode: 'scenes' as const,
    scenes: [
      { id: 's1', name: 's1', elements: [el('a', 0)], transitionMs: 1000, holdMs: 0 },
      { id: 's2', name: 's2', elements: [el('a', 100)], transitionMs: 1000, holdMs: 0 },
    ],
  }
  expect(totalDuration([], doc)).toBe(1000)
  expect(evaluate([], doc, 1000)[0].element.x).toBe(100)
})

test('timeline mode uses the configured duration', () => {
  const doc = { ...noHold(), mode: 'timeline' as const, timelineDurationMs: 4000 }
  expect(totalDuration([el('a')], doc)).toBe(4000)
})

test('the end hold extends the duration without animating past the last frame', () => {
  const doc = { ...emptyAnimDoc(), mode: 'timeline' as const, timelineDurationMs: 4000, endHoldMs: 1000 }
  expect(totalDuration([el('a')], doc)).toBe(5000)
  // Deep into the hold, the frame is identical to the final animated frame.
  const atEnd = evaluate([el('a')], doc, 4000)
  const inHold = evaluate([el('a')], doc, 4800)
  expect(inHold[0].element.x).toBe(atEnd[0].element.x)
})

test('speed scales the total duration and the frame clock together', () => {
  const base = { ...noHold(), mode: 'timeline' as const, timelineDurationMs: 4000 }
  expect(totalDuration([el('a')], { ...base, speed: 2 })).toBe(2000)
  expect(totalDuration([el('a')], { ...base, speed: 0.5 })).toBe(8000)
  // At half speed, wall-clock 1000ms is only 500ms of animation.
  const slow = { ...base, speed: 0.5, mode: 'drawin' as const,
    drawin: { order: [], perElementMs: 1000, staggerMs: 500 } }
  expect(evaluate([el('a')], slow, 1000).find((s) => s.element.id === 'a')!.drawProgress).toBeCloseTo(0.5)
})

test('a zero or negative speed falls back to normal rate', () => {
  const doc = { ...noHold(), mode: 'timeline' as const, timelineDurationMs: 4000, speed: 0 }
  expect(totalDuration([el('a')], doc)).toBe(4000)
})

test('evaluate never returns undefined entries', () => {
  expect(evaluate([], emptyAnimDoc(), 0)).toEqual([])
})

test('evaluate skips deleted elements', () => {
  const deleted = { ...el('gone'), isDeleted: true } as ExcalidrawElement
  const out = evaluate([el('a'), deleted], emptyAnimDoc(), 99999)
  expect(out.map((s) => s.element.id)).toEqual(['a'])
})
