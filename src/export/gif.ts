import { GIFEncoder, quantize, applyPalette } from 'gifenc'
import type { ExcalidrawElement } from '@excalidraw/excalidraw/element/types'
import type { AnimDoc } from '../types'
import type { RenderAppState } from '../player/renderFrame'
import { renderFrames, type FrameOpts } from './frames'
import { downloadBlob, safeFilename } from './download'

export async function exportGif(
  elements: ExcalidrawElement[],
  appState: RenderAppState,
  doc: AnimDoc,
  opts: FrameOpts,
  name: string,
  onProgress?: (p: number) => void,
): Promise<void> {
  const gif = GIFEncoder()
  const delay = Math.round(1000 / opts.fps)

  await renderFrames(elements, appState, doc, opts, async (canvas, i, total) => {
    const ctx = canvas.getContext('2d')!
    const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height)
    const palette = quantize(data, 256)
    const index = applyPalette(data, palette)
    // repeat is read from the first frame: 0 loops forever, -1 plays once.
    gif.writeFrame(index, canvas.width, canvas.height, {
      palette,
      delay,
      ...(i === 0 ? { repeat: doc.loop ? 0 : -1 } : {}),
    })
    onProgress?.((i + 1) / total)
  })

  gif.finish()
  downloadBlob(new Blob([gif.bytesView()], { type: 'image/gif' }), safeFilename(name, 'gif'))
}
