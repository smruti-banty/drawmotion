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
  busy: boolean
  progress: number
  onClose: () => void
  onExport: (format: ExportFormat, opts: ExportSize) => void
}

export default function ExportMenu({ open, busy, progress, onClose, onExport }: Props) {
  const [fps, setFps] = useState(30)
  const [width, setWidth] = useState(1280)
  const [height, setHeight] = useState(720)
  if (!open) return null

  const opts = { fps, width, height }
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
      <div className="dm-row">
        <button disabled={busy} onClick={() => onExport('png', opts)}>PNG</button>
        <button disabled={busy} onClick={() => onExport('jpg', opts)}>JPG</button>
        <button disabled={busy} onClick={() => onExport('gif', opts)}>GIF</button>
        <button disabled={busy} onClick={() => onExport('mp4', opts)}>
          {canUseWebCodecs() ? 'MP4' : 'WebM'}
        </button>
      </div>
      <p className="dm-hint">PNG/JPG export the current frame. GIF/MP4 render the whole animation.</p>
      {busy && <progress value={progress} max={1} />}
      <button onClick={onClose} disabled={busy}>Close</button>
    </div>
  )
}
