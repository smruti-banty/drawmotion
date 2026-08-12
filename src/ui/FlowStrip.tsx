import { useEffect, useRef, useState } from 'react'
import type { ExcalidrawElement } from '@excalidraw/excalidraw/element/types'
import type { AnimDoc, FlowKind, FlowStep, Keyframe } from '../types'
import { flowDuration, TRACE_SPEED } from '../anim/flow'
import { dragStep, reorder, snapTargets, tickStep, type DragMode } from './dragTime'

interface Props {
  doc: AnimDoc
  onDoc: (doc: AnimDoc) => void
  elements: ExcalidrawElement[]
  selectedIds: string[]
  timeMs: number
  onTime: (t: number) => void
  /** Park the playhead at a time and show the preview, so the frame is actually visible. */
  onPreviewAt: (t: number) => void
}

const KINDS: { id: FlowKind; label: string; hint: string }[] = [
  { id: 'packet', label: 'Packet', hint: 'A labelled pill travels along the arrow' },
  { id: 'trace', label: 'Trace', hint: 'Dashes march along the element itself, like a flowing pipe' },
  { id: 'draw', label: 'Draw', hint: 'The element draws itself in' },
  { id: 'pulse', label: 'Glow', hint: 'The element glows, then settles' },
  { id: 'pop', label: 'Pop', hint: 'The element swells and settles' },
  { id: 'focus', label: 'Focus', hint: 'Dim everything else so this element is the subject' },
]

const COLORS = ['#4dd0e1', '#66bb6a', '#ab7cf7', '#ffa726', '#ef5350', '#ffffff']

const EASINGS: Keyframe['easing'][] = ['easeInOut', 'linear', 'easeIn', 'easeOut']

/** Beats whose motion has a direction worth easing. */
const EASED: FlowKind[] = ['packet', 'draw', 'pulse', 'pop']

const stepId = () => `f_${Date.now().toString(36)}_${Math.floor(Math.random() * 1e6).toString(36)}`

/** A short human label for an element, so steps are identifiable. */
export function describe(el: ExcalidrawElement): string {
  const text = (el as { text?: string }).text?.trim()
  if (text) return text.slice(0, 18)
  return `${el.type} ${el.id.slice(0, 4)}`
}

const fmt = (ms: number) => `${(ms / 1000).toFixed(ms % 1000 === 0 ? 0 : 1)}s`

