import { Muxer, ArrayBufferTarget } from 'mp4-muxer'
import type { ExcalidrawElement } from '@excalidraw/excalidraw/element/types'
import type { AnimDoc } from '../types'
import type { RenderAppState } from '../player/renderFrame'
import { renderFrames, type FrameOpts } from './frames'
import { downloadBlob, safeFilename } from './download'

export const canUseWebCodecs = () =>
  typeof VideoEncoder !== 'undefined' && typeof VideoFrame !== 'undefined'

/** H.264 requires even dimensions. */
const even = (n: number) => (n % 2 === 0 ? n : n - 1)

async function exportMp4(
  elements: ExcalidrawElement[],
  appState: RenderAppState,
  doc: AnimDoc,
  opts: FrameOpts,
  name: string,
  onProgress?: (p: number) => void,
): Promise<void> {
  const width = even(opts.width)
  const height = even(opts.height)
  const muxer = new Muxer({
    target: new ArrayBufferTarget(),
    video: { codec: 'avc', width, height, frameRate: opts.fps },
    fastStart: 'in-memory',
  })

  let encodeError: unknown = null
  const encoder = new VideoEncoder({
    output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
    error: (e) => {
      encodeError = e
    },
  })
  encoder.configure({ codec: 'avc1.4d0028', width, height, bitrate: 4_000_000, framerate: opts.fps })

  const frameDurationUs = Math.round(1_000_000 / opts.fps)
  await renderFrames(elements, appState, doc, { ...opts, width, height }, async (canvas, i, total) => {
    if (encodeError) throw encodeError
    const frame = new VideoFrame(canvas, { timestamp: i * frameDurationUs, duration: frameDurationUs })
    encoder.encode(frame, { keyFrame: i % (opts.fps * 2) === 0 })
    frame.close()
    onProgress?.((i + 1) / total)
    // Keep the encoder queue short so memory stays bounded on long animations.
    while (encoder.encodeQueueSize > 10) await new Promise((r) => setTimeout(r, 0))
  })

  await encoder.flush()
  encoder.close()
  if (encodeError) throw encodeError
  muxer.finalize()
  const { buffer } = muxer.target
  downloadBlob(new Blob([buffer], { type: 'video/mp4' }), safeFilename(name, 'mp4'))
}

/** ponytail: MediaRecorder records in real time — only used where WebCodecs is missing. */
async function exportWebm(
  elements: ExcalidrawElement[],
  appState: RenderAppState,
  doc: AnimDoc,
  opts: FrameOpts,
  name: string,
  onProgress?: (p: number) => void,
): Promise<void> {
  const canvas = document.createElement('canvas')
  canvas.width = opts.width
  canvas.height = opts.height
  const ctx = canvas.getContext('2d')!
  const stream = canvas.captureStream(opts.fps)
  const chunks: Blob[] = []
  const rec = new MediaRecorder(stream, { mimeType: 'video/webm' })
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data)
  const stopped = new Promise<void>((res) => (rec.onstop = () => res()))
  rec.start()

  await renderFrames(elements, appState, doc, opts, async (frameCanvas, i, total) => {
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(frameCanvas, 0, 0, canvas.width, canvas.height)
    onProgress?.((i + 1) / total)
    await new Promise((r) => setTimeout(r, 1000 / opts.fps))
  })

  rec.stop()
  await stopped
  downloadBlob(new Blob(chunks, { type: 'video/webm' }), safeFilename(name, 'webm'))
}

export function exportVideo(
  elements: ExcalidrawElement[],
  appState: RenderAppState,
  doc: AnimDoc,
  opts: FrameOpts,
  name: string,
  onProgress?: (p: number) => void,
): Promise<void> {
  return canUseWebCodecs()
    ? exportMp4(elements, appState, doc, opts, name, onProgress)
    : exportWebm(elements, appState, doc, opts, name, onProgress)
}
