import { evaluateFlow, flowDuration, flowElements, pathPoints, pointAt, stepProgress } from './flow'
import type { ExcalidrawElement } from '@excalidraw/excalidraw/element/types'
import type { FlowStep } from '../types'

const box = (id: string, x = 0, y = 0, w = 100, h = 50): ExcalidrawElement =>
  ({ id, x, y, width: w, height: h, angle: 0, opacity: 100, type: 'rectangle' } as unknown as ExcalidrawElement)

/** A horizontal arrow from (0,0) to (100,0). */
const arrow = (id: string): ExcalidrawElement =>
  ({
    id,
    x: 0,
    y: 0,
    width: 100,
    height: 0,
    angle: 0,
    opacity: 100,
    type: 'arrow',
    points: [
      [0, 0],
      [100, 0],
    ],
  } as unknown as ExcalidrawElement)

const step = (over: Partial<FlowStep> = {}): FlowStep => ({
  id: 'st',
  elementId: 'a',
  kind: 'packet',
  startMs: 0,
  durationMs: 1000,
  ...over,
})

test('pathPoints uses linear points in world space', () => {
  expect(pathPoints(arrow('a'))).toEqual([
    [0, 0],
    [100, 0],
  ])
})

test('pathPoints falls back to the centre for a shape', () => {
  expect(pathPoints(box('a', 10, 20))).toEqual([
    [60, 45],
    [60, 45],
  ])
})

test('pointAt walks along the arrow', () => {
  expect(pointAt(arrow('a'), 0)).toEqual({ x: 0, y: 0, angle: 0 })
  expect(pointAt(arrow('a'), 0.5)).toEqual({ x: 50, y: 0, angle: 0 })
  expect(pointAt(arrow('a'), 1)).toEqual({ x: 100, y: 0, angle: 0 })
})

test('pointAt spans a multi-segment path by arc length, not by index', () => {
  // an L: 100 across then 100 down — halfway is the corner
  const el = {
    id: 'l',
    x: 0,
    y: 0,
    width: 100,
    height: 100,
    angle: 0,
    opacity: 100,
    type: 'line',
    points: [
      [0, 0],
      [100, 0],
      [100, 100],
    ],
  } as unknown as ExcalidrawElement
  const mid = pointAt(el, 0.5)
  expect(mid.x).toBeCloseTo(100)
  expect(mid.y).toBeCloseTo(0)
  const threeQ = pointAt(el, 0.75)
  expect(threeQ.x).toBeCloseTo(100)
  expect(threeQ.y).toBeCloseTo(50)
})

test('pointAt on a zero-length path stays put', () => {
  expect(pointAt(box('a', 5, 5, 0, 0), 0.7)).toEqual({ x: 5, y: 5, angle: 0 })
})

test('flowDuration is the latest step end', () => {
  expect(flowDuration([step({ startMs: 0, durationMs: 500 }), step({ startMs: 900, durationMs: 400 })])).toBe(1300)
})

test('flowDuration of nothing is zero', () => {
  expect(flowDuration([])).toBe(0)
})

test('stepProgress is null outside the step window', () => {
  expect(stepProgress(step({ startMs: 100, durationMs: 200 }), 50)).toBeNull()
  expect(stepProgress(step({ startMs: 100, durationMs: 200 }), 400)).toBeNull()
})

test('stepProgress maps the window onto 0..1', () => {
  const s = step({ startMs: 100, durationMs: 200 })
  expect(stepProgress(s, 100)).toBeCloseTo(0)
  expect(stepProgress(s, 200)).toBeCloseTo(0.5)
  expect(stepProgress(s, 300)).toBeCloseTo(1)
})

test('stepProgress folds repeats into cycles', () => {
  const s = step({ startMs: 0, durationMs: 1000, repeat: 2 })
  expect(stepProgress(s, 0)).toBeCloseTo(0)
  expect(stepProgress(s, 250)).toBeCloseTo(0.5)
  expect(stepProgress(s, 500)).toBeCloseTo(0) // second cycle restarts
  expect(stepProgress(s, 750)).toBeCloseTo(0.5)
  expect(stepProgress(s, 1000)).toBeCloseTo(1) // end reads as complete
})

test('a packet rides the arrow and carries its label', () => {
  const frame = evaluateFlow([arrow('a')], [step({ label: 'Request', color: '#f00' })], 500)
  expect(frame.packets).toHaveLength(1)
  expect(frame.packets[0].at.x).toBeCloseTo(50)
  expect(frame.packets[0].label).toBe('Request')
  expect(frame.packets[0].color).toBe('#f00')
})

test('a reversed packet starts at the head and points backwards', () => {
  const frame = evaluateFlow([arrow('a')], [step({ reverse: true, durationMs: 1000 })], 1)
  expect(frame.packets[0].at.x).toBeGreaterThan(99)
  expect(Math.abs(frame.packets[0].at.angle)).toBeCloseTo(Math.PI)
})

test('packets fade in at the start of the trip', () => {
  const early = evaluateFlow([arrow('a')], [step()], 10)
  expect(early.packets[0].alpha).toBeLessThan(0.3)
  const middle = evaluateFlow([arrow('a')], [step()], 500)
  expect(middle.packets[0].alpha).toBeCloseTo(1)
})

test('no packet outside the step window', () => {
  expect(evaluateFlow([arrow('a')], [step({ startMs: 2000 })], 100).packets).toHaveLength(0)
})

test('a draw step hides the element before its beat and reveals it after', () => {
  const s = step({ kind: 'draw', startMs: 500, durationMs: 500 })
  expect(evaluateFlow([box('a')], [s], 0).draw.get('a')).toBe(0)
  expect(evaluateFlow([box('a')], [s], 750).draw.get('a')).toBeCloseTo(0.5)
  expect(evaluateFlow([box('a')], [s], 2000).draw.get('a')).toBe(1)
})

