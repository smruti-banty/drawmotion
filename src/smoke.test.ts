import { emptyAnimDoc } from './types'

test('empty anim doc defaults to draw-in mode at 30fps', () => {
  const doc = emptyAnimDoc()
  expect(doc.mode).toBe('drawin')
  expect(doc.fps).toBe(30)
})
