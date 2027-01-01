import { it, expect } from 'vitest'
import { pieces, phrase, attempt } from './score'

it('splits each original study into two playable phrases', () => {
  expect(pieces).toHaveLength(3)
  for (const piece of pieces) {
    const notes = phrase(piece, 0)
    expect([...phrase(piece, 1), ...phrase(piece, 2)]).toEqual(notes)
    expect(notes.every((n) => n >= 60 && n <= 72)).toBe(true)
  }
})
it('separates wrong pitch on time from right pitch played late', () => {
  const take = attempt([60, 64, 62], 10, 60)
  expect(take.press(62, 10)).toBe('Wrong key')
  expect(take.press(64, 11.28)).toBe('Late')
  expect(take.press(62, 11.8)).toBe('Early')
  expect(take.result()).toEqual({ pitch: 2, timing: 1, total: 3, extras: 0 })
})
it('ignores count-in, counts extras without double credit and leaves misses empty', () => {
  const take = attempt([60, 62, 64], 2, 120)
  expect(take.press(60, 1)).toBeUndefined()
  take.press(60, 2)
  take.press(60, 2.03)
  take.press(64, 3)
  expect(take.press(64, 4)).toBeUndefined()
  expect(take.result()).toEqual({ pitch: 2, timing: 2, total: 3, extras: 1 })
  expect(attempt([60], 0, 60).result().pitch).toBe(0)
})
