import { animationBounds, boundsOf, fitCamera, project } from './camera'
import { emptyAnimDoc } from '../types'
import type { ExcalidrawElement } from '@excalidraw/excalidraw/element/types'

const el = (id: string, x: number, y: number, w = 10, h = 10): ExcalidrawElement =>
  ({ id, x, y, width: w, height: h, angle: 0, opacity: 100, type: 'rectangle' } as unknown as ExcalidrawElement)

test('animationBounds is null for an empty scene', () => {
  expect(animationBounds([], emptyAnimDoc())).toBeNull()
})

test('animationBounds covers every element', () => {
  expect(animationBounds([el('a', 0, 0), el('b', 90, 40)], emptyAnimDoc())).toEqual({
    minX: 0,
    minY: 0,
    maxX: 100,
    maxY: 50,
  })
})

test('animationBounds spans all scenes so the camera never jumps', () => {
  const doc = {
    ...emptyAnimDoc(),
    mode: 'scenes' as const,
    scenes: [
      { id: 's1', name: 's1', elements: [el('a', 0, 0)], transitionMs: 0, holdMs: 0 },
      { id: 's2', name: 's2', elements: [el('a', 200, 100)], transitionMs: 0, holdMs: 0 },
    ],
  }
  expect(animationBounds([], doc)).toEqual({ minX: 0, minY: 0, maxX: 210, maxY: 110 })
})

test('animationBounds ignores deleted elements', () => {
  const deleted = { ...el('gone', 500, 500), isDeleted: true } as ExcalidrawElement
  expect(animationBounds([el('a', 0, 0), deleted], emptyAnimDoc())).toEqual({
    minX: 0,
    minY: 0,
    maxX: 10,
    maxY: 10,
  })
})

test('animationBounds widens to cover keyframed positions in timeline mode', () => {
  const doc = {
    ...emptyAnimDoc(),
    mode: 'timeline' as const,
    tracks: [
      {
        elementId: 'a',
        props: {
          x: [
            { timeMs: 0, value: 0, easing: 'linear' as const },
            { timeMs: 1000, value: 300, easing: 'linear' as const },
          ],
          y: [{ timeMs: 1000, value: -50, easing: 'linear' as const }],
        },
      },
    ],
  }
  // element currently sits at 0,0 (10x10) but travels to x=300 and y=-50
  expect(animationBounds([el('a', 0, 0)], doc)).toEqual({ minX: 0, minY: -50, maxX: 310, maxY: 10 })
})

test('animationBounds accounts for the largest keyed scale', () => {
  const doc = {
    ...emptyAnimDoc(),
    mode: 'timeline' as const,
    tracks: [
      {
        elementId: 'a',
        props: { scale: [{ timeMs: 0, value: 3, easing: 'linear' as const }] },
      },
    ],
  }
  // 10x10 scaled 3x from its keyed origin
  expect(animationBounds([el('a', 0, 0)], doc)).toEqual({ minX: 0, minY: 0, maxX: 30, maxY: 30 })
})

test('animationBounds ignores tracks whose element is gone', () => {
  const doc = {
    ...emptyAnimDoc(),
    mode: 'timeline' as const,
    tracks: [{ elementId: 'ghost', props: { x: [{ timeMs: 0, value: 9999, easing: 'linear' as const }] } }],
  }
  expect(animationBounds([el('a', 0, 0)], doc)).toEqual({ minX: 0, minY: 0, maxX: 10, maxY: 10 })
})

test('fitCamera letterboxes the padded world into the canvas', () => {
  // world 100x100 + 40 pad each side = 180x180 into a 360x360 canvas → scale 2
  const cam = fitCamera({ minX: 0, minY: 0, maxX: 100, maxY: 100 }, { width: 360, height: 360 })
  expect(cam.scale).toBeCloseTo(2)
  expect(cam.offsetX).toBeCloseTo(80)
  expect(cam.offsetY).toBeCloseTo(80)
})

test('fitCamera centres a wide world in a taller canvas', () => {
  const cam = fitCamera({ minX: 0, minY: 0, maxX: 100, maxY: 100 }, { width: 360, height: 720 }, 40)
  expect(cam.scale).toBeCloseTo(2)
  // extra vertical room is split evenly
  expect(cam.offsetY).toBeCloseTo(260)
})

test('project maps a world rect onto canvas pixels', () => {
  const cam = fitCamera({ minX: 0, minY: 0, maxX: 100, maxY: 100 }, { width: 360, height: 360 })
  expect(project({ minX: 0, minY: 0, maxX: 100, maxY: 100 }, cam)).toEqual({ x: 80, y: 80, w: 200, h: 200 })
})

test('boundsOf handles a single element', () => {
  expect(boundsOf([el('a', 5, 6, 20, 30)])).toEqual({ minX: 5, minY: 6, maxX: 25, maxY: 36 })
})
