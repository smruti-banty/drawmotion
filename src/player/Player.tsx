import { useEffect, useRef } from 'react'
import type { ExcalidrawElement } from '@excalidraw/excalidraw/element/types'
import type { AnimDoc } from '../types'
import { totalDuration } from '../anim/evaluate'
import { renderFrame, type RenderAppState } from './renderFrame'

interface Props {
  elements: ExcalidrawElement[]
  appState: RenderAppState
  doc: AnimDoc
  playing: boolean
  timeMs: number
  onTime: (t: number) => void
  onEnded: () => void
}

export default function Player({ elements, appState, doc, playing, timeMs, onTime, onEnded }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const raf = useRef(0)
  const timeRef = useRef(timeMs)
  const rendering = useRef(false)
  const pending = useRef<number | null>(null)
  timeRef.current = timeMs

  // Playback clock. Reads time from a ref so the loop isn't restarted every frame.
  useEffect(() => {
    if (!playing) return
    const duration = totalDuration(elements, doc)
    let last = performance.now()
    const tick = (ts: number) => {
      const next = timeRef.current + (ts - last)
      last = ts
      if (next >= duration) {
        // Looping has to keep the rAF chain alive here: bouncing time back to 0 from the
        // parent would not restart this effect, so playback would silently stall at 0.
        if (doc.loop) {
          timeRef.current = 0
          onTime(0)
          raf.current = requestAnimationFrame(tick)
          return
        }
        onTime(duration)
        onEnded()
        return
      }
      onTime(next)
      raf.current = requestAnimationFrame(tick)
    }
    raf.current = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf.current)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, doc, elements])

  // Render loop: coalesce requests so a slow frame drops rather than queues up.
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    pending.current = timeMs
    if (rendering.current) return

    const drain = async () => {
      rendering.current = true
      while (pending.current !== null) {
        const t = pending.current
        pending.current = null
        const size = {
          width: Math.max(1, Math.round(canvas.clientWidth * devicePixelRatio)),
          height: Math.max(1, Math.round(canvas.clientHeight * devicePixelRatio)),
        }
        try {
          await renderFrame(canvas, elements, appState, doc, t, size)
        } catch (err) {
          console.error('renderFrame failed', err)
          break
        }
      }
      rendering.current = false
    }
    void drain()
  }, [elements, appState, doc, timeMs])

  return <canvas ref={canvasRef} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }} />
}
