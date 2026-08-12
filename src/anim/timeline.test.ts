import { applyTracks, scenesToTracks } from './timeline'
import type { ElementTrack, Scene } from '../types'
import type { ExcalidrawElement } from '@excalidraw/excalidraw/element/types'

const el = (id: string, x = 0, y = 0): ExcalidrawElement =>
  ({ id, x, y, width: 10, height: 10, angle: 0, opacity: 100, type: 'rectangle' } as unknown as ExcalidrawElement)

test('applyTracks leaves untracked elements untouched', () => {
  const out = applyTracks([el('a', 5, 7)], [], 500)
  expect(out[0].element.x).toBe(5)
  expect(out[0].element.y).toBe(7)
  expect(out[0].drawProgress).toBe(1)
})

test('applyTracks interpolates x at the halfway point', () => {
  const tracks: ElementTrack[] = [
    {
      elementId: 'a',
      props: {
        x: [
          { timeMs: 0, value: 0, easing: 'linear' },
          { timeMs: 1000, value: 100, easing: 'linear' },
        ],
      },
    },
  ]
  expect(applyTracks([el('a')], tracks, 500)[0].element.x).toBeCloseTo(50)
})

test('applyTracks scales around the element centre', () => {
  const tracks: ElementTrack[] = [
    {
      elementId: 'a',
      props: {
        scale: [
          { timeMs: 0, value: 1, easing: 'linear' },
          { timeMs: 1000, value: 2, easing: 'linear' },
        ],
      },
    },
  ]
  const out = applyTracks([el('a', 0, 0)], tracks, 1000)[0].element
  expect(out.width).toBeCloseTo(20)
  expect(out.height).toBeCloseTo(20)
  expect(out.x).toBeCloseTo(-5)
  expect(out.y).toBeCloseTo(-5)
})

test('applyTracks maps opacity track onto element opacity', () => {
  const tracks: ElementTrack[] = [
    {
      elementId: 'a',
      props: {
        opacity: [
          { timeMs: 0, value: 0, easing: 'linear' },
          { timeMs: 1000, value: 100, easing: 'linear' },
        ],
      },
    },
  ]
  expect(applyTracks([el('a')], tracks, 500)[0].element.opacity).toBeCloseTo(50)
})

test('applyTracks ignores tracks for deleted elements', () => {
  const tracks: ElementTrack[] = [
    { elementId: 'ghost', props: { x: [{ timeMs: 0, value: 0, easing: 'linear' }] } },
  ]
  expect(applyTracks([el('a')], tracks, 0)).toHaveLength(1)
})

test('scenesToTracks emits keyframes at scene boundaries', () => {
  const scenes: Scene[] = [
    { id: 's1', name: 's1', elements: [el('a', 0)], transitionMs: 1000, holdMs: 0 },
    { id: 's2', name: 's2', elements: [el('a', 100)], transitionMs: 1000, holdMs: 0 },
  ]
  const tracks = scenesToTracks(scenes)
  const xKeys = tracks.find((t) => t.elementId === 'a')!.props.x!
  expect(xKeys.map((k) => k.value)).toEqual([0, 100])
  expect(xKeys[1].timeMs).toBe(1000)
})

test('scenesToTracks returns empty for no scenes', () => {
  expect(scenesToTracks([])).toEqual([])
})
