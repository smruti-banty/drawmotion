import type { FlowStep } from '../types'

/** Milliseconds a bare drag rounds to, so hand-dragged beats still land on clean times. */
export const GRID_MS = 100

/** How close (in ms) a dragged edge has to be to another beat's edge to snap onto it. */
const SNAP_MS = 60

/**
 * Times worth snapping to: every other beat's start and end, so dragging a beat against
 * its neighbour lands flush rather than one grid step off.
 */
export function snapTargets(steps: FlowStep[], exceptId: string): number[] {
  return steps
    .filter((s) => s.id !== exceptId)
    .flatMap((s) => [s.startMs, s.startMs + s.durationMs])
}

/** The nearest snap target within SNAP_MS, else the value rounded to the grid. */
export function snap(value: number, targets: number[]): number {
  let best = Infinity
  let hit = value
  for (const t of targets) {
    const d = Math.abs(t - value)
    if (d < best) {
      best = d
      hit = t
    }
  }
  return best <= SNAP_MS ? hit : Math.round(value / GRID_MS) * GRID_MS
}

/** What a drag on a beat's span bar is changing. */
export type DragMode = 'move' | 'resize' | 'resize-start'

/**
 * A beat's new timing after dragging by `deltaMs`. Moving shifts the whole span; `resize`
 * holds the start and moves the end; `resize-start` holds the end and moves the start, so
 * a beat can be trimmed from either side. All clamp so a beat can neither start before zero
 * nor shrink below one grid step.
 */
export function dragStep(
  step: FlowStep,
  mode: DragMode,
  deltaMs: number,
  targets: number[],
): Pick<FlowStep, 'startMs' | 'durationMs'> {
  if (mode === 'move') {
    const startMs = Math.max(0, snap(step.startMs + deltaMs, targets))
    return { startMs, durationMs: step.durationMs }
  }
  if (mode === 'resize-start') {
    const end = step.startMs + step.durationMs
    // Dragging the left edge past the right one would invert the span, so stop a grid short.
    const startMs = Math.max(0, Math.min(snap(step.startMs + deltaMs, targets), end - GRID_MS))
    return { startMs, durationMs: end - startMs }
  }
  const end = snap(step.startMs + step.durationMs + deltaMs, targets)
  return { startMs: step.startMs, durationMs: Math.max(GRID_MS, end - step.startMs) }
}

/** Move the item at `from` to index `to`, as a drag-and-drop reorder does. */
export function reorder<T>(list: T[], from: number, to: number): T[] {
  if (from === to || from < 0 || from >= list.length) return list
  const out = [...list]
  const [moved] = out.splice(from, 1)
  out.splice(Math.max(0, Math.min(out.length, to)), 0, moved)
  return out
}

/**
 * Tick spacing that keeps a ruler readable at any zoom: the smallest "nice" step that
 * leaves ticks at least `minPx` apart.
 */
export function tickStep(totalMs: number, widthPx: number, minPx = 54): number {
  const steps = [100, 200, 500, 1000, 2000, 5000, 10_000, 30_000, 60_000]
  const perMs = widthPx / Math.max(1, totalMs)
  return steps.find((s) => s * perMs >= minPx) ?? steps[steps.length - 1]
}
