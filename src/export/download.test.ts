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

test('safeFilename keeps a different extension as part of the name', () => {
  expect(safeFilename('demo.png', 'gif')).toBe('demo.gif')
})
