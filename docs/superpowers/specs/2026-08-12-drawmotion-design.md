# Drawmotion — Animated Diagram App (Design Spec)

Date: 2026-08-12
Status: Approved by Smruti

## Goal

An Excalidraw-style drawing app whose main purpose is producing **animated diagrams**.
No backend — all data stays in the browser. Exports: PNG, JPG, animated GIF, MP4.
Hosted later as a pure static site.

## Stack

- Vite + React + TypeScript, single-page app.
- `@excalidraw/excalidraw` (MIT) embedded full-screen as the complete drawing editor
  (infinite canvas, all shape/text/freedraw tools, styling panel, dark mode).
- No server-side code, ever. Deploy target: any static host (Vercel/Netlify/GitHub Pages).

## Architecture

```
App
├── Excalidraw editor (full canvas, edit mode)
├── Animation panel (bottom bar: play/pause, scrubber, mode-specific controls)
├── Player (separate <canvas> overlay; renders animation frames)
├── Exporters (png/jpg static; gif + mp4 from the player's frame stream)
└── Persistence (IndexedDB autosave + named projects)
```

Key principle: **animation data lives alongside the excalidraw scene, keyed by element
`id`**. Excalidraw is never forked or patched; we only consume its scene JSON and
rendering utilities.

## Animation model — three phases

### Phase 1 — Draw-in reveal
- Each element's stroke paths (from its rough.js drawable data) are animated as if
  hand-drawn, element by element.
- Element order is the default reveal order; user can reorder.
- Zero per-element user effort: draw a diagram, press play.

### Phase 2 — Scenes (Magic-Move)
- User snapshots the canvas into an ordered list of scenes.
- The app auto-tweens diffs between consecutive scenes:
  - Same element id in both scenes → morph position/size/angle/opacity.
  - New element → draw-in (Phase 1 animation).
  - Removed element → fade out.
- Workflow: duplicate scene, edit, done.

### Phase 3 — Timeline (keyframes)
- Per-element keyframe tracks (move / scale / rotate / fade) on a scrubbable timeline.
- Scenes from Phase 2 compile down to keyframes, so Phase 2 work is not thrown away.

## Playback

- Player renders to its own `<canvas>` (overlaying/replacing the editor during
  playback), using excalidraw's export/rendering paths so the sketchy look matches
  exactly.
- Deterministic evaluation: `frame(t)` is a pure function of (scene, animation data, t).
  This is what makes offline export possible and testable.

## Export

- **PNG / JPG**: excalidraw's `exportToBlob` (built-in).
- **Animated GIF**: offline render frames at fixed fps → encode with `gifenc`.
- **MP4**: offline render frames → encode with WebCodecs + `mp4-muxer` (real .mp4,
  in-browser, no ffmpeg.wasm). Fallback: WebM via MediaRecorder when WebCodecs is
  unavailable.
- Exports are frame-by-frame offline renders, never screen recordings — deterministic
  output regardless of machine speed.

## Persistence (browser-only)

- Debounced autosave of the current project to IndexedDB (survives refresh).
- Project list: new / open / rename / delete / duplicate — all IndexedDB.
- `.json` file export/import (excalidraw scene + animation data in one file) as the
  backup/share mechanism.

## Testing

- Unit tests for pure logic: tween math, scene diffing, timeline evaluation, draw-in
  path sequencing.
- Editor, player visuals, and codecs verified manually in the browser.

## Out of scope (deliberate)

- Collaboration, cloud sync, accounts (no backend by design).
- Audio tracks, easing-curve editor, SVG export — future ideas only.
