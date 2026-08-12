import type { ExcalidrawElement } from '@excalidraw/excalidraw/element/types'
import type { AnimDoc } from '../types'
import { renderFrame, type RenderAppState } from '../player/renderFrame'
import { downloadBlob, safeFilename } from './download'

/** Exports the frame at `timeMs`, so what you see on the scrubber is what you get. */
export async function exportStill(
  elements: ExcalidrawElement[],
  appState: RenderAppState,
  doc: AnimDoc,
  timeMs: number,
  format: 'png' | 'jpeg',
  size: { width: number; height: number },
  name: string,
): Promise<void> {
  const canvas = document.createElement('canvas')
  await renderFrame(canvas, elements, appState, doc, timeMs, size)
  const blob = await new Promise<Blob | null>((res) =>
    canvas.toBlob(res, format === 'png' ? 'image/png' : 'image/jpeg', 0.92),
  )
  if (!blob) throw new Error('Could not encode the image')
  downloadBlob(blob, safeFilename(name, format === 'png' ? 'png' : 'jpg'))
}
