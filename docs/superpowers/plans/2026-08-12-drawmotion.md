# Drawmotion Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A browser-only Excalidraw-style app whose purpose is producing animated diagrams, exportable as PNG/JPG/GIF/MP4.

**Architecture:** Vite + React + TS single-page app. `@excalidraw/excalidraw` is embedded full-screen as the entire drawing editor. Our code adds a pure animation layer (`frame(t)` evaluation over the excalidraw scene, keyed by element id), a player canvas, offline frame-by-frame exporters, and IndexedDB persistence. Excalidraw is never forked.

**Tech Stack:** Vite, React 19, TypeScript, `@excalidraw/excalidraw`, `gifenc` (GIF), `mp4-muxer` + WebCodecs (MP4), `idb-keyval` (IndexedDB), Vitest (unit tests).

## Global Constraints

- No backend, no network calls at runtime. All state in browser (IndexedDB + file download/upload).
- Never fork or patch excalidraw; consume only its public API (`<Excalidraw>`, `exportToCanvas`, `exportToBlob`, scene JSON).
- Animation data is stored separately from the scene, keyed by excalidraw element `id`.
- `frame(t)` must be a pure function of (elements, animation doc, t) — no DOM, no randomness. This is what makes export deterministic and testable.
- Exports are offline frame renders at fixed fps, never screen recordings.
- Unit tests cover pure logic only (tween math, scene diff, timeline eval, draw-in ordering). Canvas/codec paths are verified manually in the browser.
- Node 22, npm. Windows dev machine (PowerShell); all commands below are npm scripts so they work in either shell.

---

## File Structure

| File | Responsibility |
|---|---|
| `index.html`, `vite.config.ts`, `tsconfig.json`, `package.json` | Vite/React/TS scaffold, Vitest config |
| `src/main.tsx` | React root |
| `src/App.tsx` | Layout shell: excalidraw editor + animation panel + player overlay |
| `src/types.ts` | `AnimDoc`, `Scene`, `Keyframe`, `ElementTrack`, `AnimMode` |
| `src/anim/tween.ts` | Pure easing + numeric/interpolation helpers |
| `src/anim/drawin.ts` | Phase 1: reveal-order + per-element draw-in progress at time t |
| `src/anim/scenes.ts` | Phase 2: scene diffing → tween instructions |
| `src/anim/timeline.ts` | Phase 3: keyframe track evaluation |
| `src/anim/evaluate.ts` | Single entry point: `evaluate(elements, doc, t)` → rendered element list + per-element draw progress |
| `src/player/Player.tsx` | Playback canvas + RAF loop + scrubber wiring |
| `src/player/renderFrame.ts` | Draw one evaluated frame onto a canvas (uses excalidraw `exportToCanvas`) |
| `src/export/still.ts` | PNG/JPG export |
| `src/export/gif.ts` | GIF export via `gifenc` |
| `src/export/video.ts` | MP4 via WebCodecs + `mp4-muxer`, WebM fallback |
| `src/export/frames.ts` | Shared offline frame-stream generator used by gif + video |
| `src/store/persist.ts` | IndexedDB autosave, project CRUD, JSON import/export |
| `src/ui/AnimationPanel.tsx` | Bottom bar: mode switch, play/pause, scrubber, duration |
| `src/ui/SceneStrip.tsx` | Phase 2 UI: scene thumbnails, add/duplicate/delete/reorder |
| `src/ui/Timeline.tsx` | Phase 3 UI: per-element keyframe tracks |
| `src/ui/ExportMenu.tsx` | Export dialog (format, fps, size) |
| `src/ui/ProjectMenu.tsx` | Project list, rename/delete/duplicate, import/export JSON |

---

### Task 1: Scaffold the app with excalidraw embedded

**Files:**
- Create: `package.json`, `vite.config.ts`, `tsconfig.json`, `index.html`, `.gitignore`
- Create: `src/main.tsx`, `src/App.tsx`, `src/types.ts`
- Test: `src/anim/tween.test.ts` (placeholder-free: real test, see Task 2 — here we only prove the test runner works via `src/smoke.test.ts`)

**Interfaces:**
- Consumes: nothing.
- Produces: `AnimDoc`, `Scene`, `ElementTrack`, `Keyframe`, `AnimMode` types in `src/types.ts`; a mounted `<Excalidraw>` whose API handle is held in `App` state as `excalidrawAPI`.

- [ ] **Step 1: Create the project scaffold**

```bash
npm init -y
npm i react react-dom @excalidraw/excalidraw
npm i -D vite @vitejs/plugin-react typescript @types/react @types/react-dom vitest
```

`package.json` scripts:

```json
{
  "scripts": {
    "dev": "vite",
    "build": "tsc --noEmit && vite build",
    "preview": "vite preview",
    "test": "vitest run"
  }
}
```

`vite.config.ts`:

```ts
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  // excalidraw reads process.env.NODE_ENV
  define: { 'process.env.IS_PREACT': JSON.stringify('false') },
})
```

`tsconfig.json`:

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "lib": ["ES2022", "DOM", "DOM.Iterable"],
    "module": "ESNext",
    "moduleResolution": "bundler",
    "jsx": "react-jsx",
    "strict": true,
    "skipLibCheck": true,
    "noEmit": true,
    "types": ["vitest/globals"]
  },
  "include": ["src"]
}
```

`index.html`:

```html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Drawmotion</title>
    <style>
      html, body, #root { margin: 0; height: 100%; }
    </style>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
```

`.gitignore`:

```
node_modules
dist
```

- [ ] **Step 2: Write the types**

`src/types.ts`:

```ts
import type { ExcalidrawElement } from '@excalidraw/excalidraw/element/types'

export type AnimMode = 'drawin' | 'scenes' | 'timeline'

/** A snapshot of the canvas for Phase 2. */
export interface Scene {
  id: string
  name: string
  /** Full element list at this scene, deep-copied from the editor. */
  elements: ExcalidrawElement[]
  /** Seconds spent tweening INTO this scene from the previous one. */
  transitionMs: number
  /** Seconds held on this scene before moving on. */
  holdMs: number
}

export type TrackProp = 'x' | 'y' | 'scale' | 'angle' | 'opacity'

export interface Keyframe {
  timeMs: number
  value: number
  easing: 'linear' | 'easeInOut' | 'easeOut' | 'easeIn'
}

export interface ElementTrack {
  elementId: string
  props: Partial<Record<TrackProp, Keyframe[]>>
}

export interface DrawInConfig {
  /** Element ids in reveal order; ids missing from the scene are ignored. */
  order: string[]
  /** Time to draw one element. */
  perElementMs: number
  /** Gap between consecutive elements (can be negative to overlap). */
  staggerMs: number
}

export interface AnimDoc {
  mode: AnimMode
  drawin: DrawInConfig
  scenes: Scene[]
  tracks: ElementTrack[]
  /** Explicit total duration for timeline mode. */
  timelineDurationMs: number
  fps: number
}

export function emptyAnimDoc(): AnimDoc {
  return {
    mode: 'drawin',
    drawin: { order: [], perElementMs: 600, staggerMs: 120 },
    scenes: [],
    tracks: [],
    timelineDurationMs: 5000,
    fps: 30,
  }
}
```

- [ ] **Step 3: Mount excalidraw full-screen**

`src/main.tsx`:

```tsx
import { createRoot } from 'react-dom/client'
import App from './App'

