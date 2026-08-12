import { useCallback, useEffect, useRef, useState } from 'react'
import { Excalidraw } from '@excalidraw/excalidraw'
import '@excalidraw/excalidraw/index.css'
import './ui/panel.css'
import type { ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types'
import type { ExcalidrawElement } from '@excalidraw/excalidraw/element/types'
import { emptyAnimDoc, type AnimDoc, type Scene } from './types'
import { totalDuration } from './anim/evaluate'
import { scenesDuration } from './anim/scenes'
import { scenesToTracks } from './anim/timeline'
import Player from './player/Player'
import AnimationPanel from './ui/AnimationPanel'
import ExportMenu, { type ExportFormat, type ExportSize } from './ui/ExportMenu'
import SceneStrip from './ui/SceneStrip'
import FlowStrip from './ui/FlowStrip'
import Timeline from './ui/Timeline'
import ProjectMenu from './ui/ProjectMenu'
import { exportStill } from './export/still'
import { exportGif } from './export/gif'
import { exportVideo } from './export/video'
import { downloadBlob, safeFilename } from './export/download'
import {
  loadProject,
  newProjectId,
  parseProject,
  saveProject,
  serializeProject,
  type Project,
} from './store/persist'

const LAST_KEY = 'drawmotion:last'
const sceneId = () => `s_${Date.now().toString(36)}_${Math.floor(Math.random() * 1e6).toString(36)}`

export default function App() {
  const [api, setApi] = useState<ExcalidrawImperativeAPI | null>(null)
  const [doc, setDoc] = useState<AnimDoc>(emptyAnimDoc)
  const [projectId, setProjectId] = useState(() => localStorage.getItem(LAST_KEY) ?? newProjectId())
  const [name, setName] = useState('Untitled')
  const [preview, setPreview] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [timeMs, setTimeMs] = useState(0)
  const [exportOpen, setExportOpen] = useState(false)
  /** Which format is exporting, or null when idle. Gates re-entry and drives the spinner. */
  const [running, setRunning] = useState<ExportFormat | null>(null)
  const [progress, setProgress] = useState(0)
  const [activeScene, setActiveScene] = useState<string | null>(null)
  const [revision, setRevision] = useState(0)
  /**
   * Coalesced canvas-change signal. Excalidraw fires onChange on every render, so
   * bumping state directly would loop; this re-renders at most every 400ms.
   */
  const [tick, setTick] = useState(0)
  const tickTimer = useRef<number | null>(null)
  /**
   * Selection is tracked separately and updated immediately — waiting on the 400ms
   * coalescer left "add beat" buttons dead for half a second after clicking an element.
   */
  const [selectedKey, setSelectedKey] = useState('')
  const onCanvasChange = useCallback(
    (
      _els: unknown,
      state: { selectedElementIds: Record<string, boolean>; viewBackgroundColor: string },
    ) => {
      const ids = Object.keys(state.selectedElementIds)
        .filter((id) => state.selectedElementIds[id])
        .sort()
        .join(',')
      setSelectedKey((prev) => (prev === ids ? prev : ids))
      // Excalidraw's own "Canvas background" picker is the source of truth while editing;
      // mirror it onto the doc so it persists.
      // The picked colour belongs to the theme it was picked in — excalidraw inverts the
      // canvas in dark mode, so the same hex means opposite things in the two themes.
      const raw = state.viewBackgroundColor
      setDoc((d) =>
        d.background[d.theme] === raw
          ? d
          : { ...d, background: { ...d.background, [d.theme]: raw } },
      )
      if (tickTimer.current !== null) return
      tickTimer.current = window.setTimeout(() => {
        tickTimer.current = null
        setTick((n) => n + 1)
      }, 400)
    },
    [],
  )
  const started = useRef(false)
  const [loaded, setLoaded] = useState(false)

  const elements: ExcalidrawElement[] = api ? (api.getSceneElements() as ExcalidrawElement[]) : []
  // The doc owns the background, so preview and export match the canvas and the
  // colour survives a reload.
  const theme = doc.theme
  const appState = { viewBackgroundColor: doc.background[theme] }
  const durationMs = totalDuration(elements, doc)
  const selectedIds = selectedKey === '' ? [] : selectedKey.split(',')

  // Load the last project once the editor is ready. Autosave stays disabled until the
  // load resolves, otherwise it would overwrite the saved record with defaults.
  useEffect(() => {
    if (!api || started.current) return
    started.current = true
    localStorage.setItem(LAST_KEY, projectId)
    void loadProject(projectId)
      .then((p) => {
        if (!p) return
        setName(p.name)
        setDoc(p.doc)
        api.updateScene({ elements: p.elements })
      })
      .finally(() => setLoaded(true))
  }, [api, projectId])

  /**
   * Autosave on a fixed interval rather than a debounce: excalidraw's onChange never
   * goes quiet, so a debounce would be cancelled forever and never write.
   */
  const saveState = useRef({ projectId, name, doc })
  saveState.current = { projectId, name, doc }
  useEffect(() => {
    if (!api || !loaded) return
    const write = () => {
      const { projectId: id, name: n, doc: d } = saveState.current
      void saveProject({
        id,
        name: n,
        updatedAt: Date.now(),
        elements: api.getSceneElements() as ExcalidrawElement[],
        appState: { viewBackgroundColor: api.getAppState().viewBackgroundColor },
        doc: d,
      }).then(() => setRevision((r) => r + 1))
    }
    const interval = setInterval(write, 1500)
    return () => {
      clearInterval(interval)
      write() // flush on unmount / project switch
    }
  }, [api, loaded])

  /**
   * Push the doc's background onto the canvas after a load, project switch or theme
   * toggle. onCanvasChange handles the other direction, so this must not run on every
   * doc change or it would fight excalidraw's own picker.
   */
  const want = doc.background[theme]
  useEffect(() => {
    if (!api) return
    if (api.getAppState().viewBackgroundColor !== want) {
      api.updateScene({ appState: { viewBackgroundColor: want } })
    }
  }, [api, want])

  const play = useCallback(() => {
    setPreview(true)
    if (timeMs >= durationMs) setTimeMs(0)
    setPlaying(true)
  }, [timeMs, durationMs])

  /**
   * Scrubbing moves the playhead only. It must not force preview on, or the editor
   * strips and canvas selection vanish exactly when you're placing a beat.
   */
  const scrub = (t: number) => {
    setPlaying(false)
    setTimeMs(t)
  }

  /** Toggle the preview overlay; leaving it drops playback too. */
  const edit = () => {
    setPlaying(false)
    setPreview((p) => !p)
  }

  /**
   * A playhead time means different things per mode — t=0 shows the whole diagram in Flow
   * but nothing at all in Draw-in, so keeping the time across a switch renders a blank
   * frame that reads as "the diagram broke". Rewind, and drop the preview so the editor
   * is what you land on.
   */
  const setMode = (next: AnimDoc) => {
    if (next.mode !== doc.mode) {
      setPlaying(false)
      setPreview(false)
      setTimeMs(0)
    }
    setDoc(next)
  }

  const captureScene = () => {
    if (!api) return
    const scene: Scene = {
      id: sceneId(),
      name: `Scene ${doc.scenes.length + 1}`,
      elements: structuredClone(api.getSceneElements()) as ExcalidrawElement[],
      transitionMs: 800,
      holdMs: 600,
    }
    setDoc({ ...doc, scenes: [...doc.scenes, scene] })
    setActiveScene(scene.id)
  }

  const updateScene = (target: Scene) => {
    if (!api) return
    const elements = structuredClone(api.getSceneElements()) as ExcalidrawElement[]
    setDoc({ ...doc, scenes: doc.scenes.map((s) => (s.id === target.id ? { ...s, elements } : s)) })
    setActiveScene(target.id)
  }

  const applyScene = (scene: Scene) => {
    api?.updateScene({ elements: structuredClone(scene.elements) })
    setActiveScene(scene.id)
    setPreview(false)
  }

  const openProject = (p: Project) => {
    setProjectId(p.id)
    localStorage.setItem(LAST_KEY, p.id)
    setName(p.name)
    setDoc(p.doc)
    setActiveScene(null)
    setTimeMs(0)
    setPreview(false)
    api?.updateScene({ elements: p.elements })
  }

  const newProject = () => {
    const id = newProjectId()
    setProjectId(id)
    localStorage.setItem(LAST_KEY, id)
    setName('Untitled')
    setDoc(emptyAnimDoc())
    setActiveScene(null)
    setTimeMs(0)
    setPreview(false)
    api?.updateScene({ elements: [] })
  }

  const importProject = async (file: File) => {
    try {
      const parsed = parseProject(await file.text())
      const copy = { ...parsed, id: newProjectId() }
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

  const runExport = async (format: ExportFormat, opts: ExportSize) => {
    if (elements.length === 0 && doc.scenes.length === 0) {
      alert('Nothing to export yet — draw something first.')
      return
    }
    // A second click while one export runs would race two renders over the same canvas.
    if (running) return
    setRunning(format)
    setProgress(0)
    setPlaying(false)
    try {
      if (format === 'png' || format === 'jpg') {
        await exportStill(
          elements,
          appState,
          doc,
          timeMs,
          format === 'png' ? 'png' : 'jpeg',
          { width: opts.width, height: opts.height },
          name,
        )
      } else if (format === 'gif') {
        await exportGif(elements, appState, doc, opts, name, setProgress)
      } else {
        await exportVideo(elements, appState, doc, opts, name, setProgress)
      }
    } catch (err) {
      console.error(err)
      // Re-enable before alerting: alert() blocks, so alerting first leaves the UI stuck busy.
      setRunning(null)
      alert(`Export failed: ${err instanceof Error ? err.message : String(err)}`)
      return
    } finally {
      setRunning(null)
    }
  }

  return (
    <div style={{ position: 'fixed', inset: 0 }} className={theme === 'light' ? 'dm-light' : ''}>
      <Excalidraw
        excalidrawAPI={(a) => {
          setApi(a)
          // ponytail: dev-only handle so the browser console can poke the scene
          if (import.meta.env.DEV) (window as unknown as { __dmApi?: unknown }).__dmApi = a
        }}
        theme={theme}
        onChange={onCanvasChange}
      />

      {preview && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            zIndex: 5,
            background: appState.viewBackgroundColor,
            // While only scrubbing, clicks fall through to the editor so elements stay
            // selectable; during playback the overlay owns the surface.
            pointerEvents: playing ? 'auto' : 'none',
          }}
        >
          <Player
            elements={elements}
            appState={appState}
            doc={doc}
            playing={playing}
            timeMs={timeMs}
            onTime={setTimeMs}
            onEnded={() => setPlaying(false)}
          />
          <div className="dm-badge">
            {playing ? 'Playing' : 'Preview — Edit to hide, canvas still clickable'}
          </div>
        </div>
      )}

      <ProjectMenu
        currentId={projectId}
        name={name}
        onName={setName}
        onOpen={openProject}
        onNew={newProject}
        onImport={importProject}
        onExportJson={exportJson}
        revision={revision}
      />

      {/*
        Editor strips stay up while scrubbing — you need to park the playhead at a time
        and add a beat there. They only get out of the way during actual playback.
      */}
      {doc.mode === 'scenes' && !playing && (
        <SceneStrip
          doc={doc}
          onDoc={setDoc}
          onCapture={captureScene}
          onUpdate={updateScene}
          onApply={applyScene}
          activeId={activeScene}
        />
      )}

      {doc.mode === 'flow' && !playing && (
        <FlowStrip
          doc={doc}
          onDoc={setDoc}
          elements={elements}
          selectedIds={selectedIds}
          timeMs={timeMs}
          onTime={setTimeMs}
          onPreviewAt={(t) => {
            setPlaying(false)
            setTimeMs(t)
            setPreview(true)
          }}
        />
      )}

      {doc.mode === 'timeline' && !playing && (
        <Timeline
          doc={doc}
          onDoc={setDoc}
          elements={elements}
          selectedIds={selectedIds}
          timeMs={timeMs}
          onTime={setTimeMs}
        />
      )}

      <AnimationPanel
        doc={doc}
        onDoc={setMode}
        playing={playing}
        onPlay={play}
        onPause={() => setPlaying(false)}
        timeMs={timeMs}
        onTime={scrub}
        durationMs={durationMs}
        onExport={() => setExportOpen(true)}
        onTogglePreview={edit}
        previewing={preview}
        extra={
          doc.mode === 'timeline' && doc.scenes.length > 1 ? (
            <button
              onClick={() =>
                setDoc({
                  ...doc,
                  tracks: scenesToTracks(doc.scenes),
                  timelineDurationMs: scenesDuration(doc.scenes),
                })
              }
            >
              Import scenes
            </button>
          ) : null
        }
      />

      <ExportMenu
        open={exportOpen}
        running={running}
        progress={progress}
        onClose={() => setExportOpen(false)}
        onExport={runExport}
      />
    </div>
  )
}
