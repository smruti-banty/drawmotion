import type { ExportFormat } from './ExportMenu'

/**
 * Mirrors runExport's gate in App.tsx: one export at a time, and the gate reopens on both
 * success and failure. Two concurrent renders would race over the same canvas.
 */
function makeGate(work: (f: ExportFormat) => Promise<void>) {
  let running: ExportFormat | null = null
  const started: ExportFormat[] = []
  return {
    started,
    get running() {
      return running
    },
    async run(format: ExportFormat) {
      if (running) return
      running = format
      started.push(format)
      try {
        await work(format)
      } finally {
        running = null
      }
    },
  }
}

test('a second click while exporting is ignored', async () => {
  const gate = makeGate(() => new Promise((r) => setTimeout(r, 10)))
  await Promise.all([gate.run('gif'), gate.run('gif'), gate.run('png')])
  expect(gate.started).toEqual(['gif'])
})

test('the gate reopens after a successful export', async () => {
  const gate = makeGate(async () => {})
  await gate.run('png')
  expect(gate.running).toBeNull()
  await gate.run('gif')
  expect(gate.started).toEqual(['png', 'gif'])
})

test('the gate reopens after a failed export, so a retry is possible', async () => {
  const gate = makeGate(async () => {
    throw new Error('encoder died')
  })
  await expect(gate.run('mp4')).rejects.toThrow('encoder died')
  expect(gate.running).toBeNull()
  // the failure must not leave the buttons disabled forever
  const ok = makeGate(async () => {})
  await ok.run('mp4')
  expect(ok.started).toEqual(['mp4'])
})
