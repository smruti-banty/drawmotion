import type { AnimDoc, AnimMode } from '../types'

interface Props {
  doc: AnimDoc
  onDoc: (doc: AnimDoc) => void
  playing: boolean
  onPlay: () => void
  onPause: () => void
  timeMs: number
  onTime: (t: number) => void
  durationMs: number
  onExport: () => void
  onTogglePreview: () => void
  previewing: boolean
  extra?: React.ReactNode
}

/** Slow the whole animation down (or speed it up) without re-timing every beat. */
const SPEEDS = [0.25, 0.5, 0.75, 1, 1.5, 2] as const

const MODES: { id: AnimMode; label: string }[] = [
  { id: 'drawin', label: 'Draw-in' },
  { id: 'flow', label: 'Flow' },
  { id: 'scenes', label: 'Scenes' },
  { id: 'timeline', label: 'Timeline' },
]

export default function AnimationPanel({
  doc,
  onDoc,
  playing,
  onPlay,
  onPause,
  timeMs,
  onTime,
  durationMs,
  onExport,
  onTogglePreview,
  previewing,
  extra,
}: Props) {
  /**
   * Flow mode needs runway past the last beat while editing: beats are placed at the
   * playhead, so a scrubber capped at the current duration could never reach empty time
   * (and an empty flow would pin it at 0). During playback the runway has to go, or the
   * thumb would stop short of the end and snap back mid-track on every loop.
   */
  /**
   * The track ends where the animation ends, so the thumb's position always reads as real
   * progress. Flow mode still needs to reach empty time to place a beat there — it gets a
   * dedicated "+" button rather than padding the track, which would make every position a
   * fraction of a length the animation never reaches.
   */
  const scrubMax = Math.max(1, durationMs)
  /** One empty beat-slot's worth of runway, for placing a beat past the last one. */
  const RUNWAY_MS = 1000
  const canExtend = doc.mode === 'flow' && !playing
  const theme = doc.theme

  return (
    <div className="dm-panel">
      <div className="dm-panel-row">
        <div className="dm-row">
          {MODES.map((m) => (
            <button
              key={m.id}
              className={doc.mode === m.id ? 'dm-active' : ''}
              onClick={() => onDoc({ ...doc, mode: m.id })}
            >
              {m.label}
            </button>
          ))}
        </div>

        <div className="dm-sep" />

        <button onClick={playing ? onPause : onPlay} aria-label={playing ? 'Pause' : 'Play'}>
          {playing ? '❚❚' : '▶'}
        </button>
        <button
          onClick={onTogglePreview}
          className={previewing ? 'dm-active' : ''}
          title="Show the animated frame over the canvas"
        >
          {previewing ? '◉ Preview' : '○ Preview'}
        </button>
        <input
          className="dm-scrub"
          type="range"
          min={0}
          max={scrubMax}
          step={50}
          value={Math.min(timeMs, scrubMax)}
          onChange={(e) => onTime(Number(e.target.value))}
          aria-label="Timeline scrubber"
        />
        {/* Shows the true playhead, which can sit past the end while placing a beat. */}
        <span className="dm-time">
          {(timeMs / 1000).toFixed(1)} / {(durationMs / 1000).toFixed(1)}s
        </span>
        {canExtend && (
          <button
            className="dm-scrub-past"
            title="Park the playhead past the last beat, so the next beat you add starts there"
            onClick={() => onTime(durationMs + RUNWAY_MS)}
          >
            +1s ⇥
          </button>
        )}

        <div className="dm-sep" />

        <button
          onClick={() => onDoc({ ...doc, loop: !doc.loop })}
          className={doc.loop ? 'dm-active' : ''}
          title="Loop playback and looping GIF/MP4 export"
        >
          ⟲ Loop
        </button>
        <label title="Time held on the finished frame before the animation ends or loops">
          Hold
          <input
            type="number"
            min={0}
            max={5000}
            step={100}
            value={doc.endHoldMs}
            onChange={(e) => onDoc({ ...doc, endHoldMs: Math.max(0, Number(e.target.value)) })}
          />
        </label>
        <label title="Playback rate for the whole animation — 0.5 is half speed, 2 is double">
          Rate
          <select
            value={doc.speed}
            onChange={(e) => onDoc({ ...doc, speed: Number(e.target.value) })}
          >
            {SPEEDS.map((s) => (
              <option key={s} value={s}>
                {s}×
              </option>
            ))}
          </select>
        </label>
        <button
          // Each theme remembers its own canvas colour, so this only flips the theme.
          onClick={() => onDoc({ ...doc, theme: theme === 'dark' ? 'light' : 'dark' })}
          title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
        >
          {theme === 'dark' ? '☀ Light' : '☾ Dark'}
        </button>
        <button onClick={onExport}>Export</button>
      </div>

      <div className="dm-panel-row">
      {doc.mode === 'drawin' && (
        <>
          <label>
            Speed
            <input
              type="number"
              min={100}
              max={5000}
              step={100}
              value={doc.drawin.perElementMs}
              onChange={(e) => onDoc({ ...doc, drawin: { ...doc.drawin, perElementMs: Number(e.target.value) } })}
            />
          </label>
          <label>
            Stagger
            <input
              type="number"
              min={-2000}
              max={3000}
              step={50}
              value={doc.drawin.staggerMs}
              onChange={(e) => onDoc({ ...doc, drawin: { ...doc.drawin, staggerMs: Number(e.target.value) } })}
            />
          </label>
        </>
      )}

      {doc.mode === 'timeline' && (
        <label>
          Duration
          <input
            type="number"
            min={500}
            step={500}
            value={doc.timelineDurationMs}
            onChange={(e) => onDoc({ ...doc, timelineDurationMs: Number(e.target.value) })}
          />
        </label>
      )}

        {doc.mode === 'flow' && (
          <span className="dm-hint">
            Pick an element on the canvas, then add a beat below.
          </span>
        )}

        {extra}
      </div>
    </div>
  )
}
