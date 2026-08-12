import type { ExcalidrawElement } from '@excalidraw/excalidraw/element/types'
import type { Scene } from '../types'
import { clamp01, ease, lerp } from './tween'

export interface SceneElement {
  element: ExcalidrawElement
  /** 1 = fully drawn; <1 means the element is still being revealed. */
  drawProgress: number
}

export function diffScenes(from: Scene, to: Scene) {
  const fromIds = new Set(from.elements.map((e) => e.id))
  const toIds = new Set(to.elements.map((e) => e.id))
  return {
    moved: to.elements.filter((e) => fromIds.has(e.id)).map((e) => e.id),
    entering: to.elements.filter((e) => !fromIds.has(e.id)).map((e) => e.id),
    leaving: from.elements.filter((e) => !toIds.has(e.id)).map((e) => e.id),
  }
}

export function scenesDuration(scenes: Scene[]): number {
  if (scenes.length === 0) return 0
  return scenes.reduce((sum, s, i) => sum + (i === 0 ? 0 : s.transitionMs) + s.holdMs, 0)
}

/** Which segment of the scene timeline t falls in, and how far through it. */
function locate(scenes: Scene[], timeMs: number) {
  let cursor = 0
  for (let i = 0; i < scenes.length; i++) {
    if (i > 0) {
      const t = scenes[i].transitionMs
      if (timeMs < cursor + t) {
        return { kind: 'transition' as const, index: i, p: t === 0 ? 1 : (timeMs - cursor) / t }
      }
      cursor += t
    }
    const h = scenes[i].holdMs
    if (timeMs < cursor + h || i === scenes.length - 1) {
      return { kind: 'hold' as const, index: i, p: 0 }
    }
    cursor += h
  }
  return { kind: 'hold' as const, index: scenes.length - 1, p: 0 }
}

const settled = (elements: ExcalidrawElement[]): SceneElement[] =>
  elements.map((element) => ({ element, drawProgress: 1 }))

export function evaluateScenes(scenes: Scene[], timeMs: number): SceneElement[] {
  if (scenes.length === 0) return []
  const at = locate(scenes, Math.max(0, timeMs))
  if (at.kind === 'hold') return settled(scenes[at.index].elements)

  const from = scenes[at.index - 1]
  const to = scenes[at.index]
  const p = ease('easeInOut', clamp01(at.p))
  const fromById = new Map(from.elements.map((e) => [e.id, e]))
  const toById = new Map(to.elements.map((e) => [e.id, e]))
  const { leaving } = diffScenes(from, to)
  const out: SceneElement[] = []

  for (const target of to.elements) {
    const prev = fromById.get(target.id)
    if (!prev) {
      out.push({ element: target, drawProgress: clamp01(at.p) })
      continue
    }
    out.push({
      element: {
        ...target,
        x: lerp(prev.x, target.x, p),
        y: lerp(prev.y, target.y, p),
        width: lerp(prev.width, target.width, p),
        height: lerp(prev.height, target.height, p),
        angle: lerp(prev.angle, target.angle, p) as ExcalidrawElement['angle'],
        opacity: lerp(prev.opacity, target.opacity, p),
      } as ExcalidrawElement,
      drawProgress: 1,
    })
  }

  for (const id of leaving) {
    const prev = fromById.get(id)
    if (!prev || toById.has(id) || p >= 1) continue
    out.push({ element: { ...prev, opacity: lerp(prev.opacity, 0, p) } as ExcalidrawElement, drawProgress: 1 })
  }

  return out
}
