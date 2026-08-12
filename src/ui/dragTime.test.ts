import { dragStep, GRID_MS, reorder, snap, snapTargets, tickStep } from './dragTime'
import type { FlowStep } from '../types'

const step = (over: Partial<FlowStep> = {}): FlowStep => ({
  id: 'a',
  elementId: 'e1',
  kind: 'packet',
  startMs: 1000,
  durationMs: 600,
  ...over,
})

test('snap rounds to the grid when nothing is near', () => {
  expect(snap(1234, [])).toBe(1200)
  expect(snap(1289, [])).toBe(1300)
})

test('snap prefers a nearby beat edge over the grid', () => {
  // 1180 would round to 1200, but a neighbour ends at 1175 — land flush on it.
  expect(snap(1180, [1175])).toBe(1175)
})

test('snap ignores edges that are too far away', () => {
  expect(snap(1180, [900])).toBe(1200)
})

test('snapTargets collects both edges of every other beat', () => {
  const steps = [step({ id: 'a' }), step({ id: 'b', startMs: 2000, durationMs: 400 })]
  expect(snapTargets(steps, 'a')).toEqual([2000, 2400])
})

test('dragging a beat body moves it and keeps its length', () => {
  expect(dragStep(step(), 'move', 500, [])).toEqual({ startMs: 1500, durationMs: 600 })
})

test('a beat cannot be dragged before zero', () => {
  expect(dragStep(step(), 'move', -9000, []).startMs).toBe(0)
})

test('resizing holds the start and moves the end', () => {
  expect(dragStep(step(), 'resize', 300, [])).toEqual({ startMs: 1000, durationMs: 900 })
})

test('a beat cannot be resized below one grid step', () => {
  expect(dragStep(step(), 'resize', -5000, []).durationMs).toBe(GRID_MS)
})

test('dragging the left edge holds the end and moves the start', () => {
  // start 1000, end 1600; pulling the start 300 earlier keeps the end put.
  expect(dragStep(step(), 'resize-start', -300, [])).toEqual({ startMs: 700, durationMs: 900 })
})

test('the left edge cannot be dragged past the right one', () => {
  const out = dragStep(step(), 'resize-start', 9000, [])
  expect(out.startMs).toBe(1600 - GRID_MS)
  expect(out.durationMs).toBe(GRID_MS)
})

test('the left edge cannot be dragged before zero', () => {
  expect(dragStep(step(), 'resize-start', -9000, []).startMs).toBe(0)
})

test('reorder moves an item down the list', () => {
  expect(reorder(['a', 'b', 'c'], 0, 2)).toEqual(['b', 'c', 'a'])
})

test('reorder moves an item up the list', () => {
  expect(reorder(['a', 'b', 'c'], 2, 0)).toEqual(['c', 'a', 'b'])
})

test('reorder to the same slot changes nothing', () => {
  const list = ['a', 'b', 'c']
  expect(reorder(list, 1, 1)).toBe(list)
})

test('tickStep widens the spacing as more time is squeezed in', () => {
  // 2s across 600px has room for fine ticks; 60s across the same width does not.
  expect(tickStep(2000, 600)).toBeLessThan(tickStep(60_000, 600))
})

test('tickStep never returns a spacing tighter than the readable minimum', () => {
  expect(tickStep(600_000, 300) * (300 / 600_000)).toBeLessThan(54)
})
