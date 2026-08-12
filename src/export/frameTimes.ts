/** Frame timestamps covering [0, duration] inclusive, with no duplicates. */
export function frameTimes(durationMs: number, fps: number): number[] {
  if (fps <= 0 || durationMs <= 0) return [0]
  const step = 1000 / fps
  const times: number[] = []
  for (let t = 0; t < durationMs; t += step) times.push(Math.round(t))
  const end = Math.round(durationMs)
  if (times[times.length - 1] !== end) times.push(end)
  return times
}
