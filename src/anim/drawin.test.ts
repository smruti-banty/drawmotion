import { revealOrder, drawInDuration, drawInProgress } from './drawin'
import type { DrawInConfig } from '../types'

const cfg: DrawInConfig = { order: [], perElementMs: 1000, staggerMs: 500 }

test('revealOrder falls back to scene order', () => {
  expect(revealOrder(['a', 'b', 'c'], cfg)).toEqual(['a', 'b', 'c'])
})

test('revealOrder honours configured order and appends new elements', () => {
  const withOrder = { ...cfg, order: ['c', 'a'] }
  expect(revealOrder(['a', 'b', 'c'], withOrder)).toEqual(['c', 'a', 'b'])
})

test('revealOrder drops stale ids no longer in the scene', () => {
  const withOrder = { ...cfg, order: ['gone', 'a'] }
  expect(revealOrder(['a'], withOrder)).toEqual(['a'])
})

test('drawInDuration is zero for an empty scene', () => {
  expect(drawInDuration(0, cfg)).toBe(0)
})

test('drawInDuration accounts for stagger between elements', () => {
  // 3 elements start at 0, 500, 1000; the last finishes at 2000
  expect(drawInDuration(3, cfg)).toBe(2000)
})

test('drawInProgress is 0 before an element starts and 1 after it finishes', () => {
  const p = drawInProgress(['a', 'b'], cfg, 0)
  expect(p.get('a')).toBe(0)
  expect(p.get('b')).toBe(0)

  const done = drawInProgress(['a', 'b'], cfg, 99999)
  expect(done.get('a')).toBe(1)
  expect(done.get('b')).toBe(1)
})

test('drawInProgress interpolates mid-stroke', () => {
  const p = drawInProgress(['a', 'b'], cfg, 500)
  expect(p.get('a')).toBeCloseTo(0.5)
  expect(p.get('b')).toBe(0)
})

test('drawInProgress clamps negative stagger to simultaneous reveal', () => {
  const overlap: DrawInConfig = { order: [], perElementMs: 1000, staggerMs: -5000 }
  const p = drawInProgress(['a', 'b'], overlap, 500)
  expect(p.get('a')).toBeCloseTo(0.5)
  expect(p.get('b')).toBeCloseTo(0.5)
})