test('pulse glow peaks mid-step and is gone at the ends', () => {
  const s = step({ kind: 'pulse', durationMs: 1000, color: '#0f0' })
  expect(evaluateFlow([box('a')], [s], 0).glow.get('a')!.amount).toBeCloseTo(0)
  expect(evaluateFlow([box('a')], [s], 500).glow.get('a')!.amount).toBeCloseTo(1)
  expect(evaluateFlow([box('a')], [s], 500).glow.get('a')!.color).toBe('#0f0')
  expect(evaluateFlow([box('a')], [s], 1000).glow.get('a')!.amount).toBeCloseTo(0)
})

test('steps for missing elements are ignored', () => {
  const frame = evaluateFlow([box('a')], [step({ elementId: 'ghost' })], 500)
  expect(frame.packets).toHaveLength(0)
})

test('flowElements hides elements whose draw step has not started', () => {
  const frame = evaluateFlow([box('a'), box('b', 200)], [step({ kind: 'draw', elementId: 'b', startMs: 1000 })], 0)
  const out = flowElements([box('a'), box('b', 200)], frame)
  expect(out.map((f) => f.element.id)).toEqual(['a'])
})

test('a trace marches its dashes further as the beat runs', () => {
  const s = step({ kind: 'trace', durationMs: 1000, color: '#f00' })
  const early = evaluateFlow([arrow('a')], [s], 100).traces[0]
  const later = evaluateFlow([arrow('a')], [s], 800).traces[0]
  expect(early.color).toBe('#f00')
  expect(Math.abs(later.offset)).toBeGreaterThan(Math.abs(early.offset))
})

test('a reversed trace marches the other way', () => {
  const fwd = evaluateFlow([arrow('a')], [step({ kind: 'trace' })], 500).traces[0]
  const rev = evaluateFlow([arrow('a')], [step({ kind: 'trace', reverse: true })], 500).traces[0]
  expect(Math.sign(fwd.offset)).toBe(-Math.sign(rev.offset))
})

test('a toEnd trace stays live past its own duration', () => {
  const s = step({ kind: 'trace', startMs: 0, durationMs: 500, toEnd: true })
  expect(evaluateFlow([arrow('a')], [s], 5000).traces).toHaveLength(1)
  // ...but still not before it starts
  expect(evaluateFlow([arrow('a')], [step({ ...s, startMs: 900 })], 100).traces).toHaveLength(0)
})

test('a toEnd beat does not define the animation length', () => {
  const fixed = step({ kind: 'packet', startMs: 0, durationMs: 800 })
  const endless = step({ id: 'b', kind: 'trace', startMs: 0, durationMs: 9000, toEnd: true })
  expect(flowDuration([fixed, endless])).toBe(800)
})

test('a flow of only toEnd beats still has a length', () => {
  // Otherwise the timeline would be zero-long and nothing could play.
  expect(flowDuration([step({ kind: 'trace', durationMs: 1200, toEnd: true })])).toBe(1200)
})

test('a focus beat dims everything it did not name', () => {
  const els = [box('a'), box('b', 200)]
  const frame = evaluateFlow(els, [step({ kind: 'focus', elementId: 'a', durationMs: 1000 })], 500)
  const out = flowElements(els, frame)
  const opacity = (id: string) => out.find((f) => f.element.id === id)!.element.opacity
  expect(opacity('a')).toBe(100)
  expect(opacity('b')).toBeLessThan(30)
})

test('no focus beat leaves every element lit', () => {
  const els = [box('a'), box('b', 200)]
  const out = flowElements(els, evaluateFlow(els, [step({ kind: 'pulse' })], 500))
  expect(out.every((f) => f.element.opacity === 100)).toBe(true)
})

test('per-beat easing overrides the default ramp', () => {
  const at = (easing: FlowStep['easing']) =>
    evaluateFlow([arrow('a')], [step({ durationMs: 1000, easing })], 250).packets[0].at.x
  // easeIn is behind linear a quarter of the way in; easeOut is ahead.
  expect(at('easeIn')).toBeLessThan(at('linear'))
  expect(at('easeOut')).toBeGreaterThan(at('linear'))
})

test('flowElements scales a popped element about its centre', () => {
  const frame = evaluateFlow([box('a', 0, 0, 100, 100)], [step({ kind: 'pop', durationMs: 1000 })], 500)
  const [out] = flowElements([box('a', 0, 0, 100, 100)], frame)
  expect(out.element.width).toBeCloseTo(118)
  // grew 18px, so it starts 9px earlier — centre held
  expect(out.element.x).toBeCloseTo(-9)
})

test('pathPoints rotates points about the element centre', () => {
  // A quarter turn on a 100x0 arrow: its centre is (50,0), so the ends swing vertical.
  const turned = { ...arrow('a'), angle: Math.PI / 2 } as ExcalidrawElement
  const [start, end] = pathPoints(turned)
  expect(start[0]).toBeCloseTo(50)
  expect(start[1]).toBeCloseTo(-50)
  expect(end[0]).toBeCloseTo(50)
  expect(end[1]).toBeCloseTo(50)
})

test('rotating never changes the path length, so trace speed stays honest', () => {
  const len = (pts: readonly (readonly [number, number])[]) =>
    Math.hypot(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1])
  const flat = pathPoints(arrow('a'))
  const turned = pathPoints({ ...arrow('a'), angle: 0.7 } as ExcalidrawElement)
  expect(len(turned)).toBeCloseTo(len(flat))
})
