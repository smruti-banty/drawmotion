import { ease, lerp, clamp01, sampleTrack } from './tween'
import type { Keyframe } from '../types'

const k = (timeMs: number, value: number, easing: Keyframe['easing'] = 'linear'): Keyframe => ({
  timeMs,
  value,
  easing,
})

test('clamp01 bounds input', () => {
  expect(clamp01(-1)).toBe(0)
  expect(clamp01(0.5)).toBe(0.5)
  expect(clamp01(2)).toBe(1)
})

test('lerp interpolates', () => {
  expect(lerp(0, 10, 0.25)).toBe(2.5)
})

test('easings hit the endpoints and are monotonic', () => {
  for (const name of ['linear', 'easeIn', 'easeOut', 'easeInOut'] as const) {
    expect(ease(name, 0)).toBeCloseTo(0)
    expect(ease(name, 1)).toBeCloseTo(1)
    expect(ease(name, 0.25)).toBeLessThan(ease(name, 0.75))
  }
})

test('easeInOut is symmetric around the midpoint', () => {
  expect(ease('easeInOut', 0.5)).toBeCloseTo(0.5)
})

test('sampleTrack returns undefined for no keys', () => {
  expect(sampleTrack([], 100)).toBeUndefined()
})

test('sampleTrack clamps outside the key range', () => {
  const keys = [k(1000, 5), k(2000, 15)]
  expect(sampleTrack(keys, 0)).toBe(5)
  expect(sampleTrack(keys, 5000)).toBe(15)
})

test('sampleTrack interpolates between keys', () => {
  const keys = [k(0, 0), k(1000, 100)]
  expect(sampleTrack(keys, 500)).toBeCloseTo(50)
})

test('sampleTrack handles unsorted keys', () => {
  const keys = [k(1000, 100), k(0, 0)]
  expect(sampleTrack(keys, 500)).toBeCloseTo(50)
})

test('sampleTrack handles duplicate timestamps without dividing by zero', () => {
  const keys = [k(1000, 10), k(1000, 20)]
  expect(Number.isFinite(sampleTrack(keys, 1000)!)).toBe(true)
})
