import type { ExcalidrawElement } from '@excalidraw/excalidraw/element/types'
import type { AnimDoc } from '../types'
import { totalDuration } from '../anim/evaluate'
import { renderFrame, type RenderAppState } from '../player/renderFrame'
import { frameTimes } from './frameTimes'

export { frameTimes }

export interface FrameOpts {
  fps: number
  width: number
  height: number
}

/** Offline frame render — deterministic, independent of machine speed. */
export async function renderFrames(
  elements: ExcalidrawElement[],
  appState: RenderAppState,
  doc: AnimDoc,
  opts: FrameOpts,
  onFrame: (canvas: HTMLCanvasElement, index: number, total: number) => Promise<void>,
): Promise<void> {
  const times = frameTimes(totalDuration(elements, doc), opts.fps)
  const canvas = document.createElement('canvas')
  for (let i = 0; i < times.length; i++) {
    await renderFrame(canvas, elements, appState, doc, times[i], { width: opts.width, height: opts.height })
    await onFrame(canvas, i, times.length)
  }
}
