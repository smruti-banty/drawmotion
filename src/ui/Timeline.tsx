import type { ExcalidrawElement } from '@excalidraw/excalidraw/element/types'
import type { AnimDoc, ElementTrack, TrackProp } from '../types'

interface Props {
  doc: AnimDoc
  onDoc: (doc: AnimDoc) => void
  elements: ExcalidrawElement[]
  selectedIds: string[]
  timeMs: number
  onTime: (t: number) => void
}

const PROPS: TrackProp[] = ['x', 'y', 'scale', 'angle', 'opacity']

const currentValue = (el: ExcalidrawElement, prop: TrackProp): number => {
  switch (prop) {
    case 'x':
      return el.x
    case 'y':
      return el.y
    case 'scale':
      return 1
    case 'angle':
      return el.angle
    case 'opacity':
      return el.opacity
  }
}

export default function Timeline({ doc, onDoc, elements, selectedIds, timeMs, onTime }: Props) {
  const byId = new Map(elements.map((e) => [e.id, e]))
  const trackedIds = doc.tracks.map((t) => t.elementId)
  const tracked = new Set(trackedIds)
  const rows = [...trackedIds, ...selectedIds.filter((id) => !tracked.has(id))]

  const addKey = (elementId: string, prop: TrackProp) => {
    const el = byId.get(elementId)
    if (!el) return
    const value = currentValue(el, prop)
    const stamp = { timeMs, value, easing: 'easeInOut' as const }
    const tracks: ElementTrack[] = doc.tracks.some((t) => t.elementId === elementId)
      ? doc.tracks.map((t) => {
          if (t.elementId !== elementId) return t
          const keys = [...(t.props[prop] ?? []).filter((k) => k.timeMs !== timeMs), stamp].sort(
            (a, b) => a.timeMs - b.timeMs,
          )
          return { ...t, props: { ...t.props, [prop]: keys } }
        })
      : [...doc.tracks, { elementId, props: { [prop]: [stamp] } }]
    onDoc({ ...doc, tracks })
  }

  const clearTrack = (elementId: string) =>
    onDoc({ ...doc, tracks: doc.tracks.filter((t) => t.elementId !== elementId) })

  if (rows.length === 0) {
    return <div className="dm-timeline">Select an element on the canvas, then key a property below.</div>
  }

  const pct = (t: number) => (t / Math.max(1, doc.timelineDurationMs)) * 100

  return (
    <div className="dm-timeline">
      {rows.map((id) => {
        const track = doc.tracks.find((t) => t.elementId === id)
        const el = byId.get(id)
        return (
          <div key={id} className="dm-track">
            <span className="dm-track-name">
              {el ? el.type : 'missing'} {id.slice(0, 4)}
            </span>
            {PROPS.map((prop) => (
              <button
                key={prop}
                onClick={() => addKey(id, prop)}
                title={`Key ${prop} at ${(timeMs / 1000).toFixed(2)}s`}
              >
                {prop}
                {track?.props[prop]?.length ? ` ${track.props[prop]!.length}` : ''}
              </button>
            ))}
            <div className="dm-keys">
              <div className="dm-playhead" style={{ left: `${pct(timeMs)}%` }} />
              {PROPS.flatMap((prop) =>
                (track?.props[prop] ?? []).map((k) => (
                  <button
                    key={`${prop}-${k.timeMs}`}
                    className="dm-key"
                    style={{ left: `${pct(k.timeMs)}%` }}
                    onClick={() => onTime(k.timeMs)}
                    title={`${prop} @ ${(k.timeMs / 1000).toFixed(2)}s = ${k.value.toFixed(1)}`}
                  />
                )),
              )}
            </div>
            {track && (
              <button onClick={() => clearTrack(id)} title="Remove all keyframes for this element">
                ✕
              </button>
            )}
          </div>
        )
      })}
    </div>
  )
}
