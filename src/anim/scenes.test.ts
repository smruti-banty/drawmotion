import { diffScenes, scenesDuration, evaluateScenes } from './scenes'
import type { Scene } from '../types'
import type { ExcalidrawElement } from '@excalidraw/excalidraw/element/types'

const el = (id: string, x = 0, y = 0, opacity = 100): ExcalidrawElement =>
  ({ id, x, y, width: 10, height: 10, angle: 0, opacity, type: 'rectangle' } as unknown as ExcalidrawElement)

const scene = (id: string, elements: ExcalidrawElement[], transitionMs = 1000, holdMs = 500): Scene => ({
  id,
  name: id,
  elements,
  transitionMs,
  holdMs,
})

test('diffScenes classifies moved, entering and leaving elements', () => {
  const a = scene('s1', [el('a'), el('b')])
  const b = scene('s2', [el('a', 50), el('c')])
  const d = diffScenes(a, b)
  expect(d.moved).toEqual(['a'])
  expect(d.entering).toEqual(['c'])
  expect(d.leaving).toEqual(['b'])
})

test('scenesDuration sums holds and transitions, first scene has no transition', () => {
  const scenes = [scene('s1', [], 1000, 500), scene('s2', [], 1000, 500)]
  expect(scenesDuration(scenes)).toBe(2000)
})

test('scenesDuration is zero with no scenes', () => {
  expect(scenesDuration([])).toBe(0)
})

test('evaluateScenes returns the first scene during its hold', () => {
  const scenes = [scene('s1', [el('a', 0)]), scene('s2', [el('a', 100)])]
  const out = evaluateScenes(scenes, 0)
  expect(out).toHaveLength(1)
  expect(out[0].element.x).toBe(0)
  expect(out[0].drawProgress).toBe(1)
})

test('evaluateScenes interpolates position mid-transition', () => {
  const scenes = [scene('s1', [el('a', 0)], 1000, 0), scene('s2', [el('a', 100)], 1000, 0)]
  const out = evaluateScenes(scenes, 500)
  expect(out[0].element.x).toBeCloseTo(50)
})

test('evaluateScenes draws entering elements in over the transition', () => {
  const scenes = [scene('s1', [], 1000, 0), scene('s2', [el('new')], 1000, 0)]
  const mid = evaluateScenes(scenes, 500)
  expect(mid.find((s) => s.element.id === 'new')!.drawProgress).toBeCloseTo(0.5)
})

test('evaluateScenes fades leaving elements out', () => {
  const scenes = [scene('s1', [el('gone', 0, 0, 100)], 1000, 0), scene('s2', [], 1000, 0)]
  const mid = evaluateScenes(scenes, 500)
  const gone = mid.find((s) => s.element.id === 'gone')!
  expect(gone.element.opacity).toBeGreaterThan(0)
  expect(gone.element.opacity).toBeLessThan(100)
  expect(evaluateScenes(scenes, 1000).find((s) => s.element.id === 'gone')).toBeUndefined()
})

test('evaluateScenes clamps past the end to the last scene', () => {
  const scenes = [scene('s1', [el('a', 0)]), scene('s2', [el('a', 100)])]
  const out = evaluateScenes(scenes, 999999)
  expect(out[0].element.x).toBe(100)
})

test('evaluateScenes returns empty for no scenes', () => {
  expect(evaluateScenes([], 0)).toEqual([])
})
