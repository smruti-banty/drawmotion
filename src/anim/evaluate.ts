import type { ExcalidrawElement } from '@excalidraw/excalidraw/element/types'
import type { AnimDoc } from '../types'
import { drawInDuration, drawInProgress, revealOrder } from './drawin'
import { evaluateFlow, flowDuration, flowElements } from './flow'
import { evaluateScenes, scenesDuration, type SceneElement } from './scenes'
import { applyTracks } from './timeline'

const visible = (elements: ExcalidrawElement[]) => elements.filter((e) => !e.isDeleted)

/** Animation length before the end hold and the speed dial are applied. */
function rawDuration(elements: ExcalidrawElement[], doc: AnimDoc): number {
  switch (doc.mode) {
    case 'drawin':
      return drawInDuration(visible(elements).length, doc.drawin)
    case 'scenes':
      return scenesDuration(doc.scenes)
    case 'timeline':
      return doc.timelineDurationMs
    case 'flow':
      return flowDuration(doc.flow)
  }
}

/** Guard against a zero or negative dial making time meaningless. */
const rate = (doc: AnimDoc) => (doc.speed > 0 ? doc.speed : 1)

export function totalDuration(elements: ExcalidrawElement[], doc: AnimDoc): number {
  const hold = Math.max(0, doc.endHoldMs ?? 0)
  return (rawDuration(elements, doc) + hold) / rate(doc)
}

/**
 * Playback time → animation time. The speed dial scales it, and the end hold clamps it to
 * the last frame so the ending sits still instead of animating past. Overlay painters must
 * use this too, or packets would drift out of sync with the elements they ride.
 */
export function animTime(elements: ExcalidrawElement[], doc: AnimDoc, timeMs: number): number {
  return Math.min(timeMs * rate(doc), rawDuration(elements, doc))
}

/** The only animation entry point: pure, so player and exporters agree frame-for-frame. */
export function evaluate(
  elements: ExcalidrawElement[],
  doc: AnimDoc,
  playbackMs: number,
): SceneElement[] {
  const live = visible(elements)
  const timeMs = animTime(elements, doc, playbackMs)
  switch (doc.mode) {
    case 'drawin': {
      const order = revealOrder(
        live.map((e) => e.id),
        doc.drawin,
      )
      const progress = drawInProgress(order, doc.drawin, timeMs)
      return live.map((element) => ({ element, drawProgress: progress.get(element.id) ?? 1 }))
    }
    case 'scenes':
      return evaluateScenes(doc.scenes, timeMs)
    case 'timeline':
      return applyTracks(live, doc.tracks, timeMs)
    case 'flow':
      return flowElements(live, evaluateFlow(live, doc.flow, timeMs))
  }
}
