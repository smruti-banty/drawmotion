import type { ExcalidrawElement } from '@excalidraw/excalidraw/element/types'
import type { FlowFrame } from '../anim/flow'
import { pathPoints } from '../anim/flow'
import { project, type Camera } from './camera'

/** Turn #rrggbb into rgba() at the given alpha. */
function rgba(hex: string, alpha: number): string {
  const h = hex.replace('#', '')
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16)
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`
}

/**
 * Amber-style glow around a highlighted element: a few progressively wider,
 * fainter strokes around its rect. ponytail: rect only — a real outline trace per
 * element type is the upgrade if ellipses look boxy.
 */
export function paintGlow(
  ctx: CanvasRenderingContext2D,
  elements: ExcalidrawElement[],
  frame: FlowFrame,
  cam: Camera,
): void {
  if (frame.glow.size === 0) return
  const byId = new Map(elements.map((e) => [e.id, e]))
  ctx.save()
  for (const [id, { amount, color }] of frame.glow) {
    const el = byId.get(id)
    if (!el || amount <= 0.01) continue
    const r = project({ minX: el.x, minY: el.y, maxX: el.x + el.width, maxY: el.y + el.height }, cam)
    const radius = Math.min(12 * cam.scale, r.w / 2, r.h / 2)
    for (const [width, alpha] of [
      [14, 0.1],
      [8, 0.18],
      [3, 0.55],
    ] as const) {
      ctx.strokeStyle = rgba(color, alpha * amount)
      ctx.lineWidth = width * Math.max(0.6, cam.scale)
      ctx.beginPath()
      ctx.roundRect(r.x, r.y, r.w, r.h, radius)
      ctx.stroke()
    }
  }
  ctx.restore()
}

/** The dash pattern, in element units: a dash then a gap. */
const TRACE_DASH = [10, 8] as const

/**
 * Marching dashes over an element's own outline — the "flowing pipe" look. Lines and
 * arrows flow along their path; closed shapes get a travelling border. The offset comes
 * from the animation clock, not wall time, so exported frames match the preview.
 */
export function paintTraces(
  ctx: CanvasRenderingContext2D,
  elements: ExcalidrawElement[],
  frame: FlowFrame,
  cam: Camera,
): void {
  if (frame.traces.length === 0) return
  const byId = new Map(elements.map((e) => [e.id, e]))
  ctx.save()
  ctx.lineCap = 'butt'
  for (const t of frame.traces) {
    const el = byId.get(t.elementId)
    if (!el || t.alpha <= 0.01) continue
    const s = Math.max(0.4, cam.scale)

    ctx.beginPath()
    const pts = pathPoints(el)
    const isPath = pts.length >= 2 && (pts[0][0] !== pts[1][0] || pts[0][1] !== pts[1][1])
    if (isPath) {
      pts.forEach(([px, py], i) => {
        const x = px * cam.scale + cam.offsetX
        const y = py * cam.scale + cam.offsetY
        if (i === 0) ctx.moveTo(x, y)
        else ctx.lineTo(x, y)
      })
    } else {
      // A shape has no path of its own, so trace its bounding border instead.
      const r = project({ minX: el.x, minY: el.y, maxX: el.x + el.width, maxY: el.y + el.height }, cam)
      const radius = Math.min(10 * cam.scale, r.w / 2, r.h / 2)
      ctx.roundRect(r.x, r.y, r.w, r.h, radius)
      ctx.closePath()
    }

    ctx.setLineDash(TRACE_DASH.map((d) => d * s))
    ctx.lineDashOffset = t.offset * s
    // A soft wide pass under a bright thin one, so the dashes glow like the reference.
    for (const [width, alpha] of [
      [7, 0.2],
      [2.6, 1],
    ] as const) {
      ctx.strokeStyle = rgba(t.color, alpha * t.alpha)
      ctx.lineWidth = width * s
      ctx.stroke()
    }
  }
  ctx.setLineDash([])
  ctx.restore()
}

const PILL_FONT = 12

/**
 * Travelling packets: a labelled pill (or a glowing dot when unlabelled) with a
 * comet trail behind it, oriented along the path.
 */
export function paintPackets(ctx: CanvasRenderingContext2D, frame: FlowFrame, cam: Camera): void {
  for (const p of frame.packets) {
    if (p.alpha <= 0.01) continue
    const x = p.at.x * cam.scale + cam.offsetX
    const y = p.at.y * cam.scale + cam.offsetY
    const s = Math.max(0.5, cam.scale)

    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(p.at.angle)

    // comet trail behind the packet
    const trail = 46 * s
    const grad = ctx.createLinearGradient(-trail, 0, 0, 0)
    grad.addColorStop(0, rgba(p.color, 0))
    grad.addColorStop(1, rgba(p.color, 0.55 * p.alpha))
    ctx.fillStyle = grad
    ctx.beginPath()
    ctx.moveTo(-trail, 0)
    ctx.lineTo(0, -7 * s)
    ctx.lineTo(0, 7 * s)
    ctx.closePath()
    ctx.fill()

    if (p.label) {
      ctx.font = `600 ${PILL_FONT * s}px system-ui, sans-serif`
      const padX = 9 * s
      const w = ctx.measureText(p.label).width + padX * 2
      const h = PILL_FONT * s + 10 * s
      ctx.shadowColor = rgba(p.color, 0.9 * p.alpha)
      ctx.shadowBlur = 18 * s
      ctx.fillStyle = rgba(p.color, 0.92 * p.alpha)
      ctx.beginPath()
      ctx.roundRect(-w / 2, -h / 2, w, h, h / 2)
      ctx.fill()
      ctx.shadowBlur = 0
      // Keep label text upright even when the path runs right-to-left.
      const flip = Math.abs(p.at.angle) > Math.PI / 2
      if (flip) ctx.rotate(Math.PI)
      ctx.fillStyle = `rgba(20, 20, 24, ${p.alpha})`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(p.label, 0, 0)
    } else {
      const r = 8 * s
      ctx.shadowColor = rgba(p.color, 0.95 * p.alpha)
      ctx.shadowBlur = 24 * s
      ctx.fillStyle = rgba(p.color, p.alpha)
      ctx.beginPath()
      ctx.arc(0, 0, r, 0, Math.PI * 2)
      ctx.fill()
      ctx.shadowBlur = 0
      ctx.fillStyle = `rgba(255, 255, 255, ${0.85 * p.alpha})`
      ctx.beginPath()
      ctx.arc(0, 0, r * 0.45, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.restore()
  }
}
