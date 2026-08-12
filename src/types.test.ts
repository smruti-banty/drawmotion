import { emptyAnimDoc, THEME_BG } from './types'

test('a new doc starts dark with both theme colours ready', () => {
  const doc = emptyAnimDoc()
  expect(doc.theme).toBe('dark')
  expect(doc.background).toEqual({ dark: '#121212', light: '#ffffff' })
})

test('the two themes keep independent colours', () => {
  // Excalidraw inverts the canvas in dark mode, so one shared colour would render as its
  // own opposite when the theme flips.
  const doc = emptyAnimDoc()
  const edited = { ...doc, background: { ...doc.background, dark: '#2e2e2e' } }
  expect(edited.background.light).toBe(THEME_BG.light)
  expect(edited.background.dark).toBe('#2e2e2e')
})
