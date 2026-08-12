import type { ExcalidrawElement } from '@excalidraw/excalidraw/element/types'
import type { FlowStep } from '../types'
import { clamp01, ease } from './tween'

/** A point in world space plus the travel direction there (radians). */
export interface PathPoint {
  x: number
  y: number
  angle: number
}

type Pt = readonly [number, number]

/**
 * Points an element's motion path follows. Linear/arrow elements use their own
 * points; anything else falls back to its centre, which makes a packet sit still.
 * ponytail: straight segments only — excalidraw curves through these points, so a
 * multi-point arrow reads slightly off. Upgrade to bezier sampling if it shows.
 */
export function pathPoints(el: ExcalidrawElement): Pt[] {
  const cx = el.x + el.width / 2
  const cy = el.y + el.height / 2
  const pts = (el as { points?: Pt[] }).points
  if (pts && pts.length >= 2) {
    // Excalidraw stores points unrotated and spins the element about its centre when
    // drawing, so the trace has to apply the same rotation or it drifts off the stroke.
    const a = el.angle ?? 0
    if (a === 0) return pts.map(([px, py]) => [el.x + px, el.y + py] as const)
    const cos = Math.cos(a)
    const sin = Math.sin(a)
    return pts.map(([px, py]) => {
      const dx = el.x + px - cx
      const dy = el.y + py - cy
      return [cx + dx * cos - dy * sin, cy + dx * sin + dy * cos] as const
    })
  }
  return [
    [cx, cy],
    [cx, cy],
  ]
}

/** Cumulative segment lengths; last entry is the total. */
function lengths(pts: Pt[]): number[] {
  const acc = [0]
  for (let i = 1; i < pts.length; i++) {
    acc.push(acc[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]))
  }
  return acc
}

/** Position at fraction p (0..1) along the element's path. */
export function pointAt(el: ExcalidrawElement, p: number): PathPoint {
  const pts = pathPoints(el)
  const acc = lengths(pts)
  const total = acc[acc.length - 1]
  if (total === 0) {
    return { x: pts[0][0], y: pts[0][1], angle: 0 }
  }
  const target = clamp01(p) * total
  let i = 1
  while (i < acc.length - 1 && acc[i] < target) i++
  const span = acc[i] - acc[i - 1]
  const local = span === 0 ? 0 : (target - acc[i - 1]) / span
  const [x0, y0] = pts[i - 1]
  const [x1, y1] = pts[i]
  return {
    x: x0 + (x1 - x0) * local,
    y: y0 + (y1 - y0) * local,
    angle: Math.atan2(y1 - y0, x1 - x0),
  }
}

export function flowDuration(steps: FlowStep[]): number {
  // A `toEnd` beat lasts as long as the animation does, so letting it set the end would
  // be circular. It still claims its own window, or a flow of only `toEnd` beats would
  // have no length at all.
  const fixed = steps.filter((s) => !s.toEnd)
  const end = (list: FlowStep[]) => list.reduce((e, s) => Math.max(e, s.startMs + s.durationMs), 0)
  return fixed.length > 0 ? end(fixed) : end(steps)
}

/** 0..1 through a step, with repeat folding the progress back on itself. */
export function stepProgress(step: FlowStep, timeMs: number): number | null {
  if (step.durationMs <= 0) return null
  const local = timeMs - step.startMs
  if (local < 0 || local > step.durationMs) return null
  const reps = Math.max(1, Math.floor(step.repeat ?? 1))
  const cycle = step.durationMs / reps
  const p = (local % cycle) / cycle
  // Final instant of the last cycle reads as complete rather than restarting.
  return local >= step.durationMs ? 1 : p
}

/** A packet to draw this frame. */
export interface FlowPacket {
  at: PathPoint
  label?: string
  color: string
  /** Fades in and out at the ends of the trip so packets don't pop. */
  alpha: number
}

/** A marching-dash overlay along one element this frame. */
export interface FlowTrace {
  elementId: string
  color: string
  /** How far the dash pattern has marched, in element units. */
  offset: number
  /** Fades in over the first moments so the dashes don't pop. */
  alpha: number
}

/** Per-element visual state derived from flow steps at time t. */
export interface FlowFrame {
  /** elementId → how much of it is drawn (draw steps). Absent = fully drawn. */
  draw: Map<string, number>
  /** elementId → glow strength 0..1 (pulse steps). */
  glow: Map<string, { amount: number; color: string }>
  /** elementId → scale about its centre (pop steps). */
  pop: Map<string, number>
  packets: FlowPacket[]
  traces: FlowTrace[]
  /**
   * Elements a focus beat is spotlighting, plus how strongly. Empty = no focus active,
   * which is different from "focus on nothing" — everything stays lit.
   */
  focus: { ids: Set<string>; amount: number }
}

