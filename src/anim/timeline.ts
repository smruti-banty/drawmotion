import type { ExcalidrawElement } from '@excalidraw/excalidraw/element/types'
import type { ElementTrack, Keyframe, Scene } from '../types'
import type { SceneElement } from './scenes'
import { sampleTrack } from './tween'

export function applyTracks(
  elements: ExcalidrawElement[],
  tracks: ElementTrack[],
  timeMs: number,
): SceneElement[] {
  const byId = new Map(tracks.map((t) => [t.elementId, t]))
  return elements.map((element) => {
    const track = byId.get(element.id)
    if (!track) return { element, drawProgress: 1 }

    const kx = sampleTrack(track.props.x ?? [], timeMs)
    const ky = sampleTrack(track.props.y ?? [], timeMs)
    const scale = sampleTrack(track.props.scale ?? [], timeMs)
    const angle = sampleTrack(track.props.angle ?? [], timeMs)
    const opacity = sampleTrack(track.props.opacity ?? [], timeMs)

    let { x, y, width, height } = element
    if (kx !== undefined) x = kx
    if (ky !== undefined) y = ky
    if (scale !== undefined) {
      const cx = x + width / 2
      const cy = y + height / 2
      width = element.width * scale
      height = element.height * scale
      x = cx - width / 2
      y = cy - height / 2
    }

    return {
      element: {
        ...element,
        x,
        y,
        width,
        height,
        angle: (angle ?? element.angle) as ExcalidrawElement['angle'],
        opacity: opacity ?? element.opacity,
      } as ExcalidrawElement,
      drawProgress: 1,
    }
  })
}

const key = (timeMs: number, value: number): Keyframe => ({ timeMs, value, easing: 'easeInOut' })

/** Compile scene snapshots into keyframe tracks so scene work survives a mode switch. */
export function scenesToTracks(scenes: Scene[]): ElementTrack[] {
  const tracks: Record<string, ElementTrack> = {}
  let cursor = 0
  scenes.forEach((scene, i) => {
    if (i > 0) cursor += scene.transitionMs
    for (const el of scene.elements) {
      const track = (tracks[el.id] ??= { elementId: el.id, props: {} })
      ;(track.props.x ??= []).push(key(cursor, el.x))
      ;(track.props.y ??= []).push(key(cursor, el.y))
      ;(track.props.opacity ??= []).push(key(cursor, el.opacity))
    }
    cursor += scene.holdMs
  })
  return Object.values(tracks)
}
