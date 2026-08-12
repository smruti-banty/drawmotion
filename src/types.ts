import type { ExcalidrawElement } from '@excalidraw/excalidraw/element/types'

export type AnimMode = 'drawin' | 'scenes' | 'timeline' | 'flow'

export type Theme = 'dark' | 'light'

/** What a flow step does to one element. */
export type FlowKind = 'draw' | 'packet' | 'pulse' | 'pop' | 'trace' | 'focus'

/** One beat of a flow animation: an element plus how it animates. */
export interface FlowStep {
  id: string
  elementId: string
  kind: FlowKind
  startMs: number
  durationMs: number
  /** Label drawn on a travelling packet, e.g. "Request". */
  label?: string
  /** Packet / glow / trace colour. */
  color?: string
  /** packet/trace only: run tail→head (false) or head→tail (true). */
  reverse?: boolean
  /** packet/pulse only: repeat this many times back-to-back within durationMs. */
  repeat?: number
  /** Overrides the default easeInOut ramp for this beat. */
  easing?: Keyframe['easing']
  /** trace/focus only: hold until the animation ends instead of for durationMs. */
  toEnd?: boolean
  /** trace only: dash travel in element units per second. */
  traceSpeed?: number
}

/** A snapshot of the canvas for scenes (magic-move) mode. */
export interface Scene {
  id: string
  name: string
  elements: ExcalidrawElement[]
  /** Time spent tweening INTO this scene from the previous one. */
  transitionMs: number
  /** Time held on this scene before moving on. */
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
  perElementMs: number
  /** Gap between consecutive element starts; negative overlaps them. */
  staggerMs: number
}

export interface AnimDoc {
  mode: AnimMode
  drawin: DrawInConfig
  scenes: Scene[]
  tracks: ElementTrack[]
  /** Ordered beats for flow mode. */
  flow: FlowStep[]
  /** Explicit total duration for timeline mode. */
  timelineDurationMs: number
  fps: number
  theme: Theme
  /**
   * Canvas colour per theme. Excalidraw CSS-inverts the whole canvas in dark mode, so one
   * stored colour would render as its own opposite between themes — each theme keeps its
   * own. Survives a reload.
   */
  background: Record<Theme, string>
  /** Loop the whole animation on playback and in GIF/MP4 export. */
  loop: boolean
  /**
   * Extra time held on the finished frame before the animation ends (or loops). Without it
   * a loop snaps back the instant the last beat lands, so the ending never reads.
   */
  endHoldMs: number
  /**
   * Playback rate for the whole animation: 0.5 = half speed, 2 = double. Scales every
   * beat together, so slowing a too-fast ending doesn't require re-timing each beat.
   */
  speed: number
}

export const THEME_BG: Record<Theme, string> = { dark: '#121212', light: '#ffffff' }

export function emptyAnimDoc(): AnimDoc {
  return {
    mode: 'drawin',
    drawin: { order: [], perElementMs: 600, staggerMs: 120 },
    scenes: [],
    tracks: [],
    flow: [],
    timelineDurationMs: 5000,
    fps: 30,
    theme: 'dark',
    background: { ...THEME_BG },
    loop: false,
    endHoldMs: 600,
    speed: 1,
  }
}
