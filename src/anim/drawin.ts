import type { DrawInConfig } from '../types'
import { clamp01 } from './tween'

export function revealOrder(elementIds: string[], cfg: DrawInConfig): string[] {
  const present = new Set(elementIds)
  const ordered = cfg.order.filter((id) => present.has(id))
  const seen = new Set(ordered)
  return [...ordered, ...elementIds.filter((id) => !seen.has(id))]
}

/** Start time of the nth element; negative stagger clamps so nothing starts before 0. */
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
