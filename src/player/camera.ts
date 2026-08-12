import type { ExcalidrawElement } from '@excalidraw/excalidraw/element/types'
import type { AnimDoc } from '../types'

export interface Bounds {
  minX: number
  minY: number
  maxX: number
  maxY: number
}

/**
 * Bounds of the whole animation, so the camera never jumps between frames. Covers
 * every scene snapshot and every keyframed position, not just where things sit now.
 */
export function animationBounds(elements: ExcalidrawElement[], doc: AnimDoc): Bounds | null {
  if (doc.mode === 'scenes') {
    const all = doc.scenes.flatMap((s) => s.elements)
    return all.length === 0 ? null : boundsOf(all)
  }

  const live = elements.filter((e) => !e.isDeleted)
  if (live.length === 0) return null
  const base = boundsOf(live)
  // Flow only pops elements by 18% about their centre; a flat margin covers it plus
  // the packet pills, which ride on top of arrows already inside the bounds.
  if (doc.mode === 'flow') {
    const m = Math.max(24, (base.maxX - base.minX) * 0.04)
    return { minX: base.minX - m, minY: base.minY - m, maxX: base.maxX + m, maxY: base.maxY + m }
  }
  if (doc.mode !== 'timeline') return base

  // Widen by the extremes each track reaches, so keyframed motion stays in frame.
  const byId = new Map(live.map((e) => [e.id, e]))
  let b = base
  for (const track of doc.tracks) {
    const el = byId.get(track.elementId)
    if (!el) continue
    const xs = track.props.x?.map((k) => k.value) ?? [el.x]
    const ys = track.props.y?.map((k) => k.value) ?? [el.y]
    const scales = track.props.scale?.map((k) => k.value) ?? [1]
    const maxScale = Math.max(...scales, 1)
    const w = el.width * maxScale
    const h = el.height * maxScale
    b = {
      minX: Math.min(b.minX, ...xs),
      minY: Math.min(b.minY, ...ys),
      maxX: Math.max(b.maxX, ...xs.map((x) => x + w)),
      maxY: Math.max(b.maxY, ...ys.map((y) => y + h)),
    }
  }
  return b
}

export function boundsOf(elements: readonly ExcalidrawElement[]): Bounds {
  return elements.reduce<Bounds>(
    (b, e) => ({
      minX: Math.min(b.minX, e.x),
      minY: Math.min(b.minY, e.y),
      maxX: Math.max(b.maxX, e.x + e.width),
      maxY: Math.max(b.maxY, e.y + e.height),
    }),
    { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity },
  )
}

export interface Camera {
  scale: number
  offsetX: number
  offsetY: number
}

/** Letterbox the padded world rect into the canvas. */
export function fitCamera(bounds: Bounds, size: { width: number; height: number }, pad = 40): Camera {
  const worldW = bounds.maxX - bounds.minX + pad * 2
  const worldH = bounds.maxY - bounds.minY + pad * 2
  const scale = Math.min(size.width / worldW, size.height / worldH)
  return {
    scale,
    offsetX: (size.width - worldW * scale) / 2 - (bounds.minX - pad) * scale,
    offsetY: (size.height - worldH * scale) / 2 - (bounds.minY - pad) * scale,
  }
}

/** Where a world rect lands on the canvas. */
export const project = (b: Bounds, cam: Camera) => ({
  x: b.minX * cam.scale + cam.offsetX,
  y: b.minY * cam.scale + cam.offsetY,
  w: (b.maxX - b.minX) * cam.scale,
  h: (b.maxY - b.minY) * cam.scale,
})
