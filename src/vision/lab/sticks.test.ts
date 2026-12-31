import { expect, it } from 'vitest'
import { tipTracker } from './sticks'
import { createPlayable, playableLayout } from './playable'

function pixels(...tips: number[][]) {
  const image = new Uint8ClampedArray(240 * 180 * 4)
  for (const [x, y, size = 6] of tips)
    for (let j = 0; j < size; j++)
      for (let i = 0; i < size; i++) image.set([240, 30, 200, 255], 4 * ((y + j) * 240 + x + i))
  return image
}
it('samples only saturated tips and ignores speckles and large background objects', () => {
  const t = tipTracker()
  const frame = pixels([42, 90], [75, 80, 2], [101, 20, 48])
  expect(t.choose(frame, { x: 0.1, y: 0.1 })).toBe(false)
  expect(t.push(frame)).toEqual([])
  expect(t.choose(frame, { x: 44 / 240, y: 92 / 180 })).toBe(true)
  expect(t.push(frame)).toHaveLength(1)
  t.clear()
  expect(t.ready()).toBe(false)
  expect(t.push(frame)).toEqual([])
})
it('keeps both tips independent through size changes, rebound and loss', () => {
  const t = tipTracker(),
    layout = playableLayout('drumkit')
  const hits: number[] = []
  const p = createPlayable({
    id: () => String(hits.length),
    emitNote: (e) => hits.push(e.note),
    emitOff() {},
    emitBend() {},
    emitControl() {},
  })
  const first = pixels([100, 76], [184, 76, 8])
  t.choose(first, { x: 103 / 240, y: 79 / 180 })
  const stroke = pixels([100, 117, 9], [184, 117])
  ;[
    first,
    stroke,
    stroke,
    pixels([100, 86], [184, 117]),
    stroke,
    pixels(),
    first,
    pixels(),
    stroke,
  ].forEach((frame, i) => p.sticks(i / 12, t.push(frame), layout))
  expect(hits).toEqual([38, 45, 38])
})
