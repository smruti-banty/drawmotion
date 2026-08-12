import { exportToCanvas } from '@excalidraw/excalidraw'
import type { ExcalidrawElement, NonDeleted } from '@excalidraw/excalidraw/element/types'
import type { AnimDoc } from '../types'
import { animTime, evaluate } from '../anim/evaluate'
import { evaluateFlow } from '../anim/flow'
import { animationBounds, boundsOf, fitCamera, project } from './camera'
import { paintGlow, paintPackets, paintTraces } from './overlay'

export interface RenderAppState {
  viewBackgroundColor: string
}

/**
 * The colour excalidraw actually paints for `bg`. In dark mode it maps the canvas colour
 * through its own inversion, so asking it (once per colour) keeps the preview and the
 * editor identical without re-deriving its colour maths here.
 */
const bgCache = new Map<string, string>()
async function backgroundFor(bg: string, dark: boolean): Promise<string> {
  if (!dark) return bg
  const hit = bgCache.get(bg)
  if (hit) return hit
  const probe = await exportToCanvas({
    elements: [],
    appState: { viewBackgroundColor: bg, exportBackground: true, exportWithDarkMode: true },
    files: null,
    exportPadding: 1,
    getDimensions: () => ({ width: 4, height: 4, scale: 1 }),
  })
  const [r, g, b] = probe.getContext('2d')!.getImageData(1, 1, 1, 1).data
  const out = `rgb(${r},${g},${b})`
  bgCache.set(bg, out)
  return out
}

/**
 * A partially-drawn element is clipped to a growing left-to-right band, which reads as
 * a pen wipe for every element type.
 * ponytail: real per-type stroke dashing is the upgrade path if the wipe looks wrong.
 */
function wipeRect(el: ExcalidrawElement, progress: number) {
  const pad = Math.max(el.width, el.height) * 0.12 + 6
  return {
    minX: el.x - pad,
    minY: el.y - pad,
    maxX: el.x - pad + (el.width + pad * 2) * progress,
    maxY: el.y + el.height + pad,
  }
}

export async function renderFrame(
  target: HTMLCanvasElement,
  elements: ExcalidrawElement[],
  appState: RenderAppState,
  doc: AnimDoc,
  timeMs: number,
  size: { width: number; height: number },
): Promise<void> {
  const ctx = target.getContext('2d')!
  if (target.width !== size.width) target.width = size.width
  if (target.height !== size.height) target.height = size.height
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  // In dark mode the editor shows the canvas colour through excalidraw's invert filter, so
  // fill with the same darkened value or the preview reads pale where the editor is dark.
  ctx.fillStyle = await backgroundFor(appState.viewBackgroundColor, doc.theme === 'dark')
  ctx.fillRect(0, 0, size.width, size.height)

  const frame = evaluate(elements, doc, timeMs).filter((f) => f.drawProgress > 0)
  const world = animationBounds(elements, doc)
  if (frame.length === 0 || !world) return

  const cam = fitCamera(world, size)
  const partial = frame.filter((f) => f.drawProgress < 1)
  const settled = frame.filter((f) => f.drawProgress >= 1).map((f) => f.element)

  // Strokes bleed outside the element bounds (width, sloppiness), so export with a
  // margin and shift the destination by the same amount.
  const INK_PAD = 8

  const paint = async (els: ExcalidrawElement[], wipe?: { el: ExcalidrawElement; p: number }) => {
    if (els.length === 0) return
    // exportToCanvas calls getDimensions with the padded content size and draws the
    // content top-left at the scale we hand back — so ask for exactly the camera's
    // scale and the sub-canvas maps 1:1 onto the group's projected rect.
    const canvas = await exportToCanvas({
      elements: els as readonly NonDeleted<ExcalidrawElement>[],
      appState: {
        viewBackgroundColor: appState.viewBackgroundColor,
        exportBackground: false,
        // Without this, ink is always rendered for a light background, so a dark-theme
        // diagram exports washed out (and vice versa).
        exportWithDarkMode: doc.theme === 'dark',
      },
      files: null,
      exportPadding: INK_PAD,
      getDimensions: (w: number, h: number) => ({
        width: Math.max(1, Math.ceil(w * cam.scale)),
        height: Math.max(1, Math.ceil(h * cam.scale)),
        scale: cam.scale,
      }),
    })

    const b = boundsOf(els)
    const dest = project(
      { minX: b.minX - INK_PAD, minY: b.minY - INK_PAD, maxX: b.maxX + INK_PAD, maxY: b.maxY + INK_PAD },
      cam,
    )
    ctx.save()
    if (wipe) {
      const r = project(wipeRect(wipe.el, wipe.p), cam)
      ctx.beginPath()
      ctx.rect(r.x, r.y, r.w, r.h)
      ctx.clip()
    }
    ctx.drawImage(canvas, dest.x, dest.y)
    ctx.restore()
  }

  await paint(settled)
  for (const p of partial) await paint([p.element], { el: p.element, p: p.drawProgress })

  if (doc.mode === 'flow') {
    // Same mapping evaluate() used, so overlays and elements share one clock.
    const flow = evaluateFlow(elements, doc.flow, animTime(elements, doc, timeMs))
    const painted = frame.map((f) => f.element)
    paintGlow(ctx, painted, flow, cam)
    paintTraces(ctx, painted, flow, cam)
    paintPackets(ctx, flow, cam)
  }
}
