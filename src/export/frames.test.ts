import { frameTimes } from './frameTimes'

test('frameTimes covers the duration at the requested fps', () => {
  expect(frameTimes(1000, 10)).toEqual([0, 100, 200, 300, 400, 500, 600, 700, 800, 900, 1000])
})

test('frameTimes always emits at least one frame', () => {
  expect(frameTimes(0, 30)).toEqual([0])
})

test('frameTimes guards against zero or negative fps', () => {
  expect(frameTimes(1000, 0)).toEqual([0])
  expect(frameTimes(1000, -5)).toEqual([0])
})

test('frameTimes never emits a duplicate final frame', () => {
  const times = frameTimes(1000, 10)
  expect(new Set(times).size).toBe(times.length)
})