export default function FlowStrip({
  doc,
  onDoc,
  elements,
  selectedIds,
  timeMs,
  onTime,
  onPreviewAt,
}: Props) {
  const byId = new Map(elements.map((e) => [e.id, e]))
  // Beats stay in list order — that is what dragging a row changes, and what Chain re-times.
  const steps = doc.flow
  const total = Math.max(1, flowDuration(doc.flow))
  const [drag, setDrag] = useState<string | null>(null)
  const [railW, setRailW] = useState(620)
  const railRef = useRef<HTMLDivElement>(null)

  // The rail is a share of the panel width, so it moves with the window.
  useEffect(() => {
    const rail = railRef.current
    if (!rail) return
    const ro = new ResizeObserver(([e]) => setRailW(e.contentRect.width))
    ro.observe(rail)
    return () => ro.disconnect()
  }, [steps.length > 0])

  const setSteps = (flow: FlowStep[]) => onDoc({ ...doc, flow })
  const patch = (id: string, over: Partial<FlowStep>) =>
    setSteps(doc.flow.map((s) => (s.id === id ? { ...s, ...over } : s)))

  const add = (kind: FlowKind) => {
    const startMs = Math.round(timeMs) || flowDuration(doc.flow)
    const created = selectedIds
      .filter((id) => byId.has(id))
      .map((elementId, i) => ({
        id: stepId() + i,
        elementId,
        kind,
        startMs: startMs + i * 200,
        durationMs: kind === 'packet' || kind === 'trace' ? 1200 : 600,
        color: COLORS[0],
        ...(kind === 'packet' ? { label: 'Request' } : {}),
      }))
    if (created.length === 0) return
    setSteps([...doc.flow, ...created])
  }

  /** Pixels per ms on the shared rail, for turning a drag distance into time. */
  const railMs = (px: number) => {
    const w = railRef.current?.clientWidth ?? 1
    return (px / w) * total
  }

  /** Drag a span bar: the body moves the beat, the right grip stretches it. */
  const beginDrag = (e: React.PointerEvent, step: FlowStep, mode: DragMode) => {
    e.preventDefault()
    e.stopPropagation()
    const startX = e.clientX
    const targets = snapTargets(doc.flow, step.id)
    const move = (ev: PointerEvent) =>
      patch(step.id, dragStep(step, mode, railMs(ev.clientX - startX), targets))
    const up = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }

  /** Scrub by clicking or dragging anywhere on the ruler. */
  const scrubFrom = (clientX: number) => {
    const rail = railRef.current
    if (!rail) return
    const r = rail.getBoundingClientRect()
    onTime(Math.max(0, Math.min(total, ((clientX - r.left) / r.width) * total)))
  }
  const beginScrub = (e: React.PointerEvent) => {
    e.preventDefault()
    scrubFrom(e.clientX)
    const move = (ev: PointerEvent) => scrubFrom(ev.clientX)
    const up = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }

  // Ticks depend on the rail's real width, which is unknown until it is laid out.
  const tick = tickStep(total, railW)
  const ticks = Array.from({ length: Math.floor(total / tick) + 1 }, (_, i) => i * tick)

  return (
    <div className="dm-flow">
      <div className="dm-flow-add">
        <span className="dm-flow-title">Add beat</span>
        {KINDS.map((k) => (
          <button key={k.id} onClick={() => add(k.id)} title={k.hint} disabled={selectedIds.length === 0}>
            + {k.label}
          </button>
        ))}
        {selectedIds.length === 0 ? (
          <span className="dm-hint">Select an element on the canvas first</span>
        ) : (
          <span className="dm-hint">{selectedIds.length} selected → beat starts at {(timeMs / 1000).toFixed(1)}s</span>
        )}
        {doc.flow.length > 1 && (
          <button
            title="Chain every beat back-to-back, top to bottom — drag rows first to set the order"
            onClick={() => {
              let cursor = 0
              setSteps(
                steps.map((s) => {
                  const next = { ...s, startMs: cursor }
                  // A toEnd beat never ends, so it must not push the next beat along.
                  if (!s.toEnd) cursor += s.durationMs
                  return next
                }),
              )
            }}
          >
            ⇥ Chain
          </button>
        )}
      </div>

      {steps.length === 0 && (
        <span className="dm-hint">
          No beats yet. Draw boxes and arrows, select one, then add a beat — packets travel along arrows,
          and Trace makes the element itself flow.
        </span>
      )}

      {steps.length > 0 && (
        <div className="dm-flow-step dm-flow-ruler-row">
          <span />
          <div className="dm-flow-ruler" ref={railRef} onPointerDown={beginScrub} title="Click or drag to scrub">
            {ticks.map((t) => (
              <span key={t} className="dm-flow-tick" style={{ left: `${(t / total) * 100}%` }}>
                {fmt(t)}
              </span>
            ))}
            <div className="dm-flow-head" style={{ left: `${(Math.min(timeMs, total) / total) * 100}%` }} />
          </div>
          <span />
        </div>
      )}

      {steps.map((s, i) => {
        const el = byId.get(s.elementId)
        const spanEnd = s.toEnd ? total : s.startMs + s.durationMs
        return (
          <div
            key={s.id}
            className={`dm-flow-step ${drag === s.id ? 'dm-dragging' : ''}`}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault()
              const from = doc.flow.findIndex((x) => x.id === drag)
              if (from >= 0) setSteps(reorder(doc.flow, from, i))
              setDrag(null)
            }}
          >
            <div className="dm-flow-controls">
            <span
              className="dm-flow-grip"
              draggable
              onDragStart={() => setDrag(s.id)}
              onDragEnd={() => setDrag(null)}
              title="Drag to reorder, then Chain to re-time"
            >
              ⠿
            </span>
            {/* Jumping is invisible unless the preview is showing, so switch it on too. */}
            <button
              className="dm-flow-jump"
              title="Preview this beat — moves the playhead to its start"
              onClick={() => onPreviewAt(s.startMs)}
            >
              ▸
            </button>
            <span className="dm-flow-el" title={el ? describe(el) : 'element deleted'}>
              {el ? describe(el) : '(deleted)'}
            </span>
            <select value={s.kind} onChange={(e) => patch(s.id, { kind: e.target.value as FlowKind })}>
              {KINDS.map((k) => (
                <option key={k.id} value={k.id}>
                  {k.label}
                </option>
              ))}
            </select>
            <label>
              at
              <input
                type="number"
                min={0}
                step={100}
                value={s.startMs}
                onChange={(e) => patch(s.id, { startMs: Math.max(0, Number(e.target.value)) })}
              />
            </label>
            <label>
              for
              <input
                type="number"
                min={100}
                step={100}
                value={s.durationMs}
                disabled={s.toEnd}
                title={s.toEnd ? 'Runs to the end of the animation' : undefined}
                onChange={(e) => patch(s.id, { durationMs: Math.max(100, Number(e.target.value)) })}
              />
            </label>
            {(s.kind === 'trace' || s.kind === 'focus') && (
              <button
                className={s.toEnd ? 'dm-active' : ''}
                title="Hold until the animation ends"
                onClick={() => patch(s.id, { toEnd: !s.toEnd })}
              >
                →|
              </button>
            )}
            {s.kind === 'trace' && (
              <label title="Dash travel speed in element units per second — higher marches faster">
                ⇢
                <input
                  className="dm-flow-tracespeed"
                  type="number"
                  min={10}
                  max={600}
                  step={10}
                  value={s.traceSpeed ?? TRACE_SPEED}
                  onChange={(e) => patch(s.id, { traceSpeed: Math.max(10, Number(e.target.value)) })}
                />
              </label>
            )}
            {s.kind === 'packet' && (
              <input
                className="dm-flow-label"
                value={s.label ?? ''}
                placeholder="label"
                onChange={(e) => patch(s.id, { label: e.target.value })}
              />
            )}
            {(s.kind === 'packet' || s.kind === 'trace') && (
              <button
                className={s.reverse ? 'dm-active' : ''}
                title="Travel head → tail instead"
                onClick={() => patch(s.id, { reverse: !s.reverse })}
              >
                ⇄
              </button>
            )}
            {(s.kind === 'packet' || s.kind === 'pulse') && (
              <label>
                ×
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={s.repeat ?? 1}
                  onChange={(e) => patch(s.id, { repeat: Math.max(1, Number(e.target.value)) })}
                />
              </label>
            )}
            {EASED.includes(s.kind) && (
              <select
                className="dm-flow-ease"
                value={s.easing ?? 'easeInOut'}
                title="Easing — how the motion accelerates"
                onChange={(e) => patch(s.id, { easing: e.target.value as Keyframe['easing'] })}
              >
                {EASINGS.map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            )}
            {s.kind !== 'focus' && (
              <div className="dm-swatches">
                {COLORS.map((c) => (
                  <button
                    key={c}
                    className={`dm-swatch ${s.color === c ? 'dm-active' : ''}`}
                    style={{ background: c }}
                    title={c}
                    onClick={() => patch(s.id, { color: c })}
                  />
                ))}
              </div>
            )}
            </div>
            <div className="dm-flow-bar" title={`${fmt(s.startMs)} – ${s.toEnd ? 'end' : fmt(spanEnd)}`}>
              <div
                className="dm-flow-span"
                style={{
                  left: `${(s.startMs / total) * 100}%`,
                  width: `${Math.max(1.5, ((spanEnd - s.startMs) / total) * 100)}%`,
                  background: s.kind === 'focus' ? 'var(--dm-faint)' : s.color,
                }}
                onPointerDown={(e) => beginDrag(e, s, 'move')}
              >
                {!s.toEnd && (
                  <>
                    <span
                      className="dm-flow-resize dm-flow-resize-start"
                      title="Drag to change when the beat starts"
                      onPointerDown={(e) => beginDrag(e, s, 'resize-start')}
                    />
                    <span
                      className="dm-flow-resize"
                      title="Drag to change how long the beat lasts"
                      onPointerDown={(e) => beginDrag(e, s, 'resize')}
                    />
                  </>
                )}
              </div>
            </div>
            <button title="Remove beat" onClick={() => setSteps(doc.flow.filter((x) => x.id !== s.id))}>
              ✕
            </button>
          </div>
        )
      })}
    </div>
  )
}
