import { useEffect, useRef, useState } from 'react'
import { deleteProject, listProjects, type Project } from '../store/persist'

interface Props {
  currentId: string
  name: string
  onName: (n: string) => void
  onOpen: (p: Project) => void
  onNew: () => void
  onImport: (file: File) => void
  onExportJson: () => void
  /** Bumped by the parent after a save so the list refreshes. */
  revision: number
}

export default function ProjectMenu({
  currentId,
  name,
  onName,
  onOpen,
  onNew,
  onImport,
  onExportJson,
  revision,
}: Props) {
  const [open, setOpen] = useState(false)
  const [projects, setProjects] = useState<Project[]>([])
  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (open) void listProjects().then(setProjects)
  }, [open, currentId, revision])

  return (
    <div className="dm-projects">
      <input value={name} onChange={(e) => onName(e.target.value)} aria-label="Project name" />
      <button onClick={() => setOpen(!open)} aria-label="Projects">☰</button>
      {open && (
        <div className="dm-projects-list">
          <button onClick={() => { onNew(); setOpen(false) }}>+ New project</button>
          <button onClick={onExportJson}>⭳ Export .json</button>
          <button onClick={() => fileRef.current?.click()}>⭱ Import .json</button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0]
              if (f) onImport(f)
              e.target.value = ''
            }}
          />
          <hr />
          {projects.length === 0 && <span className="dm-hint">No saved projects yet.</span>}
          {projects.map((p) => (
            <div key={p.id} className="dm-project-row">
              <button
                className={p.id === currentId ? 'dm-active' : ''}
                onClick={() => {
                  onOpen(p)
                  setOpen(false)
                }}
              >
                {p.name || 'Untitled'}
              </button>
              <button
                title="Delete project"
                onClick={async () => {
                  if (!confirm(`Delete "${p.name || 'Untitled'}"? This cannot be undone.`)) return
                  await deleteProject(p.id)
                  setProjects(await listProjects())
                }}
              >
                ✕
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
