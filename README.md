# Drawmotion

**Live: https://drawmotion-seven.vercel.app**

An Excalidraw-style drawing app built for making **animated diagrams**. Runs entirely
in the browser — no backend, no accounts. Projects are saved to IndexedDB.

## Run locally

```bash
npm install
npm run dev
```

## Contributing / deploying

- [`CLAUDE.md`](CLAUDE.md) — architecture, the single-entry-point rule, Excalidraw gotchas
- [`docs/DEPLOY.md`](docs/DEPLOY.md) — how to push and deploy, and the two settings that must not change
- [`docs/SECURITY.md`](docs/SECURITY.md) — what must never be committed to this public repo

## Test

```bash
npm test
```

## Build & host

```bash
npm run build     # typechecks, then outputs dist/
npm run preview   # serve dist/ locally
```

`dist/` is a static bundle — drop it on Vercel, Netlify, or any static host.

Deployed on Vercel at the link above. `vercel.json` rewrites every path to `index.html`,
which a client-side app needs so refreshing a deep link doesn't 404. Redeploy with:

```bash
npx vercel --prod
```

`base: '/'` in `vite.config.ts` assumes serving from the domain root. Hosting under a
sub-path (e.g. GitHub Pages at `/drawmotion/`) needs that changed to `'./'` — and Pages
has no rewrite rules, so deep links would still 404 there.

## Animation modes

- **Draw-in** — every element wipes in, one after another. Set *Speed* (time per
  element) and *Stagger* (gap between them; negative overlaps). No per-element work.
- **Flow** — the mode for animated architecture diagrams: packets travel along your
  arrows while nodes light up in place. Select an element, park the playhead, then add a
  beat:
  - *Packet* — a labelled pill rides the arrow tail→head with a comet trail. `⇄`
    reverses it, `×N` repeats it, and the swatches set its colour.
  - *Trace* — dashes march along the element itself, like flow through a pipe. Arrows and
    lines flow along their path; boxes and ellipses get a travelling border. `⇄` reverses
    the direction and `→|` holds it until the animation ends.
  - *Draw* — the element stays hidden until its beat, then draws itself in.
  - *Glow* — the element pulses with a coloured halo, then settles.
  - *Pop* — the element swells ~18% and settles.
  - *Focus* — everything else dims, so the named element reads as the subject. `→|` holds
    the spotlight to the end.

  Every beat gets a row with a **span bar** on a shared time rail. Drag the bar to move the
  beat, or drag **either edge** to trim it — the left edge holds the end and moves the
  start, the right edge holds the start and moves the end. All snap to 100 ms and to
  neighbouring beats' edges. The `at`/`for` boxes still take exact numbers. The **ruler**
  above the rows scrubs on click or drag, and `⠿` drags a row to reorder it.

  Trace beats take a `⇢` speed in element units per second (90 by default) — raise it to
  march the dashes faster without changing how long the beat lasts.

  `⇥ Chain` re-times every beat back-to-back, top to bottom — so reorder then Chain
  re-sequences the whole animation. `▸` previews a beat: it moves the playhead to the beat's
  start *and* switches the preview on, since a moved playhead is invisible otherwise. Motion
  beats take an easing (`easeInOut` by default).
- **Scenes** — capture snapshots of the canvas; the app tweens between them. Elements
  present in both scenes glide/resize, new elements draw in, removed elements fade out.
  Per-scene *t* (transition) and *hold* control timing. `⟳` overwrites a scene with the
  current canvas; the number button loads a scene back into the editor.
- **Timeline** — per-element keyframes for `x`, `y`, `scale`, `angle`, `opacity`. Select
  an element, scrub to a time, click a property to key its current value. *Import scenes*
  converts scene work into keyframe tracks.

The camera is fixed for the whole animation (it covers every scene and every keyframed
position), so playback never zooms or jumps between frames.

**Theme** — the ☀/☾ button switches light/dark for the editor, the preview and every
export together. Each theme keeps its own canvas colour, so picking from excalidraw's
*Canvas background* swatches in dark mode does not knock you into light mode, and
switching back and forth restores the colour you chose in each. Both are saved with the
project.
**Loop** — loops playback and writes a looping GIF.

The scrubber's track always ends where the animation ends, so the thumb's position is real
progress. To place a beat *past* the last one, `+1s ⇥` parks the playhead a second beyond
the end (Flow mode, while paused) — the readout then shows a time larger than the duration.

**Hold** — extra time held on the finished frame before the animation ends or loops.
Without it a loop snaps back the instant the last beat lands, so the ending never reads.
Defaults to 600 ms; set it to 0 for the old behaviour.

**Rate** — playback speed for the whole animation (0.25×–2×). Scales every beat together,
so a too-fast ending can be slowed without re-timing each beat by hand. Both apply to
preview *and* to GIF/MP4 export, since they run through the same duration.

## Export

| Format | How |
|---|---|
| PNG / JPG | The frame at the current scrubber position |
| GIF | Offline frame render → `gifenc` |
| MP4 | Offline frame render → WebCodecs + `mp4-muxer` |
| WebM | Automatic fallback where WebCodecs is unavailable |
| `.json` | Full project (drawing + animation) for backup or sharing |

GIF/MP4 are rendered frame-by-frame offline, so output is identical regardless of
machine speed — they are not screen recordings.

## Layout

```
src/
  anim/       pure animation logic — evaluate(elements, doc, t) is the only entry point
  player/     camera math + canvas frame renderer + playback component
  export/     still, gif, video exporters over a shared offline frame stream
  store/      IndexedDB persistence and project (de)serialization
  ui/         animation panel, scene strip, timeline, project menu, export dialog
```

`anim/` and the camera math are pure and unit-tested; canvas and codec paths are
verified in a real browser.
