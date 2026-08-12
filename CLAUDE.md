# Drawmotion — working notes for Claude

Browser-only Excalidraw-based editor for **animated diagrams**. No backend, no accounts,
no API keys. Projects live in IndexedDB. Deployed static to Vercel.

Live: https://drawmotion-seven.vercel.app

## Commands

```bash
npm run dev      # vite dev server
npm test         # vitest run — 123 tests, all must pass
npm run build    # tsc --noEmit && vite build → dist/
npx vercel --prod   # deploy (see docs/DEPLOY.md)
```

`npm run build` does **not** run the tests. Run `npm test` yourself before deploying.

## Architecture

```
src/
  anim/     pure animation logic — no DOM, no canvas. Fully unit-tested.
  player/   camera math + canvas frame renderer + playback component
  export/   still / gif / video over a shared offline frame stream
  store/    IndexedDB persistence and project (de)serialization
  ui/       animation panel, flow strip, scene strip, timeline, menus
```

### The one rule that matters

**`anim/evaluate.ts` is the single entry point for "what does the scene look like at time t".**
`evaluate(elements, doc, playbackMs)` returns the scene. The player, the GIF exporter and
the MP4 exporter all go through it, which is why output is identical across them.

Two helpers in that file own *all* time math:

- `totalDuration(elements, doc)` — how long the animation is, including `endHoldMs` and `speed`
- `animTime(elements, doc, timeMs)` — playback time → animation time (applies `speed`, clamps to the hold)

**Never compute duration or scale time anywhere else.** Any overlay painter that needs a
timestamp must call `animTime`, or it drifts out of sync with the elements it draws over.
This is why `player/renderFrame.ts` calls it instead of using `timeMs` directly.

### Four animation modes

`doc.mode` is one of `drawin | flow | scenes | timeline`. They have genuinely different
semantics and this trips people up:

- **Draw-in** at t=0 has drawn **nothing** (every element's progress is 0).
- **Flow** at t=0 shows the **whole diagram** — it only hides elements that have an explicit
  `draw` beat.

`renderFrame` filters on `drawProgress > 0`, so a t=0 Draw-in frame is legitimately blank.
That is correct behaviour, not a bug. It's also why `App.tsx` rewinds the playhead to 0 and
drops the preview when the mode changes — carrying a time across a switch renders a frame
that reads as "the diagram broke".

### Excalidraw gotchas

- Only the **public API** is used: `getSceneElements`, `updateScene`, `getAppState`. Don't
  reach into internals.
- **Points are stored unrotated.** Excalidraw spins an element about its bounding-box centre
  at draw time. Anything tracing `points` must apply the same rotation — see `pathPoints`
  in `anim/flow.ts`. Forgetting this makes overlays drift off rotated shapes.
- `pathPoints` connects points with **straight segments**, but Excalidraw *curves* through
  them. Traces on curved arrows are slightly off. Known, marked `ponytail:` in the source.
- The canvas **ignores synthetic pointer events**, so browser automation can't click-select
  a shape. Drive selection via `api.updateScene({ appState: { selectedElementIds } })`.

### Adding a field to AnimDoc

`backfillDoc` in `store/persist.ts` spreads `emptyAnimDoc()` underneath the stored doc, so
new fields get their default on load. **No migration needed** — just add it to `types.ts`
and `emptyAnimDoc()`.

## Testing

Vitest with `globals: true` (no imports needed for `test`/`expect`). `anim/` and the camera
math are pure and unit-tested; canvas and codec paths are verified in a real browser instead.

Tests that assert a mode's own length must pin `endHoldMs: 0` — the default 600ms hold
otherwise inflates every duration. See the `noHold()` helper in `anim/evaluate.test.ts`.

## Never commit

See `docs/SECURITY.md`. Short version: no tokens, and `.vercel/` stays ignored.
