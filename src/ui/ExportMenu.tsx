import { useState } from 'react'
import { canUseWebCodecs } from '../export/video'

export type ExportFormat = 'png' | 'jpg' | 'gif' | 'mp4'

export interface ExportSize {
  fps: number
  width: number
  height: number
}

interface Props {
  open: boolean
  /** Which format is exporting, or null when idle — drives the spinner and which button owns it. */
  running: ExportFormat | null
  progress: number
  onClose: () => void
  onExport: (format: ExportFormat, opts: ExportSize) => void
}

export default function ExportMenu({ open, running, progress, onClose, onExport }: Props) {
  const [fps, setFps] = useState(30)
  const [width, setWidth] = useState(1280)
  const [height, setHeight] = useState(720)
  if (!open) return null

  const opts = { fps, width, height }
  const busy = running !== null
  /** A spinner in the clicked button, so a click reads as "working" and not just "dimmed". */
  const label = (format: ExportFormat, text: string) =>
    running === format ? <span className="dm-spinner" aria-hidden="true" /> : text
  return (
    <div className="dm-modal" role="dialog" aria-label="Export">
      <h3>Export</h3>
      <label>
        Width
        <input type="number" value={width} min={64} max={4096} onChange={(e) => setWidth(Number(e.target.value))} />
      </label>
      <label>
        Height
        <input type="number" value={height} min={64} max={4096} onChange={(e) => setHeight(Number(e.target.value))} />
      </label>
      <label>
        FPS
        <input type="number" value={fps} min={1} max={60} onChange={(e) => setFps(Number(e.target.value))} />
      </label>
      <div className="dm-row" aria-busy={busy}>
        <button disabled={busy} onClick={() => onExport('png', opts)}>{label('png', 'PNG')}</button>
        <button disabled={busy} onClick={() => onExport('jpg', opts)}>{label('jpg', 'JPG')}</button>
        <button disabled={busy} onClick={() => onExport('gif', opts)}>{label('gif', 'GIF')}</button>
        <button disabled={busy} onClick={() => onExport('mp4', opts)}>
          {label('mp4', canUseWebCodecs() ? 'MP4' : 'WebM')}
        </button>
      </div>
      <p className="dm-hint">PNG/JPG export the current frame. GIF/MP4 render the whole animation.</p>
      {busy && (
        <>
          {/*
           * Stills and the pre-first-frame phase of a render report no progress, so an
           * omitted `value` renders an indeterminate bar rather than one stuck at zero.
           */}
          <progress value={progress > 0 ? progress : undefined} max={1} />
          <p className="dm-hint" role="status">
            {progress > 0
              ? `Rendering… ${Math.round(progress * 100)}%`
              : 'Working… this can take a moment for long animations.'}
          </p>
        </>
      )}
      <button onClick={onClose} disabled={busy}>Close</button>
    </div>
  )
}
