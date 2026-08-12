import { serializeProject, parseProject, newProjectId, type Project } from './persist'
import { emptyAnimDoc } from '../types'

const project = (): Project => ({
  id: 'p1',
  name: 'demo',
  updatedAt: 1,
  elements: [],
  appState: { viewBackgroundColor: '#121212' },
  doc: emptyAnimDoc(),
})

test('serialize then parse round-trips a project', () => {
  const p = project()
  expect(parseProject(serializeProject(p))).toEqual(p)
})

test('parseProject rejects non-project json', () => {
  expect(() => parseProject('{"nope":1}')).toThrow()
})

test('parseProject rejects malformed json', () => {
  expect(() => parseProject('not json')).toThrow()
})

test('parseProject fills a missing anim doc with defaults', () => {
  const raw = JSON.stringify({
    id: 'p2',
    name: 'x',
    updatedAt: 0,
    elements: [],
    appState: { viewBackgroundColor: '#fff' },
  })
  expect(parseProject(raw).doc.mode).toBe('drawin')
})

test('newProjectId returns unique ids', () => {
  expect(newProjectId()).not.toBe(newProjectId())
})

test('parseProject backfills doc fields added after a file was written', () => {
  // A project saved before flow/theme/loop existed: only the old fields are present.
  const raw = JSON.stringify({
    id: 'p3',
    name: 'legacy',
    updatedAt: 0,
    elements: [],
    appState: { viewBackgroundColor: '#121212' },
    doc: { mode: 'scenes', drawin: { order: [], perElementMs: 600, staggerMs: 120 }, scenes: [], tracks: [], timelineDurationMs: 5000, fps: 30 },
  })
  const doc = parseProject(raw).doc
  expect(doc.mode).toBe('scenes') // stored value wins
  expect(doc.flow).toEqual([]) // new fields defaulted, not undefined
  expect(doc.background).toEqual({ dark: '#121212', light: '#ffffff' })
  expect(doc.loop).toBe(false)
})

test('a per-theme background survives a round-trip', () => {
  const p = project()
  p.doc.background = { dark: '#1d1d24', light: '#fffce8' }
  expect(parseProject(serializeProject(p)).doc.background).toEqual({
    dark: '#1d1d24',
    light: '#fffce8',
  })
})

test('a legacy string background is assigned to the stored theme', () => {
  // background used to be one colour for both themes.
  const raw = JSON.stringify({
    id: 'p4',
    name: 'legacy-bg',
    updatedAt: 0,
    elements: [],
    doc: { mode: 'drawin', theme: 'dark', background: '#2e2e2e' },
  })
  expect(parseProject(raw).doc.background).toEqual({ dark: '#2e2e2e', light: '#ffffff' })
})

test('an even older appState colour is assigned to the stored theme', () => {
  const raw = JSON.stringify({
    id: 'p5',
    name: 'oldest',
    updatedAt: 0,
    elements: [],
    appState: { viewBackgroundColor: '#fffce8' },
    doc: { mode: 'drawin', theme: 'light' },
  })
  expect(parseProject(raw).doc.background).toEqual({ dark: '#121212', light: '#fffce8' })
})
