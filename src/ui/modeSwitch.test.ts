import { evaluate, totalDuration } from '../anim/evaluate'
import { emptyAnimDoc } from '../types'
import type { ExcalidrawElement } from '@excalidraw/excalidraw/element/types'

const el = (id: string): ExcalidrawElement =>
  ({ id, x: 0, y: 0, width: 100, height: 50, isDeleted: false, opacity: 100 }) as ExcalidrawElement

const els = [el('a'), el('b'), el('c')]

/**
 * The bug: a playhead time carried across a mode switch can mean "everything visible" in
 * one mode and "nothing visible" in another, so the preview renders blank and reads as a
 * broken diagram. App rewinds to 0 on a mode change — these pin down why it has to.
 */
test('the same time shows the whole diagram in flow but nothing in drawin', () => {
  const flow = { ...emptyAnimDoc(), mode: 'flow' as const }
  const drawin = { ...emptyAnimDoc(), mode: 'drawin' as const }

  // Flow with no beats leaves every element fully drawn.
  expect(evaluate(els, flow, 0).map((f) => f.drawProgress)).toEqual([1, 1, 1])
  // Draw-in at the very start has drawn nothing, and the renderer drops progress 0.
  expect(evaluate(els, drawin, 0).every((f) => f.drawProgress === 0)).toBe(true)
})

test('a time valid in flow can sit past the end of drawin', () => {
  const flow = { ...emptyAnimDoc(), mode: 'flow' as const }
  const drawin = { ...emptyAnimDoc(), mode: 'drawin' as const }
  // Flow's scrubber has runway well beyond a short drawin animation.
  expect(totalDuration(els, drawin)).toBeLessThan(4000)
  expect(totalDuration(els, flow)).not.toBe(totalDuration(els, drawin))
})
