import { get, set, del, keys } from 'idb-keyval'
import type { ExcalidrawElement } from '@excalidraw/excalidraw/element/types'
import { emptyAnimDoc, THEME_BG, type AnimDoc } from '../types'


export interface Project {
  id: string
  name: string
  updatedAt: number
  elements: ExcalidrawElement[]
  appState: { viewBackgroundColor: string }
  doc: AnimDoc
}

const PREFIX = 'drawmotion:project:'
const KEY = (id: string) => `${PREFIX}${id}`

let counter = 0
export const newProjectId = () => `p_${Date.now().toString(36)}_${(counter++).toString(36)}`

export const serializeProject = (p: Project) => JSON.stringify(p)

export function parseProject(json: string): Project {
  const raw = JSON.parse(json) as Partial<Project>
  if (!raw || typeof raw.id !== 'string' || !Array.isArray(raw.elements)) {
    throw new Error('Not a Drawmotion project file')
  }
  // Merge over defaults so files written before a field existed still load. appState is
  // left undefined when absent so backfillDoc can reach the legacy theme flag instead of
  // matching a synthesized default.
  const filled = backfillDoc({
    id: raw.id,
    name: raw.name ?? 'Untitled',
    updatedAt: raw.updatedAt ?? 0,
    elements: raw.elements,
    appState: raw.appState as Project['appState'],
    doc: (raw.doc ?? {}) as AnimDoc,
  })
  return {
    ...filled,
    appState: raw.appState ?? { viewBackgroundColor: filled.doc.background[filled.doc.theme] },
  }
}

export const saveProject = (p: Project) => set(KEY(p.id), { ...p, updatedAt: Date.now() })

/**
 * Records saved by an older build can miss doc fields, so fill them in on read. Before
 * doc.background existed the canvas colour lived on appState, and light/dark was a
 * separate doc.theme flag — fall back through both.
 */
export function backfillDoc(p: Project): Project {
  const doc = { ...emptyAnimDoc(), ...p.doc }
  const stored = p.doc?.background as unknown
  // background was once a single string (and before that lived only on appState); a plain
  // colour belongs to whichever theme was active when it was written.
  const background =
    stored && typeof stored === 'object'
      ? { ...THEME_BG, ...(stored as Record<string, string>) }
      : { ...THEME_BG, [doc.theme]: (stored as string) ?? p.appState?.viewBackgroundColor ?? THEME_BG[doc.theme] }
  return { ...p, doc: { ...doc, background } }
}

export async function loadProject(id: string): Promise<Project | undefined> {
  const p = await get<Project>(KEY(id))
  return p && backfillDoc(p)
}

export const deleteProject = (id: string) => del(KEY(id))

export async function listProjects(): Promise<Project[]> {
  const all = await keys()
  const ids = all.filter((k): k is string => typeof k === 'string' && k.startsWith(PREFIX))
  const projects = await Promise.all(ids.map((k) => get<Project>(k)))
  return projects.filter((p): p is Project => !!p).sort((a, b) => b.updatedAt - a.updatedAt)
}