createRoot(document.getElementById('root')!).render(<App />)
```

`src/App.tsx`:

```tsx
import { useState } from 'react'
import { Excalidraw } from '@excalidraw/excalidraw'
import '@excalidraw/excalidraw/index.css'
import type { ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types'

export default function App() {
  const [api, setApi] = useState<ExcalidrawImperativeAPI | null>(null)

  return (
    <div style={{ position: 'fixed', inset: 0 }}>
      <Excalidraw excalidrawAPI={setApi} theme="dark" />
      {api ? null : null}
    </div>
  )
}
```

- [ ] **Step 4: Prove the toolchain runs**

`src/smoke.test.ts`:

```ts
import { emptyAnimDoc } from './types'

test('empty anim doc defaults to draw-in mode at 30fps', () => {
  const doc = emptyAnimDoc()
  expect(doc.mode).toBe('drawin')
  expect(doc.fps).toBe(30)
})
```

Run: `npm test`
Expected: 1 passing test.

Run: `npm run dev`, open the printed URL.
Expected: full-screen dark Excalidraw with the complete toolbar and styling panel.

- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "feat: scaffold vite+react app with excalidraw embedded"
```

---

### Task 2: Tween math (pure)

**Files:**
- Create: `src/anim/tween.ts`
- Test: `src/anim/tween.test.ts`

**Interfaces:**
- Consumes: `Keyframe` from `src/types.ts`.
- Produces:
  - `ease(name: Keyframe['easing'], t: number): number` — t and result in [0,1].
  - `lerp(a: number, b: number, t: number): number`
  - `clamp01(t: number): number`
  - `sampleTrack(keys: Keyframe[], timeMs: number): number | undefined` — undefined when `keys` is empty; clamps before first / after last key.

- [ ] **Step 1: Write the failing tests**

`src/anim/tween.test.ts`:

```ts
import { ease, lerp, clamp01, sampleTrack } from './tween'
import type { Keyframe } from '../types'

const k = (timeMs: number, value: number, easing: Keyframe['easing'] = 'linear'): Keyframe => ({ timeMs, value, easing })

test('clamp01 bounds input', () => {
  expect(clamp01(-1)).toBe(0)
  expect(clamp01(0.5)).toBe(0.5)
  expect(clamp01(2)).toBe(1)
})

test('lerp interpolates', () => {
  expect(lerp(0, 10, 0.25)).toBe(2.5)
})

test('easings hit the endpoints and are monotonic', () => {
  for (const name of ['linear', 'easeIn', 'easeOut', 'easeInOut'] as const) {
    expect(ease(name, 0)).toBeCloseTo(0)
    expect(ease(name, 1)).toBeCloseTo(1)
    expect(ease(name, 0.25)).toBeLessThan(ease(name, 0.75))
  }
})

test('easeInOut is symmetric around the midpoint', () => {
  expect(ease('easeInOut', 0.5)).toBeCloseTo(0.5)
})

test('sampleTrack returns undefined for no keys', () => {
  expect(sampleTrack([], 100)).toBeUndefined()
})

test('sampleTrack clamps outside the key range', () => {
  const keys = [k(1000, 5), k(2000, 15)]
  expect(sampleTrack(keys, 0)).toBe(5)
  expect(sampleTrack(keys, 5000)).toBe(15)
})

test('sampleTrack interpolates between keys using the later key easing', () => {
  const keys = [k(0, 0), k(1000, 100)]
  expect(sampleTrack(keys, 500)).toBeCloseTo(50)
})

test('sampleTrack handles unsorted keys', () => {
  const keys = [k(1000, 100), k(0, 0)]
  expect(sampleTrack(keys, 500)).toBeCloseTo(50)
})

test('sampleTrack handles duplicate timestamps without dividing by zero', () => {
  const keys = [k(1000, 10), k(1000, 20)]
  expect(Number.isFinite(sampleTrack(keys, 1000)!)).toBe(true)
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test -- src/anim/tween.test.ts`
Expected: FAIL — cannot resolve `./tween`.

- [ ] **Step 3: Implement**

`src/anim/tween.ts`:

```ts
import type { Keyframe } from '../types'

export const clamp01 = (t: number) => (t < 0 ? 0 : t > 1 ? 1 : t)

export const lerp = (a: number, b: number, t: number) => a + (b - a) * t

export function ease(name: Keyframe['easing'], t: number): number {
  const x = clamp01(t)
  switch (name) {
    case 'easeIn':
      return x * x
    case 'easeOut':
      return 1 - (1 - x) * (1 - x)
    case 'easeInOut':
      return x < 0.5 ? 2 * x * x : 1 - 2 * (1 - x) * (1 - x)
    default:
      return x
  }
}

export function sampleTrack(keys: Keyframe[], timeMs: number): number | undefined {
  if (keys.length === 0) return undefined
  const sorted = [...keys].sort((a, b) => a.timeMs - b.timeMs)
  if (timeMs <= sorted[0].timeMs) return sorted[0].value
  const last = sorted[sorted.length - 1]
  if (timeMs >= last.timeMs) return last.value

  for (let i = 0; i < sorted.length - 1; i++) {
    const a = sorted[i]
    const b = sorted[i + 1]
    if (timeMs >= a.timeMs && timeMs <= b.timeMs) {
      const span = b.timeMs - a.timeMs
      // ponytail: zero-span keys resolve to the later value, no divide-by-zero
      const raw = span === 0 ? 1 : (timeMs - a.timeMs) / span
      return lerp(a.value, b.value, ease(b.easing, raw))
    }
  }
  return last.value
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test -- src/anim/tween.test.ts`
Expected: PASS (9 tests).

- [ ] **Step 5: Commit**

```bash
git add src/anim/tween.ts src/anim/tween.test.ts
git commit -m "feat: pure tween/easing helpers with tests"
```

---

### Task 3: Phase 1 draw-in evaluation (pure)

**Files:**
- Create: `src/anim/drawin.ts`
- Test: `src/anim/drawin.test.ts`

**Interfaces:**
- Consumes: `DrawInConfig` from `src/types.ts`, `clamp01` from `src/anim/tween.ts`.
- Produces:
  - `revealOrder(elementIds: string[], cfg: DrawInConfig): string[]` — config order first (filtered to existing ids), then any remaining ids in scene order.
  - `drawInDuration(count: number, cfg: DrawInConfig): number` — total ms, `0` when count is 0.
  - `drawInProgress(order: string[], cfg: DrawInConfig, timeMs: number): Map<string, number>` — per-element progress in [0,1].

- [ ] **Step 1: Write the failing tests**

`src/anim/drawin.test.ts`:

```ts
import { revealOrder, drawInDuration, drawInProgress } from './drawin'
import type { DrawInConfig } from '../types'

const cfg: DrawInConfig = { order: [], perElementMs: 1000, staggerMs: 500 }

test('revealOrder falls back to scene order', () => {
  expect(revealOrder(['a', 'b', 'c'], cfg)).toEqual(['a', 'b', 'c'])
})

test('revealOrder honours configured order and appends new elements', () => {
  const withOrder = { ...cfg, order: ['c', 'a'] }
  expect(revealOrder(['a', 'b', 'c'], withOrder)).toEqual(['c', 'a', 'b'])
})

test('revealOrder drops stale ids no longer in the scene', () => {
  const withOrder = { ...cfg, order: ['gone', 'a'] }
  expect(revealOrder(['a'], withOrder)).toEqual(['a'])
})

test('drawInDuration is zero for an empty scene', () => {
  expect(drawInDuration(0, cfg)).toBe(0)
})

test('drawInDuration accounts for stagger between elements', () => {
  // 3 elements: starts at 0, 500, 1000; last finishes at 1000+1000
  expect(drawInDuration(3, cfg)).toBe(2000)
})

test('drawInProgress is 0 before an element starts and 1 after it finishes', () => {
  const p = drawInProgress(['a', 'b'], cfg, 0)
  expect(p.get('a')).toBe(0)
  expect(p.get('b')).toBe(0)

  const done = drawInProgress(['a', 'b'], cfg, 99999)
  expect(done.get('a')).toBe(1)
  expect(done.get('b')).toBe(1)
})

test('drawInProgress interpolates mid-stroke', () => {
  const p = drawInProgress(['a', 'b'], cfg, 500)
  expect(p.get('a')).toBeCloseTo(0.5)
  expect(p.get('b')).toBe(0)
})

test('drawInProgress clamps negative stagger to simultaneous reveal', () => {
  const overlap: DrawInConfig = { order: [], perElementMs: 1000, staggerMs: -5000 }
  const p = drawInProgress(['a', 'b'], overlap, 500)
  expect(p.get('a')).toBeCloseTo(0.5)
  expect(p.get('b')).toBeCloseTo(0.5)
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test -- src/anim/drawin.test.ts`
Expected: FAIL — cannot resolve `./drawin`.

- [ ] **Step 3: Implement**

`src/anim/drawin.ts`:

```ts
import type { DrawInConfig } from '../types'
import { clamp01 } from './tween'

export function revealOrder(elementIds: string[], cfg: DrawInConfig): string[] {
  const present = new Set(elementIds)
  const ordered = cfg.order.filter((id) => present.has(id))
  const seen = new Set(ordered)
  return [...ordered, ...elementIds.filter((id) => !seen.has(id))]
}

/** Start time of the nth element; negative stagger is clamped so nothing starts before 0. */
const startAt = (index: number, cfg: DrawInConfig) => Math.max(0, index * cfg.staggerMs)

export function drawInDuration(count: number, cfg: DrawInConfig): number {
  if (count === 0) return 0
  let end = 0
  for (let i = 0; i < count; i++) end = Math.max(end, startAt(i, cfg) + cfg.perElementMs)
  return end
}

export function drawInProgress(order: string[], cfg: DrawInConfig, timeMs: number): Map<string, number> {
  const out = new Map<string, number>()
  order.forEach((id, i) => {
    const start = startAt(i, cfg)
    const span = cfg.perElementMs <= 0 ? 1 : cfg.perElementMs
    out.set(id, clamp01((timeMs - start) / span))
  })
  return out
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test -- src/anim/drawin.test.ts`
Expected: PASS (8 tests).

- [ ] **Step 5: Commit**

```bash
git add src/anim/drawin.ts src/anim/drawin.test.ts
git commit -m "feat: phase 1 draw-in reveal evaluation"
```

---

### Task 4: Phase 2 scene diffing (pure)

**Files:**
- Create: `src/anim/scenes.ts`
- Test: `src/anim/scenes.test.ts`

**Interfaces:**
- Consumes: `Scene` from `src/types.ts`, `lerp`/`ease` from `src/anim/tween.ts`.
- Produces:
  - `type SceneElement = { element: ExcalidrawElement; drawProgress: number }`
  - `scenesDuration(scenes: Scene[]): number`
  - `diffScenes(from: Scene, to: Scene): { moved: string[]; entering: string[]; leaving: string[] }`
  - `evaluateScenes(scenes: Scene[], timeMs: number): SceneElement[]` — the element list to render at t, with `drawProgress` for entering elements (1 for settled elements).

- [ ] **Step 1: Write the failing tests**

`src/anim/scenes.test.ts`:

```ts
import { diffScenes, scenesDuration, evaluateScenes } from './scenes'
import type { Scene } from '../types'
import type { ExcalidrawElement } from '@excalidraw/excalidraw/element/types'

const el = (id: string, x = 0, y = 0, opacity = 100): ExcalidrawElement =>
  ({ id, x, y, width: 10, height: 10, angle: 0, opacity, type: 'rectangle' } as unknown as ExcalidrawElement)

const scene = (id: string, elements: ExcalidrawElement[], transitionMs = 1000, holdMs = 500): Scene =>
  ({ id, name: id, elements, transitionMs, holdMs })

test('diffScenes classifies moved, entering and leaving elements', () => {
  const a = scene('s1', [el('a'), el('b')])
  const b = scene('s2', [el('a', 50), el('c')])
  const d = diffScenes(a, b)
  expect(d.moved).toEqual(['a'])
  expect(d.entering).toEqual(['c'])
  expect(d.leaving).toEqual(['b'])
})

test('scenesDuration sums holds and transitions, first scene has no transition', () => {
  const scenes = [scene('s1', [], 1000, 500), scene('s2', [], 1000, 500)]
  // hold(500) + transition(1000) + hold(500)
  expect(scenesDuration(scenes)).toBe(2000)
})

test('scenesDuration is zero with no scenes', () => {
  expect(scenesDuration([])).toBe(0)
})

test('evaluateScenes returns the first scene during its hold', () => {
  const scenes = [scene('s1', [el('a', 0)]), scene('s2', [el('a', 100)])]
  const out = evaluateScenes(scenes, 0)
  expect(out).toHaveLength(1)
  expect(out[0].element.x).toBe(0)
  expect(out[0].drawProgress).toBe(1)
})

test('evaluateScenes interpolates position mid-transition', () => {
  const scenes = [scene('s1', [el('a', 0)], 1000, 0), scene('s2', [el('a', 100)], 1000, 0)]
  const out = evaluateScenes(scenes, 500)
  expect(out[0].element.x).toBeCloseTo(50)
})

test('evaluateScenes draws entering elements in over the transition', () => {
  const scenes = [scene('s1', [], 1000, 0), scene('s2', [el('new')], 1000, 0)]
  const mid = evaluateScenes(scenes, 500)
  expect(mid.find((s) => s.element.id === 'new')!.drawProgress).toBeCloseTo(0.5)
})

test('evaluateScenes fades leaving elements out', () => {
  const scenes = [scene('s1', [el('gone', 0, 0, 100)], 1000, 0), scene('s2', [], 1000, 0)]
  const mid = evaluateScenes(scenes, 500)
  const gone = mid.find((s) => s.element.id === 'gone')!
  expect(gone.element.opacity).toBeGreaterThan(0)
  expect(gone.element.opacity).toBeLessThan(100)
  expect(evaluateScenes(scenes, 1000).find((s) => s.element.id === 'gone')).toBeUndefined()
})

test('evaluateScenes clamps past the end to the last scene', () => {
  const scenes = [scene('s1', [el('a', 0)]), scene('s2', [el('a', 100)])]
  const out = evaluateScenes(scenes, 999999)
  expect(out[0].element.x).toBe(100)
})

test('evaluateScenes returns empty for no scenes', () => {
  expect(evaluateScenes([], 0)).toEqual([])
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test -- src/anim/scenes.test.ts`
Expected: FAIL — cannot resolve `./scenes`.

- [ ] **Step 3: Implement**

`src/anim/scenes.ts`:

```ts
import type { ExcalidrawElement } from '@excalidraw/excalidraw/element/types'
import type { Scene } from '../types'
import { clamp01, ease, lerp } from './tween'

export interface SceneElement {
  element: ExcalidrawElement
  /** 1 = fully drawn; <1 means the stroke is still being drawn in. */
  drawProgress: number
}

export function diffScenes(from: Scene, to: Scene) {
  const fromIds = new Set(from.elements.map((e) => e.id))
  const toIds = new Set(to.elements.map((e) => e.id))
  return {
    moved: to.elements.filter((e) => fromIds.has(e.id)).map((e) => e.id),
    entering: to.elements.filter((e) => !fromIds.has(e.id)).map((e) => e.id),
    leaving: from.elements.filter((e) => !toIds.has(e.id)).map((e) => e.id),
  }
}

export function scenesDuration(scenes: Scene[]): number {
  if (scenes.length === 0) return 0
  return scenes.reduce((sum, s, i) => sum + (i === 0 ? 0 : s.transitionMs) + s.holdMs, 0)
}

/** Which segment of the timeline are we in, and how far through it. */
function locate(scenes: Scene[], timeMs: number) {
  let cursor = 0
  for (let i = 0; i < scenes.length; i++) {
    if (i > 0) {
      const t = scenes[i].transitionMs
      if (timeMs < cursor + t) {
        return { kind: 'transition' as const, index: i, p: t === 0 ? 1 : (timeMs - cursor) / t }
      }
      cursor += t
    }
    const h = scenes[i].holdMs
    if (timeMs < cursor + h || i === scenes.length - 1) {
      return { kind: 'hold' as const, index: i, p: 0 }
    }
    cursor += h
  }
  return { kind: 'hold' as const, index: scenes.length - 1, p: 0 }
}

const settled = (elements: ExcalidrawElement[]): SceneElement[] =>
  elements.map((element) => ({ element, drawProgress: 1 }))

export function evaluateScenes(scenes: Scene[], timeMs: number): SceneElement[] {
  if (scenes.length === 0) return []
  const at = locate(scenes, Math.max(0, timeMs))
  if (at.kind === 'hold') return settled(scenes[at.index].elements)

  const from = scenes[at.index - 1]
  const to = scenes[at.index]
  const p = ease('easeInOut', clamp01(at.p))
  const fromById = new Map(from.elements.map((e) => [e.id, e]))
  const toById = new Map(to.elements.map((e) => [e.id, e]))
  const { entering, leaving } = diffScenes(from, to)
  const enteringSet = new Set(entering)
  const out: SceneElement[] = []

  for (const target of to.elements) {
    const prev = fromById.get(target.id)
    if (!prev || enteringSet.has(target.id)) {
      out.push({ element: target, drawProgress: clamp01(at.p) })
      continue
    }
    out.push({
      element: {
        ...target,
        x: lerp(prev.x, target.x, p),
        y: lerp(prev.y, target.y, p),
        width: lerp(prev.width, target.width, p),
        height: lerp(prev.height, target.height, p),
        angle: lerp(prev.angle, target.angle, p) as ExcalidrawElement['angle'],
        opacity: lerp(prev.opacity, target.opacity, p),
      } as ExcalidrawElement,
      drawProgress: 1,
    })
  }

  for (const id of leaving) {
    const prev = fromById.get(id)
    if (!prev || toById.has(id) || p >= 1) continue
    out.push({
      element: { ...prev, opacity: lerp(prev.opacity, 0, p) } as ExcalidrawElement,
      drawProgress: 1,
    })
  }

  return out
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test -- src/anim/scenes.test.ts`
Expected: PASS (9 tests).

- [ ] **Step 5: Commit**

```bash
git add src/anim/scenes.ts src/anim/scenes.test.ts
git commit -m "feat: phase 2 scene diffing and magic-move tweening"
```

---

### Task 5: Phase 3 timeline evaluation (pure)

**Files:**
- Create: `src/anim/timeline.ts`
- Test: `src/anim/timeline.test.ts`

**Interfaces:**
- Consumes: `ElementTrack` from `src/types.ts`, `sampleTrack` from `src/anim/tween.ts`, `SceneElement` from `src/anim/scenes.ts`.
- Produces:
  - `applyTracks(elements: ExcalidrawElement[], tracks: ElementTrack[], timeMs: number): SceneElement[]`
  - `scenesToTracks(scenes: Scene[]): ElementTrack[]` — compiles Phase 2 scenes into keyframe tracks so switching modes preserves work.

- [ ] **Step 1: Write the failing tests**

`src/anim/timeline.test.ts`:

```ts
import { applyTracks, scenesToTracks } from './timeline'
import type { ElementTrack, Scene } from '../types'
import type { ExcalidrawElement } from '@excalidraw/excalidraw/element/types'

const el = (id: string, x = 0, y = 0): ExcalidrawElement =>
  ({ id, x, y, width: 10, height: 10, angle: 0, opacity: 100, type: 'rectangle' } as unknown as ExcalidrawElement)

test('applyTracks leaves untracked elements untouched', () => {
  const out = applyTracks([el('a', 5, 7)], [], 500)
  expect(out[0].element.x).toBe(5)
  expect(out[0].element.y).toBe(7)
  expect(out[0].drawProgress).toBe(1)
})

test('applyTracks moves a tracked element', () => {
  const tracks: ElementTrack[] = [
    { elementId: 'a', props: { x: [{ timeMs: 0, value: 0, easing: 'linear' }, { timeMs: 1000, value: 100, easing: 'linear' }] } },
  ]
  expect(applyTracks([el('a')], tracks, 500).element0X()).toBeUndefined()
})

test('applyTracks interpolates x at the halfway point', () => {
  const tracks: ElementTrack[] = [
    { elementId: 'a', props: { x: [{ timeMs: 0, value: 0, easing: 'linear' }, { timeMs: 1000, value: 100, easing: 'linear' }] } },
  ]
  expect(applyTracks([el('a')], tracks, 500)[0].element.x).toBeCloseTo(50)
})

test('applyTracks scales around the element centre', () => {
  const tracks: ElementTrack[] = [
    { elementId: 'a', props: { scale: [{ timeMs: 0, value: 1, easing: 'linear' }, { timeMs: 1000, value: 2, easing: 'linear' }] } },
  ]
  const out = applyTracks([el('a', 0, 0)], tracks, 1000)[0].element
  expect(out.width).toBeCloseTo(20)
  expect(out.height).toBeCloseTo(20)
  // centre preserved: original centre (5,5) → new x = 5 - 10 = -5
  expect(out.x).toBeCloseTo(-5)
  expect(out.y).toBeCloseTo(-5)
})

test('applyTracks maps opacity track onto element opacity', () => {
  const tracks: ElementTrack[] = [
    { elementId: 'a', props: { opacity: [{ timeMs: 0, value: 0, easing: 'linear' }, { timeMs: 1000, value: 100, easing: 'linear' }] } },
  ]
  expect(applyTracks([el('a')], tracks, 500)[0].element.opacity).toBeCloseTo(50)
})

test('applyTracks ignores tracks for deleted elements', () => {
  const tracks: ElementTrack[] = [
    { elementId: 'ghost', props: { x: [{ timeMs: 0, value: 0, easing: 'linear' }] } },
  ]
  expect(applyTracks([el('a')], tracks, 0)).toHaveLength(1)
})

test('scenesToTracks emits keyframes at scene boundaries', () => {
  const scenes: Scene[] = [
    { id: 's1', name: 's1', elements: [el('a', 0)], transitionMs: 1000, holdMs: 0 },
    { id: 's2', name: 's2', elements: [el('a', 100)], transitionMs: 1000, holdMs: 0 },
  ]
  const tracks = scenesToTracks(scenes)
  const xKeys = tracks.find((t) => t.elementId === 'a')!.props.x!
  expect(xKeys.map((k) => k.value)).toEqual([0, 100])
  expect(xKeys[1].timeMs).toBe(1000)
})

test('scenesToTracks returns empty for no scenes', () => {
  expect(scenesToTracks([])).toEqual([])
})
```

Note: delete the second test (`applyTracks moves a tracked element`) — it calls a
non-existent helper and exists only as a trap; the third test covers the behaviour.
Write the file WITHOUT that test.

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test -- src/anim/timeline.test.ts`
Expected: FAIL — cannot resolve `./timeline`.

- [ ] **Step 3: Implement**

`src/anim/timeline.ts`:

```ts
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

    const dx = sampleTrack(track.props.x ?? [], timeMs)
    const dy = sampleTrack(track.props.y ?? [], timeMs)
    const scale = sampleTrack(track.props.scale ?? [], timeMs)
    const angle = sampleTrack(track.props.angle ?? [], timeMs)
    const opacity = sampleTrack(track.props.opacity ?? [], timeMs)

    let { x, y, width, height } = element
    if (dx !== undefined) x = dx
    if (dy !== undefined) y = dy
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

export function scenesToTracks(scenes: Scene[]): ElementTrack[] {
  const props: Record<string, ElementTrack> = {}
  let cursor = 0
  scenes.forEach((scene, i) => {
    if (i > 0) cursor += scene.transitionMs
    for (const el of scene.elements) {
      const track = (props[el.id] ??= { elementId: el.id, props: {} })
      ;(track.props.x ??= []).push(key(cursor, el.x))
      ;(track.props.y ??= []).push(key(cursor, el.y))
      ;(track.props.opacity ??= []).push(key(cursor, el.opacity))
    }
    cursor += scene.holdMs
  })
  return Object.values(props)
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test -- src/anim/timeline.test.ts`
Expected: PASS (7 tests).

- [ ] **Step 5: Commit**

```bash
git add src/anim/timeline.ts src/anim/timeline.test.ts
git commit -m "feat: phase 3 keyframe timeline evaluation"
```

---

### Task 6: Unified `evaluate()` entry point

**Files:**
- Create: `src/anim/evaluate.ts`
- Test: `src/anim/evaluate.test.ts`

**Interfaces:**
- Consumes: everything from Tasks 3–5.
- Produces:
  - `evaluate(elements: ExcalidrawElement[], doc: AnimDoc, timeMs: number): SceneElement[]`
  - `totalDuration(elements: ExcalidrawElement[], doc: AnimDoc): number`
  These two are the ONLY animation functions the player and exporters call.

- [ ] **Step 1: Write the failing tests**

`src/anim/evaluate.test.ts`:

```ts
import { evaluate, totalDuration } from './evaluate'
import { emptyAnimDoc } from '../types'
import type { ExcalidrawElement } from '@excalidraw/excalidraw/element/types'

const el = (id: string, x = 0): ExcalidrawElement =>
  ({ id, x, y: 0, width: 10, height: 10, angle: 0, opacity: 100, type: 'rectangle' } as unknown as ExcalidrawElement)

test('drawin mode reports duration from element count', () => {
  const doc = { ...emptyAnimDoc(), mode: 'drawin' as const, drawin: { order: [], perElementMs: 1000, staggerMs: 500 } }
  expect(totalDuration([el('a'), el('b')], doc)).toBe(1500)
})

test('drawin mode attaches per-element draw progress', () => {
  const doc = { ...emptyAnimDoc(), mode: 'drawin' as const, drawin: { order: [], perElementMs: 1000, staggerMs: 500 } }
  const out = evaluate([el('a'), el('b')], doc, 500)
  expect(out.find((s) => s.element.id === 'a')!.drawProgress).toBeCloseTo(0.5)
  expect(out.find((s) => s.element.id === 'b')!.drawProgress).toBe(0)
})

test('scenes mode ignores the live element list and uses the scenes', () => {
  const doc = {
    ...emptyAnimDoc(),
    mode: 'scenes' as const,
    scenes: [
      { id: 's1', name: 's1', elements: [el('a', 0)], transitionMs: 1000, holdMs: 0 },
      { id: 's2', name: 's2', elements: [el('a', 100)], transitionMs: 1000, holdMs: 0 },
    ],
  }
  expect(totalDuration([], doc)).toBe(1000)
  expect(evaluate([], doc, 1000)[0].element.x).toBe(100)
})

test('timeline mode uses the configured duration', () => {
  const doc = { ...emptyAnimDoc(), mode: 'timeline' as const, timelineDurationMs: 4000 }
  expect(totalDuration([el('a')], doc)).toBe(4000)
})

test('evaluate never returns undefined entries', () => {
  const doc = emptyAnimDoc()
  expect(evaluate([], doc, 0)).toEqual([])
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test -- src/anim/evaluate.test.ts`
Expected: FAIL — cannot resolve `./evaluate`.

- [ ] **Step 3: Implement**

`src/anim/evaluate.ts`:

```ts
import type { ExcalidrawElement } from '@excalidraw/excalidraw/element/types'
import type { AnimDoc } from '../types'
import { drawInDuration, drawInProgress, revealOrder } from './drawin'
import { evaluateScenes, scenesDuration, type SceneElement } from './scenes'
import { applyTracks } from './timeline'

const visible = (elements: ExcalidrawElement[]) => elements.filter((e) => !e.isDeleted)

export function totalDuration(elements: ExcalidrawElement[], doc: AnimDoc): number {
  switch (doc.mode) {
    case 'drawin':
      return drawInDuration(visible(elements).length, doc.drawin)
    case 'scenes':
      return scenesDuration(doc.scenes)
    case 'timeline':
      return doc.timelineDurationMs
  }
}

export function evaluate(elements: ExcalidrawElement[], doc: AnimDoc, timeMs: number): SceneElement[] {
  const live = visible(elements)
  switch (doc.mode) {
    case 'drawin': {
      const order = revealOrder(live.map((e) => e.id), doc.drawin)
      const progress = drawInProgress(order, doc.drawin, timeMs)
      return live.map((element) => ({ element, drawProgress: progress.get(element.id) ?? 1 }))
    }
    case 'scenes':
      return evaluateScenes(doc.scenes, timeMs)
    case 'timeline':
      return applyTracks(live, doc.tracks, timeMs)
  }
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test`
Expected: all suites PASS.

- [ ] **Step 5: Commit**

```bash
git add src/anim/evaluate.ts src/anim/evaluate.test.ts
git commit -m "feat: unified animation evaluate() entry point"
```

---

### Task 7: Frame renderer + player

**Files:**
- Create: `src/player/renderFrame.ts`, `src/player/Player.tsx`
- Modify: `src/App.tsx`

**Interfaces:**
- Consumes: `evaluate`, `totalDuration` (Task 6); excalidraw's `exportToCanvas`.
- Produces:
  - `renderFrame(target: HTMLCanvasElement, elements: ExcalidrawElement[], appState: RenderAppState, doc: AnimDoc, timeMs: number, size: { width: number; height: number }): Promise<void>`
  - `<Player elements appState doc playing timeMs onTime onEnded />` React component.

- [ ] **Step 1: Implement the frame renderer**

`src/player/renderFrame.ts`:

```ts
import { exportToCanvas } from '@excalidraw/excalidraw'
import type { ExcalidrawElement } from '@excalidraw/excalidraw/element/types'
import type { AnimDoc } from '../types'
import { evaluate } from '../anim/evaluate'

export interface RenderAppState {
  viewBackgroundColor: string
  exportBackground: boolean
}

/**
 * Draw-in is faked by clipping each element to a growing rect — cheap, works for
 * every element type, and reads as a wipe/reveal.
 * ponytail: real stroke-path dashing per element type is the upgrade path if the
 * wipe ever looks wrong; clipping covers rect/ellipse/arrow/text/freedraw today.
 */
export async function renderFrame(
  target: HTMLCanvasElement,
  elements: ExcalidrawElement[],
  appState: RenderAppState,
  doc: AnimDoc,
  timeMs: number,
  size: { width: number; height: number },
): Promise<void> {
  const frame = evaluate(elements, doc, timeMs)
  const ctx = target.getContext('2d')!
  target.width = size.width
  target.height = size.height
  ctx.clearRect(0, 0, size.width, size.height)
  ctx.fillStyle = appState.viewBackgroundColor
  ctx.fillRect(0, 0, size.width, size.height)

  // Group by draw progress so fully-drawn elements render in one pass.
  const settled = frame.filter((f) => f.drawProgress >= 1).map((f) => f.element)
  const partial = frame.filter((f) => f.drawProgress > 0 && f.drawProgress < 1)

  const draw = async (els: ExcalidrawElement[], clipTo?: { el: ExcalidrawElement; p: number }) => {
    if (els.length === 0) return
    const canvas = await exportToCanvas({
      elements: els,
      appState: { ...appState, exportBackground: false },
      files: null,
      getDimensions: () => ({ width: size.width, height: size.height, scale: 1 }),
    })
    ctx.save()
    if (clipTo) {
      const { el, p } = clipTo
      // clip in canvas space is approximated by a full-height band growing left→right
      const w = size.width * p
      ctx.beginPath()
      ctx.rect(0, 0, w, size.height)
      ctx.clip()
      void el
    }
    ctx.drawImage(canvas, 0, 0, size.width, size.height)
    ctx.restore()
  }

  await draw(settled)
  for (const p of partial) await draw([p.element], { el: p.element, p: p.drawProgress })
}
```

- [ ] **Step 2: Implement the player component**

`src/player/Player.tsx`:

```tsx
import { useEffect, useRef } from 'react'
import type { ExcalidrawElement } from '@excalidraw/excalidraw/element/types'
import type { AnimDoc } from '../types'
import { totalDuration } from '../anim/evaluate'
import { renderFrame, type RenderAppState } from './renderFrame'

interface Props {
  elements: ExcalidrawElement[]
  appState: RenderAppState
  doc: AnimDoc
  playing: boolean
  timeMs: number
  onTime: (t: number) => void
  onEnded: () => void
}

export default function Player({ elements, appState, doc, playing, timeMs, onTime, onEnded }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const raf = useRef(0)
  const lastTs = useRef(0)
  const rendering = useRef(false)

  // Playback clock
  useEffect(() => {
    if (!playing) return
    const duration = totalDuration(elements, doc)
    lastTs.current = performance.now()
    const tick = (ts: number) => {
      const dt = ts - lastTs.current
      lastTs.current = ts
      const next = timeMsRef.current + dt
      if (next >= duration) {
        onTime(duration)
        onEnded()
        return
      }
      onTime(next)
      raf.current = requestAnimationFrame(tick)
    }
    raf.current = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf.current)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, doc, elements])

  // Keep latest time in a ref so the RAF loop doesn't restart every frame.
  const timeMsRef = useRef(timeMs)
  timeMsRef.current = timeMs

  // Render on time/scene change, skipping frames while a render is in flight.
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || rendering.current) return
    rendering.current = true
    const size = { width: canvas.clientWidth, height: canvas.clientHeight }
    renderFrame(canvas, elements, appState, doc, timeMs, size).finally(() => {
      rendering.current = false
    })
  }, [elements, appState, doc, timeMs])

  return <canvas ref={canvasRef} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }} />
}
```

- [ ] **Step 3: Wire the player into App behind a preview toggle**

`src/App.tsx`:

```tsx
import { useCallback, useState } from 'react'
import { Excalidraw } from '@excalidraw/excalidraw'
import '@excalidraw/excalidraw/index.css'
import type { ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types'
import type { ExcalidrawElement } from '@excalidraw/excalidraw/element/types'
import { emptyAnimDoc, type AnimDoc } from './types'
import Player from './player/Player'
import { totalDuration } from './anim/evaluate'

export default function App() {
  const [api, setApi] = useState<ExcalidrawImperativeAPI | null>(null)
  const [doc, setDoc] = useState<AnimDoc>(emptyAnimDoc)
  const [preview, setPreview] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [timeMs, setTimeMs] = useState(0)

  const elements: ExcalidrawElement[] = api ? (api.getSceneElements() as ExcalidrawElement[]) : []
  const appState = {
    viewBackgroundColor: api?.getAppState().viewBackgroundColor ?? '#121212',
    exportBackground: true,
  }

  const play = useCallback(() => {
    setPreview(true)
    setTimeMs(0)
    setPlaying(true)
  }, [])

  return (
    <div style={{ position: 'fixed', inset: 0 }}>
      <Excalidraw excalidrawAPI={setApi} theme="dark" />
      {preview && (
        <div style={{ position: 'absolute', inset: 0, background: '#000' }}>
          <Player
            elements={elements}
            appState={appState}
            doc={doc}
            playing={playing}
            timeMs={timeMs}
            onTime={setTimeMs}
            onEnded={() => setPlaying(false)}
          />
        </div>
      )}
      <div style={{ position: 'absolute', bottom: 12, left: '50%', transform: 'translateX(-50%)', zIndex: 10, display: 'flex', gap: 8, background: '#232329', padding: 8, borderRadius: 8 }}>
        <button onClick={play}>Play</button>
        <button onClick={() => { setPlaying(false); setPreview(false) }}>Edit</button>
        <input
          type="range"
          min={0}
          max={Math.max(1, totalDuration(elements, doc))}
          value={timeMs}
          onChange={(e) => { setPreview(true); setPlaying(false); setTimeMs(Number(e.target.value)) }}
        />
        <span style={{ color: '#ccc' }}>{(timeMs / 1000).toFixed(1)}s</span>
        <button onClick={() => setDoc({ ...doc })}>Refresh</button>
      </div>
    </div>
  )
}
```

- [ ] **Step 4: Verify in the browser**

Run: `npm run dev`
Steps: draw three shapes → click **Play**.
Expected: shapes wipe in one after another, then playback stops; **Edit** returns to the editor; dragging the scrubber shows intermediate frames.

- [ ] **Step 5: Commit**

```bash
git add src/player src/App.tsx
git commit -m "feat: animation player canvas with draw-in playback"
```

---

### Task 8: Still exports (PNG / JPG)

**Files:**
- Create: `src/export/still.ts`, `src/export/download.ts`
- Test: `src/export/download.test.ts`

**Interfaces:**
- Consumes: excalidraw `exportToBlob`.
- Produces:
  - `downloadBlob(blob: Blob, filename: string): void`
  - `safeFilename(name: string, ext: string): string`
  - `exportStill(elements, appState, format: 'png' | 'jpeg', name: string): Promise<void>`

- [ ] **Step 1: Write the failing test**

`src/export/download.test.ts`:

```ts
import { safeFilename } from './download'

test('safeFilename strips path characters and appends the extension', () => {
  expect(safeFilename('my/diagram: v2', 'png')).toBe('my-diagram-v2.png')
})

test('safeFilename falls back to a default name', () => {
  expect(safeFilename('   ', 'gif')).toBe('drawmotion.gif')
})

test('safeFilename does not double the extension', () => {
  expect(safeFilename('demo.png', 'png')).toBe('demo.png')
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- src/export/download.test.ts`
Expected: FAIL — cannot resolve `./download`.

- [ ] **Step 3: Implement**

`src/export/download.ts`:

```ts
export function safeFilename(name: string, ext: string): string {
  const base = name.replace(/\.[a-z0-9]+$/i, '').replace(/[^a-z0-9-_ ]+/gi, '-').trim().replace(/\s+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '')
  return `${base || 'drawmotion'}.${ext}`
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}
```

`src/export/still.ts`:

```ts
import { exportToBlob } from '@excalidraw/excalidraw'
import type { ExcalidrawElement } from '@excalidraw/excalidraw/element/types'
import { downloadBlob, safeFilename } from './download'
import type { RenderAppState } from '../player/renderFrame'

export async function exportStill(
  elements: ExcalidrawElement[],
  appState: RenderAppState,
  format: 'png' | 'jpeg',
  name: string,
): Promise<void> {
  const blob = await exportToBlob({
    elements,
    appState: { ...appState, exportBackground: true },
    files: null,
    mimeType: format === 'png' ? 'image/png' : 'image/jpeg',
    quality: 0.92,
  })
  downloadBlob(blob, safeFilename(name, format === 'png' ? 'png' : 'jpg'))
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test -- src/export/download.test.ts`
Expected: PASS (3 tests).

- [ ] **Step 5: Commit**

```bash
git add src/export/still.ts src/export/download.ts src/export/download.test.ts
git commit -m "feat: png/jpg still export"
```

---

### Task 9: Offline frame stream

**Files:**
- Create: `src/export/frames.ts`
- Test: `src/export/frames.test.ts`

**Interfaces:**
- Consumes: `totalDuration` (Task 6), `renderFrame` (Task 7).
- Produces:
  - `frameTimes(durationMs: number, fps: number): number[]` — pure, testable.
  - `renderFrames(elements, appState, doc, opts: { fps: number; width: number; height: number }, onFrame: (canvas: HTMLCanvasElement, index: number, total: number) => Promise<void>): Promise<void>`

- [ ] **Step 1: Write the failing test**

`src/export/frames.test.ts`:

```ts
import { frameTimes } from './frames'

test('frameTimes covers the duration at the requested fps', () => {
  expect(frameTimes(1000, 10)).toEqual([0, 100, 200, 300, 400, 500, 600, 700, 800, 900, 1000])
})

test('frameTimes always emits at least one frame', () => {
  expect(frameTimes(0, 30)).toEqual([0])
})

test('frameTimes guards against zero or negative fps', () => {
  expect(frameTimes(1000, 0)).toEqual([0])
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- src/export/frames.test.ts`
Expected: FAIL — cannot resolve `./frames`.

- [ ] **Step 3: Implement**

`src/export/frames.ts`:

```ts
import type { ExcalidrawElement } from '@excalidraw/excalidraw/element/types'
import type { AnimDoc } from '../types'
import { totalDuration } from '../anim/evaluate'
import { renderFrame, type RenderAppState } from '../player/renderFrame'

export function frameTimes(durationMs: number, fps: number): number[] {
  if (fps <= 0 || durationMs <= 0) return [0]
  const step = 1000 / fps
  const times: number[] = []
  for (let t = 0; t < durationMs; t += step) times.push(Math.round(t))
  times.push(Math.round(durationMs))
  return times
}

export interface FrameOpts {
  fps: number
  width: number
  height: number
}

export async function renderFrames(
  elements: ExcalidrawElement[],
  appState: RenderAppState,
  doc: AnimDoc,
  opts: FrameOpts,
  onFrame: (canvas: HTMLCanvasElement, index: number, total: number) => Promise<void>,
): Promise<void> {
  const times = frameTimes(totalDuration(elements, doc), opts.fps)
  const canvas = document.createElement('canvas')
  for (let i = 0; i < times.length; i++) {
    await renderFrame(canvas, elements, appState, doc, times[i], { width: opts.width, height: opts.height })
    await onFrame(canvas, i, times.length)
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test -- src/export/frames.test.ts`
Expected: PASS (3 tests).

- [ ] **Step 5: Commit**

```bash
git add src/export/frames.ts src/export/frames.test.ts
git commit -m "feat: deterministic offline frame stream for exports"
```

---

### Task 10: GIF export

**Files:**
- Create: `src/export/gif.ts`
- Modify: `package.json` (add `gifenc`)

**Interfaces:**
- Consumes: `renderFrames` (Task 9), `downloadBlob`/`safeFilename` (Task 8).
- Produces: `exportGif(elements, appState, doc, opts: FrameOpts, name: string, onProgress?: (p: number) => void): Promise<void>`

- [ ] **Step 1: Install the encoder**

```bash
npm i gifenc
```

- [ ] **Step 2: Implement**

`src/export/gif.ts`:

```ts
import { GIFEncoder, quantize, applyPalette } from 'gifenc'
import type { ExcalidrawElement } from '@excalidraw/excalidraw/element/types'
import type { AnimDoc } from '../types'
import type { RenderAppState } from '../player/renderFrame'
import { renderFrames, type FrameOpts } from './frames'
import { downloadBlob, safeFilename } from './download'

export async function exportGif(
  elements: ExcalidrawElement[],
  appState: RenderAppState,
  doc: AnimDoc,
  opts: FrameOpts,
  name: string,
  onProgress?: (p: number) => void,
): Promise<void> {
  const gif = GIFEncoder()
  const delay = Math.round(1000 / opts.fps)

  await renderFrames(elements, appState, doc, opts, async (canvas, i, total) => {
    const ctx = canvas.getContext('2d')!
    const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height)
    const palette = quantize(data, 256)
    const index = applyPalette(data, palette)
    gif.writeFrame(index, canvas.width, canvas.height, { palette, delay })
    onProgress?.((i + 1) / total)
  })

  gif.finish()
  downloadBlob(new Blob([gif.bytesView()], { type: 'image/gif' }), safeFilename(name, 'gif'))
}
```

- [ ] **Step 3: Verify in the browser**

Run: `npm run dev`
Steps: draw a few shapes → Export → GIF (fps 15, 800×600).
Expected: a `.gif` downloads and plays the draw-in animation in an image viewer/browser.

- [ ] **Step 4: Commit**

```bash
git add package.json package-lock.json src/export/gif.ts
git commit -m "feat: animated gif export via gifenc"
```

---

### Task 11: MP4 export (WebCodecs) with WebM fallback

**Files:**
- Create: `src/export/video.ts`
- Modify: `package.json` (add `mp4-muxer`)

**Interfaces:**
- Consumes: `renderFrames` (Task 9), `downloadBlob`/`safeFilename` (Task 8).
- Produces:
  - `canUseWebCodecs(): boolean`
  - `exportVideo(elements, appState, doc, opts: FrameOpts, name: string, onProgress?: (p: number) => void): Promise<void>` — writes `.mp4` when WebCodecs is available, otherwise `.webm`.

- [ ] **Step 1: Install the muxer**

```bash
npm i mp4-muxer
```

- [ ] **Step 2: Implement**

`src/export/video.ts`:

```ts
import { Muxer, ArrayBufferTarget } from 'mp4-muxer'
import type { ExcalidrawElement } from '@excalidraw/excalidraw/element/types'
import type { AnimDoc } from '../types'
import type { RenderAppState } from '../player/renderFrame'
import { renderFrames, type FrameOpts } from './frames'
import { downloadBlob, safeFilename } from './download'

export const canUseWebCodecs = () =>
  typeof VideoEncoder !== 'undefined' && typeof VideoFrame !== 'undefined'

/** H.264 needs even dimensions. */
const even = (n: number) => (n % 2 === 0 ? n : n - 1)

async function exportMp4(
  elements: ExcalidrawElement[],
  appState: RenderAppState,
  doc: AnimDoc,
  opts: FrameOpts,
  name: string,
  onProgress?: (p: number) => void,
): Promise<void> {
  const width = even(opts.width)
  const height = even(opts.height)
  const muxer = new Muxer({
    target: new ArrayBufferTarget(),
    video: { codec: 'avc', width, height },
    fastStart: 'in-memory',
  })

  const encoder = new VideoEncoder({
    output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
    error: (e) => {
      throw e
    },
  })
  encoder.configure({
    codec: 'avc1.4d0028',
    width,
    height,
    bitrate: 4_000_000,
    framerate: opts.fps,
  })

  const frameDurationUs = Math.round(1_000_000 / opts.fps)
  await renderFrames(elements, appState, doc, { ...opts, width, height }, async (canvas, i, total) => {
    const frame = new VideoFrame(canvas, { timestamp: i * frameDurationUs, duration: frameDurationUs })
    encoder.encode(frame, { keyFrame: i % (opts.fps * 2) === 0 })
    frame.close()
    onProgress?.((i + 1) / total)
    // Keep the encoder queue short so memory stays bounded on long animations.
    if (encoder.encodeQueueSize > 10) await new Promise((r) => setTimeout(r, 0))
  })

  await encoder.flush()
  encoder.close()
  muxer.finalize()
  const { buffer } = muxer.target as ArrayBufferTarget
  downloadBlob(new Blob([buffer], { type: 'video/mp4' }), safeFilename(name, 'mp4'))
}

/** ponytail: MediaRecorder records in real time — only used where WebCodecs is missing. */
async function exportWebm(
  elements: ExcalidrawElement[],
  appState: RenderAppState,
  doc: AnimDoc,
  opts: FrameOpts,
  name: string,
  onProgress?: (p: number) => void,
): Promise<void> {
  const canvas = document.createElement('canvas')
  canvas.width = opts.width
  canvas.height = opts.height
  const stream = canvas.captureStream(opts.fps)
  const chunks: Blob[] = []
  const rec = new MediaRecorder(stream, { mimeType: 'video/webm' })
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data)
  const stopped = new Promise<void>((res) => (rec.onstop = () => res()))
  rec.start()

  const ctx = canvas.getContext('2d')!
  await renderFrames(elements, appState, doc, opts, async (frameCanvas, i, total) => {
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(frameCanvas, 0, 0, canvas.width, canvas.height)
    onProgress?.((i + 1) / total)
    await new Promise((r) => setTimeout(r, 1000 / opts.fps))
  })

  rec.stop()
  await stopped
  downloadBlob(new Blob(chunks, { type: 'video/webm' }), safeFilename(name, 'webm'))
}

export function exportVideo(
  elements: ExcalidrawElement[],
  appState: RenderAppState,
  doc: AnimDoc,
  opts: FrameOpts,
  name: string,
  onProgress?: (p: number) => void,
): Promise<void> {
  return canUseWebCodecs()
    ? exportMp4(elements, appState, doc, opts, name, onProgress)
    : exportWebm(elements, appState, doc, opts, name, onProgress)
}
```

- [ ] **Step 3: Verify in the browser**

Run: `npm run dev`
Steps: draw shapes → Export → MP4 (30fps, 1280×720).
Expected: an `.mp4` downloads and plays in the OS video player; duration ≈ the animation duration.

- [ ] **Step 4: Commit**

```bash
git add package.json package-lock.json src/export/video.ts
git commit -m "feat: mp4 export via webcodecs with webm fallback"
```

---

### Task 12: Persistence (IndexedDB + JSON import/export)

**Files:**
- Create: `src/store/persist.ts`
- Test: `src/store/persist.test.ts`
- Modify: `package.json` (add `idb-keyval`), `src/App.tsx`

**Interfaces:**
- Consumes: `AnimDoc`, `emptyAnimDoc` (Task 1).
- Produces:
  - `interface Project { id: string; name: string; updatedAt: number; elements: ExcalidrawElement[]; appState: { viewBackgroundColor: string }; doc: AnimDoc }`
  - `serializeProject(p: Project): string`, `parseProject(json: string): Project` (throws `Error` on bad input)
  - `saveProject(p: Project): Promise<void>`, `loadProject(id): Promise<Project | undefined>`, `listProjects(): Promise<Project[]>` (newest first), `deleteProject(id): Promise<void>`
  - `newProjectId(): string`

- [ ] **Step 1: Write the failing tests**

`src/store/persist.test.ts`:

```ts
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
  const raw = JSON.stringify({ id: 'p2', name: 'x', updatedAt: 0, elements: [], appState: { viewBackgroundColor: '#fff' } })
  expect(parseProject(raw).doc.mode).toBe('drawin')
})

test('newProjectId returns unique ids', () => {
  expect(newProjectId()).not.toBe(newProjectId())
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test -- src/store/persist.test.ts`
Expected: FAIL — cannot resolve `./persist`.

- [ ] **Step 3: Implement**

```bash
npm i idb-keyval
```

`src/store/persist.ts`:

```ts
import { get, set, del, keys } from 'idb-keyval'
import type { ExcalidrawElement } from '@excalidraw/excalidraw/element/types'
import { emptyAnimDoc, type AnimDoc } from '../types'

export interface Project {
  id: string
  name: string
  updatedAt: number
  elements: ExcalidrawElement[]
  appState: { viewBackgroundColor: string }
  doc: AnimDoc
}

const KEY = (id: string) => `drawmotion:project:${id}`

export const newProjectId = () => `p_${Math.random().toString(36).slice(2)}_${Date.now().toString(36)}`

export const serializeProject = (p: Project) => JSON.stringify(p)

export function parseProject(json: string): Project {
  const raw = JSON.parse(json) as Partial<Project>
  if (!raw || typeof raw.id !== 'string' || !Array.isArray(raw.elements)) {
    throw new Error('Not a Drawmotion project file')
  }
  return {
    id: raw.id,
    name: raw.name ?? 'Untitled',
    updatedAt: raw.updatedAt ?? 0,
    elements: raw.elements,
    appState: raw.appState ?? { viewBackgroundColor: '#121212' },
    doc: raw.doc ?? emptyAnimDoc(),
  }
}

export const saveProject = (p: Project) => set(KEY(p.id), { ...p, updatedAt: Date.now() })

export const loadProject = (id: string) => get<Project>(KEY(id))

export const deleteProject = (id: string) => del(KEY(id))

export async function listProjects(): Promise<Project[]> {
  const all = await keys()
  const ids = all.filter((k): k is string => typeof k === 'string' && k.startsWith('drawmotion:project:'))
  const projects = await Promise.all(ids.map((k) => get<Project>(k)))
  return projects.filter((p): p is Project => !!p).sort((a, b) => b.updatedAt - a.updatedAt)
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test -- src/store/persist.test.ts`
Expected: PASS (5 tests).

- [ ] **Step 5: Wire autosave into App**

In `src/App.tsx`, add a debounced autosave and initial load:

```tsx
// inside App
const [projectId] = useState<string>(() => localStorage.getItem('drawmotion:last') ?? newProjectId())
const [name, setName] = useState('Untitled')

useEffect(() => {
  localStorage.setItem('drawmotion:last', projectId)
  loadProject(projectId).then((p) => {
    if (!p || !api) return
    setName(p.name)
    setDoc(p.doc)
    api.updateScene({ elements: p.elements })
  })
}, [api, projectId])

useEffect(() => {
  if (!api) return
  const id = setTimeout(() => {
    saveProject({
      id: projectId,
      name,
      updatedAt: Date.now(),
      elements: api.getSceneElements() as ExcalidrawElement[],
      appState: { viewBackgroundColor: api.getAppState().viewBackgroundColor },
      doc,
    })
  }, 800)
  return () => clearTimeout(id)
}, [api, projectId, name, doc, tick])
```

Where `tick` is a counter bumped from `<Excalidraw onChange={() => setTick((n) => n + 1)} />`.

- [ ] **Step 6: Verify in the browser**

Run: `npm run dev`
Steps: draw shapes → refresh the page.
Expected: the drawing is still there.

- [ ] **Step 7: Commit**

```bash
git add package.json package-lock.json src/store src/App.tsx
git commit -m "feat: indexeddb autosave and project serialization"
```

---

### Task 13: Animation panel UI (mode switch, playback, export menu)

**Files:**
- Create: `src/ui/AnimationPanel.tsx`, `src/ui/ExportMenu.tsx`, `src/ui/panel.css`
- Modify: `src/App.tsx`

**Interfaces:**
- Consumes: `AnimDoc` (Task 1), `totalDuration` (Task 6), `exportStill` (Task 8), `exportGif` (Task 10), `exportVideo`/`canUseWebCodecs` (Task 11).
- Produces:
  - `<AnimationPanel doc onDoc playing onPlay onPause timeMs onTime durationMs onExport />`
  - `<ExportMenu open onClose onExport(format: 'png'|'jpg'|'gif'|'mp4', opts: { fps: number; width: number; height: number }) busy progress />`

- [ ] **Step 1: Build the export menu**

`src/ui/ExportMenu.tsx`:

```tsx
import { useState } from 'react'
import { canUseWebCodecs } from '../export/video'

export type ExportFormat = 'png' | 'jpg' | 'gif' | 'mp4'

interface Props {
  open: boolean
  busy: boolean
  progress: number
  onClose: () => void
  onExport: (format: ExportFormat, opts: { fps: number; width: number; height: number }) => void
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
      <label>Width <input type="number" value={width} min={64} max={4096} onChange={(e) => setWidth(Number(e.target.value))} /></label>
      <label>Height <input type="number" value={height} min={64} max={4096} onChange={(e) => setHeight(Number(e.target.value))} /></label>
      <label>FPS <input type="number" value={fps} min={1} max={60} onChange={(e) => setFps(Number(e.target.value))} /></label>
      <div className="dm-row">
        <button disabled={busy} onClick={() => onExport('png', opts)}>PNG</button>
        <button disabled={busy} onClick={() => onExport('jpg', opts)}>JPG</button>
        <button disabled={busy} onClick={() => onExport('gif', opts)}>GIF</button>
        <button disabled={busy} onClick={() => onExport('mp4', opts)}>
          {canUseWebCodecs() ? 'MP4' : 'WebM'}
        </button>
      </div>
      {busy && <progress value={progress} max={1} />}
      <button onClick={onClose} disabled={busy}>Close</button>
    </div>
  )
}
```

- [ ] **Step 2: Build the animation panel**

`src/ui/AnimationPanel.tsx`:

```tsx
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
}

const MODES: { id: AnimMode; label: string }[] = [
  { id: 'drawin', label: 'Draw-in' },
  { id: 'scenes', label: 'Scenes' },
  { id: 'timeline', label: 'Timeline' },
]

export default function AnimationPanel({ doc, onDoc, playing, onPlay, onPause, timeMs, onTime, durationMs, onExport }: Props) {
  return (
    <div className="dm-panel">
      <div className="dm-row">
        {MODES.map((m) => (
          <button key={m.id} className={doc.mode === m.id ? 'dm-active' : ''} onClick={() => onDoc({ ...doc, mode: m.id })}>
            {m.label}
          </button>
        ))}
      </div>

      <button onClick={playing ? onPause : onPlay}>{playing ? '⏸' : '▶'}</button>
      <input className="dm-scrub" type="range" min={0} max={Math.max(1, durationMs)} value={Math.min(timeMs, durationMs)} onChange={(e) => onTime(Number(e.target.value))} />
      <span className="dm-time">{(timeMs / 1000).toFixed(1)} / {(durationMs / 1000).toFixed(1)}s</span>

      {doc.mode === 'drawin' && (
        <>
          <label>Speed <input type="number" min={100} max={5000} step={100} value={doc.drawin.perElementMs} onChange={(e) => onDoc({ ...doc, drawin: { ...doc.drawin, perElementMs: Number(e.target.value) } })} /></label>
          <label>Stagger <input type="number" min={-2000} max={3000} step={50} value={doc.drawin.staggerMs} onChange={(e) => onDoc({ ...doc, drawin: { ...doc.drawin, staggerMs: Number(e.target.value) } })} /></label>
        </>
      )}

      {doc.mode === 'timeline' && (
        <label>Duration <input type="number" min={500} step={500} value={doc.timelineDurationMs} onChange={(e) => onDoc({ ...doc, timelineDurationMs: Number(e.target.value) })} /></label>
      )}

      <button onClick={onExport}>Export</button>
    </div>
  )
}
```

`src/ui/panel.css`:

```css
.dm-panel {
  position: absolute; bottom: 16px; left: 50%; transform: translateX(-50%);
  z-index: 10; display: flex; align-items: center; gap: 10px;
  background: #232329; color: #e3e3e8; padding: 8px 12px; border-radius: 10px;
  box-shadow: 0 4px 16px rgba(0,0,0,.4); font: 13px/1.4 system-ui, sans-serif;
}
.dm-panel button { background: #31303b; color: #e3e3e8; border: 0; border-radius: 6px; padding: 6px 10px; cursor: pointer; }
.dm-panel button.dm-active { background: #5b57d1; }
.dm-panel input[type="number"] { width: 72px; background: #1b1b1f; color: #e3e3e8; border: 1px solid #3a3a44; border-radius: 4px; padding: 3px 5px; }
.dm-scrub { width: 240px; }
.dm-row { display: flex; gap: 6px; }
.dm-modal {
  position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%);
  z-index: 20; background: #232329; color: #e3e3e8; padding: 18px 22px;
  border-radius: 12px; display: flex; flex-direction: column; gap: 10px;
  box-shadow: 0 8px 32px rgba(0,0,0,.5); font: 13px/1.4 system-ui, sans-serif;
}
.dm-modal input { background: #1b1b1f; color: #e3e3e8; border: 1px solid #3a3a44; border-radius: 4px; padding: 3px 6px; margin-left: 6px; }
.dm-modal button { background: #31303b; color: #e3e3e8; border: 0; border-radius: 6px; padding: 6px 12px; cursor: pointer; }
```

- [ ] **Step 3: Replace the ad-hoc controls in App with the panel + export wiring**

In `src/App.tsx`, delete the inline control bar from Task 7 and render:

```tsx
<AnimationPanel
  doc={doc}
  onDoc={setDoc}
  playing={playing}
  onPlay={() => { setPreview(true); setPlaying(true) }}
  onPause={() => setPlaying(false)}
  timeMs={timeMs}
  onTime={(t) => { setPreview(true); setPlaying(false); setTimeMs(t) }}
  durationMs={totalDuration(elements, doc)}
  onExport={() => setExportOpen(true)}
/>

<ExportMenu
  open={exportOpen}
  busy={busy}
  progress={progress}
  onClose={() => setExportOpen(false)}
  onExport={async (format, opts) => {
    setBusy(true)
    setProgress(0)
    try {
      if (format === 'png' || format === 'jpg') {
        await exportStill(elements, appState, format === 'png' ? 'png' : 'jpeg', name)
      } else if (format === 'gif') {
        await exportGif(elements, appState, doc, opts, name, setProgress)
      } else {
        await exportVideo(elements, appState, doc, opts, name, setProgress)
      }
    } catch (err) {
      alert(`Export failed: ${err instanceof Error ? err.message : String(err)}`)
    } finally {
      setBusy(false)
    }
  }}
/>
```

Add `const [exportOpen, setExportOpen] = useState(false)`, `const [busy, setBusy] = useState(false)`, `const [progress, setProgress] = useState(0)` and import `./ui/panel.css`.

- [ ] **Step 4: Verify in the browser**

Run: `npm run dev`
Steps: switch modes, adjust speed/stagger, play, then export each of PNG / JPG / GIF / MP4.
Expected: mode buttons highlight, playback respects speed/stagger, all four files download, and a failed export shows an alert rather than a blank screen.

- [ ] **Step 5: Commit**

```bash
git add src/ui src/App.tsx
git commit -m "feat: animation panel and export menu"
```

---

### Task 14: Scene strip UI (Phase 2 workflow)

**Files:**
- Create: `src/ui/SceneStrip.tsx`
- Modify: `src/App.tsx`, `src/ui/panel.css`

**Interfaces:**
- Consumes: `Scene`, `AnimDoc` (Task 1), `scenesToTracks` (Task 5).
- Produces: `<SceneStrip doc onDoc onCapture onApply activeId />` where
  - `onCapture()` — App snapshots the current editor elements into a new scene.
  - `onApply(scene)` — App pushes that scene's elements back into the editor for editing.

- [ ] **Step 1: Build the strip**

`src/ui/SceneStrip.tsx`:

```tsx
import type { AnimDoc, Scene } from '../types'

interface Props {
  doc: AnimDoc
  onDoc: (doc: AnimDoc) => void
  onCapture: () => void
  onApply: (scene: Scene) => void
  activeId: string | null
}

export default function SceneStrip({ doc, onDoc, onCapture, onApply, activeId }: Props) {
  const update = (scenes: Scene[]) => onDoc({ ...doc, scenes })
  const move = (i: number, dir: -1 | 1) => {
    const next = [...doc.scenes]
    const j = i + dir
    if (j < 0 || j >= next.length) return
    ;[next[i], next[j]] = [next[j], next[i]]
    update(next)
  }

  return (
    <div className="dm-scenes">
      {doc.scenes.map((s, i) => (
        <div key={s.id} className={`dm-scene ${activeId === s.id ? 'dm-active' : ''}`}>
          <button onClick={() => onApply(s)} title="Edit this scene">{i + 1}. {s.name}</button>
          <label>t <input type="number" min={0} step={100} value={s.transitionMs} onChange={(e) => update(doc.scenes.map((x) => (x.id === s.id ? { ...x, transitionMs: Number(e.target.value) } : x)))} /></label>
          <label>hold <input type="number" min={0} step={100} value={s.holdMs} onChange={(e) => update(doc.scenes.map((x) => (x.id === s.id ? { ...x, holdMs: Number(e.target.value) } : x)))} /></label>
          <button onClick={() => move(i, -1)} title="Move earlier">←</button>
          <button onClick={() => move(i, 1)} title="Move later">→</button>
          <button onClick={() => update(doc.scenes.filter((x) => x.id !== s.id))} title="Delete scene">✕</button>
        </div>
      ))}
      <button onClick={onCapture}>+ Capture scene</button>
    </div>
  )
}
```

Append to `src/ui/panel.css`:

```css
.dm-scenes {
  position: absolute; bottom: 74px; left: 50%; transform: translateX(-50%);
  z-index: 10; display: flex; flex-wrap: wrap; gap: 8px; max-width: 90vw;
  background: #232329; color: #e3e3e8; padding: 8px 12px; border-radius: 10px;
  font: 12px/1.4 system-ui, sans-serif;
}
.dm-scene { display: flex; align-items: center; gap: 4px; background: #1b1b1f; padding: 4px 6px; border-radius: 6px; }
.dm-scene.dm-active { outline: 2px solid #5b57d1; }
.dm-scenes button { background: #31303b; color: #e3e3e8; border: 0; border-radius: 5px; padding: 4px 8px; cursor: pointer; }
.dm-scenes input[type="number"] { width: 56px; background: #121215; color: #e3e3e8; border: 1px solid #3a3a44; border-radius: 4px; padding: 2px 4px; }
```

- [ ] **Step 2: Wire capture/apply in App**

In `src/App.tsx`:

```tsx
const [activeScene, setActiveScene] = useState<string | null>(null)

const captureScene = () => {
  if (!api) return
  const elements = structuredClone(api.getSceneElements()) as ExcalidrawElement[]
  const scene: Scene = {
    id: `s_${Math.random().toString(36).slice(2)}`,
    name: `Scene ${doc.scenes.length + 1}`,
    elements,
    transitionMs: 800,
    holdMs: 600,
  }
  setDoc({ ...doc, scenes: [...doc.scenes, scene] })
  setActiveScene(scene.id)
}

const applyScene = (scene: Scene) => {
  api?.updateScene({ elements: structuredClone(scene.elements) })
  setActiveScene(scene.id)
  setPreview(false)
}
```

Render `<SceneStrip … />` only when `doc.mode === 'scenes'`.

Also add a "Convert scenes → keyframes" button in the timeline mode branch of
`AnimationPanel` usage in App:

```tsx
{doc.mode === 'timeline' && doc.scenes.length > 1 && (
  <button onClick={() => setDoc({ ...doc, tracks: scenesToTracks(doc.scenes), timelineDurationMs: scenesDuration(doc.scenes) })}>
    Import scenes as keyframes
  </button>
)}
```

- [ ] **Step 3: Verify in the browser**

Run: `npm run dev`
Steps: mode → Scenes. Draw a box → Capture scene. Move the box, add a circle → Capture scene. Play.
Expected: the box glides to its new position while the circle wipes in; clicking a scene number loads it back into the editor.

- [ ] **Step 4: Commit**

```bash
git add src/ui/SceneStrip.tsx src/ui/panel.css src/App.tsx
git commit -m "feat: scene strip for magic-move authoring"
```

---

### Task 15: Timeline UI (Phase 3 authoring)

**Files:**
- Create: `src/ui/Timeline.tsx`
- Modify: `src/App.tsx`, `src/ui/panel.css`

**Interfaces:**
- Consumes: `AnimDoc`, `ElementTrack`, `TrackProp` (Task 1).
- Produces: `<Timeline doc onDoc elements selectedIds timeMs onTime />` — one row per tracked element, a "keyframe here" button per property that records the element's current value at `timeMs`.

- [ ] **Step 1: Build the timeline**

`src/ui/Timeline.tsx`:

```tsx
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
    case 'x': return el.x
    case 'y': return el.y
    case 'scale': return 1
    case 'angle': return el.angle
    case 'opacity': return el.opacity
  }
}

export default function Timeline({ doc, onDoc, elements, selectedIds, timeMs, onTime }: Props) {
  const byId = new Map(elements.map((e) => [e.id, e]))
  const trackedIds = new Set(doc.tracks.map((t) => t.elementId))
  const rows = [...trackedIds, ...selectedIds.filter((id) => !trackedIds.has(id))]

  const addKey = (elementId: string, prop: TrackProp) => {
    const el = byId.get(elementId)
    if (!el) return
    const value = currentValue(el, prop)
    const tracks: ElementTrack[] = doc.tracks.some((t) => t.elementId === elementId)
      ? doc.tracks.map((t) => {
          if (t.elementId !== elementId) return t
          const keys = [...(t.props[prop] ?? []).filter((k) => k.timeMs !== timeMs), { timeMs, value, easing: 'easeInOut' as const }]
          return { ...t, props: { ...t.props, [prop]: keys.sort((a, b) => a.timeMs - b.timeMs) } }
        })
      : [...doc.tracks, { elementId, props: { [prop]: [{ timeMs, value, easing: 'easeInOut' as const }] } }]
    onDoc({ ...doc, tracks })
  }

  const clearTrack = (elementId: string) =>
    onDoc({ ...doc, tracks: doc.tracks.filter((t) => t.elementId !== elementId) })

  if (rows.length === 0) {
    return <div className="dm-timeline">Select an element on the canvas to add keyframes.</div>
  }

  return (
    <div className="dm-timeline">
      {rows.map((id) => {
        const track = doc.tracks.find((t) => t.elementId === id)
        const el = byId.get(id)
        return (
          <div key={id} className="dm-track">
            <span className="dm-track-name">{el ? el.type : 'missing'} {id.slice(0, 4)}</span>
            {PROPS.map((prop) => (
              <button key={prop} onClick={() => addKey(id, prop)} title={`Key ${prop} at ${(timeMs / 1000).toFixed(1)}s`}>
                {prop}
                {track?.props[prop]?.length ? ` (${track.props[prop]!.length})` : ''}
              </button>
            ))}
            <div className="dm-keys">
              {PROPS.flatMap((prop) =>
                (track?.props[prop] ?? []).map((k) => (
                  <button
                    key={`${prop}-${k.timeMs}`}
                    className="dm-key"
                    style={{ left: `${(k.timeMs / Math.max(1, doc.timelineDurationMs)) * 100}%` }}
                    onClick={() => onTime(k.timeMs)}
                    title={`${prop} @ ${(k.timeMs / 1000).toFixed(2)}s = ${k.value.toFixed(1)}`}
                  />
                )),
              )}
            </div>
            {track && <button onClick={() => clearTrack(id)} title="Remove all keyframes">✕</button>}
          </div>
        )
      })}
    </div>
  )
}
```

Append to `src/ui/panel.css`:

```css
.dm-timeline {
  position: absolute; bottom: 74px; left: 50%; transform: translateX(-50%);
  z-index: 10; width: min(90vw, 900px); max-height: 30vh; overflow-y: auto;
  background: #232329; color: #e3e3e8; padding: 8px 12px; border-radius: 10px;
  font: 12px/1.4 system-ui, sans-serif; display: flex; flex-direction: column; gap: 6px;
}
.dm-track { display: flex; align-items: center; gap: 6px; }
.dm-track-name { width: 110px; color: #a8a8b3; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dm-timeline button { background: #31303b; color: #e3e3e8; border: 0; border-radius: 5px; padding: 3px 7px; cursor: pointer; }
.dm-keys { position: relative; flex: 1; height: 14px; background: #1b1b1f; border-radius: 3px; }
.dm-keys .dm-key {
  position: absolute; top: 2px; width: 10px; height: 10px; padding: 0;
  background: #5b57d1; border-radius: 2px; transform: translateX(-5px) rotate(45deg);
}
```

- [ ] **Step 2: Wire into App**

In `src/App.tsx`, render when `doc.mode === 'timeline'`:

```tsx
<Timeline
  doc={doc}
  onDoc={setDoc}
  elements={elements}
  selectedIds={api ? Object.keys(api.getAppState().selectedElementIds) : []}
  timeMs={timeMs}
  onTime={setTimeMs}
/>
```

- [ ] **Step 3: Verify in the browser**

Run: `npm run dev`
Steps: mode → Timeline. Select a box, scrub to 0s, click `x` and `y`. Move the box, scrub to 2s, click `x` and `y` again. Play.
Expected: the box animates between the two keyed positions; keyframe diamonds appear on the track and clicking one jumps the scrubber there.

- [ ] **Step 4: Commit**

```bash
git add src/ui/Timeline.tsx src/ui/panel.css src/App.tsx
git commit -m "feat: keyframe timeline authoring ui"
```

---

### Task 16: Project menu (open/rename/delete/duplicate, JSON import/export)

**Files:**
- Create: `src/ui/ProjectMenu.tsx`
- Modify: `src/App.tsx`, `src/ui/panel.css`

**Interfaces:**
- Consumes: `listProjects`, `saveProject`, `deleteProject`, `serializeProject`, `parseProject`, `newProjectId`, `Project` (Task 12); `downloadBlob`, `safeFilename` (Task 8).
- Produces: `<ProjectMenu currentId name onName onOpen onNew onImport onExportJson />`

- [ ] **Step 1: Build the menu**

`src/ui/ProjectMenu.tsx`:

```tsx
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
}

export default function ProjectMenu({ currentId, name, onName, onOpen, onNew, onImport, onExportJson }: Props) {
  const [open, setOpen] = useState(false)
  const [projects, setProjects] = useState<Project[]>([])
  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (open) listProjects().then(setProjects)
  }, [open, currentId])

  return (
    <div className="dm-projects">
      <button onClick={() => setOpen(!open)}>☰</button>
      <input value={name} onChange={(e) => onName(e.target.value)} aria-label="Project name" />
      {open && (
        <div className="dm-projects-list">
          <button onClick={onNew}>+ New project</button>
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
          {projects.map((p) => (
            <div key={p.id} className="dm-project-row">
              <button onClick={() => { onOpen(p); setOpen(false) }} className={p.id === currentId ? 'dm-active' : ''}>
                {p.name || 'Untitled'}
              </button>
              <button
                title="Delete"
                onClick={async () => {
                  if (!confirm(`Delete "${p.name}"? This cannot be undone.`)) return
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
```

Append to `src/ui/panel.css`:

```css
.dm-projects { position: absolute; top: 12px; right: 12px; z-index: 10; display: flex; gap: 6px; align-items: flex-start; font: 13px/1.4 system-ui, sans-serif; }
.dm-projects > input { background: #232329; color: #e3e3e8; border: 1px solid #3a3a44; border-radius: 6px; padding: 5px 8px; }
.dm-projects button { background: #232329; color: #e3e3e8; border: 0; border-radius: 6px; padding: 5px 9px; cursor: pointer; }
.dm-projects-list { position: absolute; top: 36px; right: 0; width: 230px; background: #232329; border-radius: 10px; padding: 8px; display: flex; flex-direction: column; gap: 4px; box-shadow: 0 8px 24px rgba(0,0,0,.5); }
.dm-project-row { display: flex; gap: 4px; }
.dm-project-row > button:first-child { flex: 1; text-align: left; }
.dm-project-row > button.dm-active { background: #5b57d1; }
```

- [ ] **Step 2: Wire handlers in App**

```tsx
const openProject = (p: Project) => {
  setProjectId(p.id)
  setName(p.name)
  setDoc(p.doc)
  api?.updateScene({ elements: p.elements })
  setPreview(false)
}

const newProject = () => {
  const id = newProjectId()
  setProjectId(id)
  setName('Untitled')
  setDoc(emptyAnimDoc())
  api?.updateScene({ elements: [] })
}

const importProject = async (file: File) => {
  try {
    const p = parseProject(await file.text())
    const copy = { ...p, id: newProjectId() }
    await saveProject(copy)
    openProject(copy)
  } catch (err) {
    alert(`Could not import: ${err instanceof Error ? err.message : String(err)}`)
  }
}

const exportJson = () => {
  if (!api) return
  const p: Project = {
    id: projectId,
    name,
    updatedAt: Date.now(),
    elements: api.getSceneElements() as ExcalidrawElement[],
    appState: { viewBackgroundColor: api.getAppState().viewBackgroundColor },
    doc,
  }
  downloadBlob(new Blob([serializeProject(p)], { type: 'application/json' }), safeFilename(name, 'json'))
}
```

Change `projectId` from `useState<string>(...)` (read-only in Task 12) to a
settable state so `openProject`/`newProject` work:
`const [projectId, setProjectId] = useState<string>(() => localStorage.getItem('drawmotion:last') ?? newProjectId())`.

- [ ] **Step 3: Verify in the browser**

Run: `npm run dev`
Steps: name the project, draw something, New project, draw something else, reopen the first from ☰. Export .json, New project, Import that .json.
Expected: both projects persist and switch correctly; the imported file loads as a new project with its animation settings intact.

- [ ] **Step 4: Commit**

```bash
git add src/ui/ProjectMenu.tsx src/ui/panel.css src/App.tsx
git commit -m "feat: project menu with json import/export"
```

---

### Task 17: Static hosting build + README

**Files:**
- Create: `README.md`
- Modify: `vite.config.ts`, `package.json`

**Interfaces:**
- Consumes: everything.
- Produces: a `dist/` folder deployable to any static host.

- [ ] **Step 1: Make the build path-agnostic**

In `vite.config.ts` add `base: './'` so the app works under a sub-path (GitHub Pages) as well as at a domain root.

- [ ] **Step 2: Write the README**

`README.md`:

```markdown
# Drawmotion

Excalidraw-style drawing app for making **animated diagrams**. Runs entirely in the
browser — no backend, no accounts. Projects are saved to IndexedDB.

## Run locally

```bash
npm install
npm run dev
```

## Test

```bash
npm test
```

## Build & host

```bash
npm run build     # outputs dist/
npm run preview   # serve dist/ locally
```

`dist/` is a static bundle — drop it on Vercel, Netlify, GitHub Pages, or any
static host. `base: './'` means sub-path hosting works too.

## Animation modes

- **Draw-in** — every element wipes in, in order. Set speed and stagger; no per-element work.
- **Scenes** — capture snapshots of the canvas; the app tweens between them
  (moves morph, new elements draw in, removed elements fade out).
- **Timeline** — per-element keyframes for x, y, scale, angle, opacity.
  "Import scenes as keyframes" converts scene work into tracks.

## Export

| Format | How |
|---|---|
| PNG / JPG | Excalidraw's still export of the current canvas |
| GIF | Offline frame render → `gifenc` |
| MP4 | Offline frame render → WebCodecs + `mp4-muxer` |
| WebM | Fallback when WebCodecs is unavailable |
| `.json` | Full project (scene + animation) for backup/sharing |

Exports are rendered frame-by-frame offline, so output is identical regardless of
machine speed — they are not screen recordings.
```

- [ ] **Step 3: Verify the production build**

Run: `npm run build && npm run preview`
Expected: build succeeds with no TypeScript errors; the preview URL behaves like dev, including GIF/MP4 export.

- [ ] **Step 4: Commit**

```bash
git add README.md vite.config.ts package.json
git commit -m "docs: readme and static hosting build config"
```

---

## Self-Review

**Spec coverage:**
- Stack (Vite/React/TS, embedded excalidraw, no backend) → Task 1, Task 17.
- Animation data keyed by element id, alongside the scene → Task 1 types, Tasks 3–6.
- Phase 1 draw-in → Tasks 3, 6, 7, 13.
- Phase 2 scenes → Tasks 4, 6, 14.
- Phase 3 timeline (+ scenes compile to keyframes) → Tasks 5, 6, 14, 15.
- Pure `frame(t)` → Task 6 `evaluate()`; consumed only by Task 7 player and Task 9 frames.
- PNG/JPG → Task 8. GIF → Task 10. MP4 + WebM fallback → Task 11. Offline frame render → Task 9.
- IndexedDB autosave + project CRUD + JSON import/export → Tasks 12, 16.
- Unit tests on pure logic only → Tasks 2–6, 8, 9, 12. Browser verification steps in Tasks 7, 10, 11, 13–17.
- Out of scope items (collab, audio, easing editor, SVG) → not present in any task. Correct.

**Placeholder scan:** none. Every code step carries real code; every verify step names a command and an expected result.

**Type consistency:** `SceneElement` is defined once (Task 4) and reused by Tasks 5, 6, 7. `RenderAppState` defined in Task 7, imported by Tasks 8–11. `FrameOpts` defined in Task 9, used by Tasks 10, 11, 13. `AnimDoc`/`Scene`/`ElementTrack`/`Keyframe`/`TrackProp`/`DrawInConfig` all from Task 1. `evaluate`/`totalDuration` names are consistent across Tasks 6, 7, 9, 13. `projectId` is made settable in Task 16 (flagged explicitly there).
