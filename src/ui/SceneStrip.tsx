import type { AnimDoc, Scene } from '../types'

interface Props {
  doc: AnimDoc
  onDoc: (doc: AnimDoc) => void
  onCapture: () => void
  onUpdate: (scene: Scene) => void
  onApply: (scene: Scene) => void
  activeId: string | null
}

export default function SceneStrip({ doc, onDoc, onCapture, onUpdate, onApply, activeId }: Props) {
  const update = (scenes: Scene[]) => onDoc({ ...doc, scenes })
  const patch = (id: string, changes: Partial<Scene>) =>
    update(doc.scenes.map((s) => (s.id === id ? { ...s, ...changes } : s)))

  const move = (i: number, dir: -1 | 1) => {
    const next = [...doc.scenes]
    const j = i + dir
    if (j < 0 || j >= next.length) return
    ;[next[i], next[j]] = [next[j], next[i]]
    update(next)
  }

  return (
    <div className="dm-scenes">
      {doc.scenes.length === 0 && (
        <span className="dm-hint">Draw something, then capture it as the first scene.</span>
      )}
      {doc.scenes.map((s, i) => (
        <div key={s.id} className={`dm-scene ${activeId === s.id ? 'dm-active' : ''}`}>
          <button onClick={() => onApply(s)} title="Load this scene into the editor">
            {i + 1}
          </button>
          {i > 0 && (
            <label title="Transition into this scene (ms)">
              t
              <input
                type="number"
                min={0}
                step={100}
                value={s.transitionMs}
                onChange={(e) => patch(s.id, { transitionMs: Number(e.target.value) })}
              />
            </label>
          )}
          <label title="Hold on this scene (ms)">
            hold
            <input
              type="number"
              min={0}
              step={100}
              value={s.holdMs}
              onChange={(e) => patch(s.id, { holdMs: Number(e.target.value) })}
            />
          </label>
          <button onClick={() => onUpdate(s)} title="Overwrite this scene with the current canvas">
            ⟳
          </button>
          <button onClick={() => move(i, -1)} title="Move earlier">←</button>
          <button onClick={() => move(i, 1)} title="Move later">→</button>
          <button onClick={() => update(doc.scenes.filter((x) => x.id !== s.id))} title="Delete scene">✕</button>
        </div>
      ))}
      <button onClick={onCapture}>+ Capture scene</button>
    </div>
  )
}
