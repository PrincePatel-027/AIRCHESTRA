import { expect, it } from 'vitest'
import { measureRest } from './calibration'
import { TIPS } from '../gestures/keys'

function pose(id: number, y = 0.6) {
  const landmarks = Array.from({ length: 21 }, () => ({ x: 0.4, y: 0.75, z: 0 }))
  for (const tip of TIPS) landmarks[tip].y = y
  return { id, hand: { landmarks, score: 0.9, handedness: 'Right' as const } }
}
it('fits a pair despite reordering and preserves the original threshold at low noise', () => {
  const read = measureRest()
  for (let i = 0; i < 40; i++)
    expect(read(i / 20, i % 2 ? [pose(1), pose(2)] : [pose(2), pose(1)]).done).toBe(false)
  expect(read(2, [pose(2), pose(1)])).toMatchObject({ center: 64, travel: 25, done: true })
})
it('raises the threshold on measured jitter and ignores a single outlier', () => {
  const read = measureRest()
  for (let i = 0; i < 40; i++) read(i / 20, [pose(1, i === 10 ? 0.93 : 0.6 + (i % 2) * 0.021)])
  expect(read(2, [pose(1)]).travel).toBeGreaterThan(25)
})
it('restarts after loss or ID change and times out without applying a partial fit', () => {
  const read = measureRest()
  for (let i = 0; i < 39; i++) read(i / 20, [pose(1)])
  read(1.96, [])
  expect(read(2, [pose(1)]).done).toBe(false)
  expect(read(4, [pose(2)]).done).toBe(false)
  expect(read(9, [])).toMatchObject({ done: true })
  expect(read(10, []).center).toBeUndefined()
})
it.each([0.1, 0.8])('rejects unreachable fingertip height %s', (y) => {
  const read = measureRest()
  for (let i = 0; i < 40; i++) read(i / 20, [pose(1, y)])
  expect(read(2, [pose(1, y)]).center).toBeUndefined()
})
it('rejects actual tapping during calibration', () => {
  const read = measureRest()
  for (let i = 0; i < 40; i++) read(i / 20, [pose(1, 0.6 + (i % 2) * 0.1)])
  expect(read(2, [pose(1)]).travel).toBeUndefined()
})

it('rejects a rigid hand moving down during fitting', () => {
  const read = measureRest()
  for (let i = 0; i <= 40; i++) {
    const hand = pose(1)
    for (const point of hand.hand.landmarks) point.y += i * 0.004
    const result = read(i / 20, [hand])
    if (i === 40) expect(result.center).toBeUndefined()
  }
})
it('rejects two still hands that cannot share one playable keyboard band', () => {
  const read = measureRest()
  for (let i = 0; i < 40; i++) read(i / 20, [pose(1, 0.42), pose(2, 0.72)])
  const result = read(2, [pose(1, 0.42), pose(2, 0.72)])
  expect(result.done).toBe(true)
  expect(result.center).toBeUndefined()
  expect(result.message).toContain('same height')
})