const DEFAULT_COLOR = '#4dd0e1'

/** Element units the dashes travel per second. */
export const TRACE_SPEED = 90

/** How much a non-focused element dims at full spotlight strength. */
const FOCUS_DIM = 0.22

/** Ramp alpha up over the first 12% of the trip and down over the last 12%. */
const travelAlpha = (p: number) => Math.min(1, p / 0.12, (1 - p) / 0.12 + 0.0001)

/**
 * How far into a beat we are, and whether it is live at all. A `toEnd` beat has no
 * end — it stays live once it starts — so it can't use stepProgress's window.
 */
function liveFor(step: FlowStep, timeMs: number): { local: number; ramp: number } | null {
  const local = timeMs - step.startMs
  if (local < 0) return null
  if (!step.toEnd && local > step.durationMs) return null
  // Ramp over the shorter of 200ms or a third of the beat, so short beats still fade.
  const ramp = Math.min(200, Math.max(1, step.durationMs / 3))
  return { local, ramp: clamp01(local / ramp) }
}

export function evaluateFlow(
  elements: ExcalidrawElement[],
  steps: FlowStep[],
  timeMs: number,
): FlowFrame {
  const byId = new Map(elements.filter((e) => !e.isDeleted).map((e) => [e.id, e]))
  const frame: FlowFrame = {
    draw: new Map(),
    glow: new Map(),
    pop: new Map(),
    packets: [],
    traces: [],
    focus: { ids: new Set(), amount: 0 },
  }

  for (const step of steps) {
    const el = byId.get(step.elementId)
    if (!el) continue
    const color = step.color || DEFAULT_COLOR
    const raw = stepProgress(step, timeMs)

    if (step.kind === 'draw') {
      // Before the step: hidden. After: drawn. Keeps elements out of frame until their beat.
      const p = raw === null ? (timeMs < step.startMs ? 0 : 1) : raw
      frame.draw.set(step.elementId, Math.min(frame.draw.get(step.elementId) ?? 1, p))
      continue
    }

    // trace and focus can outlive their duration (toEnd), so they read the clock directly.
    if (step.kind === 'trace') {
      const live = liveFor(step, timeMs)
      if (!live) continue
      const speed = step.traceSpeed ?? TRACE_SPEED
      const travelled = (live.local / 1000) * speed
      frame.traces.push({
        elementId: step.elementId,
        color,
        offset: step.reverse ? travelled : -travelled,
        alpha: live.ramp,
      })
      continue
    }

    if (step.kind === 'focus') {
      const live = liveFor(step, timeMs)
      if (!live) continue
      frame.focus.ids.add(step.elementId)
      // Concurrent focus beats share one spotlight; the strongest ramp wins.
      frame.focus.amount = Math.max(frame.focus.amount, live.ramp)
      continue
    }

    if (raw === null) continue
    const p = ease(step.easing ?? 'easeInOut', raw)

    if (step.kind === 'packet') {
      const at = pointAt(el, step.reverse ? 1 - p : p)
      frame.packets.push({
        at: step.reverse ? { ...at, angle: at.angle + Math.PI } : at,
        label: step.label,
        color,
        alpha: clamp01(travelAlpha(raw)),
      })
    } else if (step.kind === 'pulse') {
      // Ramp up then back down so the highlight breathes.
      frame.glow.set(step.elementId, { amount: Math.sin(raw * Math.PI), color })
    } else if (step.kind === 'pop') {
      const amount = Math.sin(raw * Math.PI)
      frame.pop.set(step.elementId, 1 + amount * 0.18)
    }
  }

  return frame
}

/**
 * Elements a flow frame should paint, with draw progress applied. Elements with no
 * draw step are always visible; a `pop` scales about the centre.
 */
export function flowElements(elements: ExcalidrawElement[], frame: FlowFrame) {
  const spotlit = frame.focus.ids.size > 0
  return elements
    .filter((e) => !e.isDeleted)
    .map((element) => {
      const scale = frame.pop.get(element.id)
      let out =
        scale === undefined
          ? element
          : ({
              ...element,
              x: element.x + (element.width * (1 - scale)) / 2,
              y: element.y + (element.height * (1 - scale)) / 2,
              width: element.width * scale,
              height: element.height * scale,
            } as ExcalidrawElement)
      // A focus beat dims everything it did not name, so the named element reads as the subject.
      if (spotlit && !frame.focus.ids.has(element.id)) {
        const dim = 1 - (1 - FOCUS_DIM) * frame.focus.amount
        out = { ...out, opacity: Math.round(out.opacity * dim) } as ExcalidrawElement
      }
      return { element: out, drawProgress: frame.draw.get(element.id) ?? 1 }
    })
    .filter((f) => f.drawProgress > 0)
}
