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
it.each([0.55, 1])('credits all correct pitches %s beat late without timing credit', (delay) => {
  for (const study of pieces) {
    const notes = phrase(study, 0)
    const t = attempt(notes, 4, 112)
    notes.forEach((note, i) => expect(t.press(note, 4 + (i + delay) * t.beat)).toBe('Late'))
    expect(t.result()).toEqual({ pitch: 16, timing: 0, total: 16, extras: 0 })
  }
})
it('keeps the next slot free after a late pitch', () => {
  const t = attempt([60, 62, 64], 2, 60)
  expect(t.press(60, 2.6)).toBe('Late')
  expect(t.press(62, 3)).toBe('On beat')
  expect(t.press(64, 4)).toBe('On beat')
  expect(t.result()).toEqual({ pitch: 3, timing: 2, total: 3, extras: 0 })
})

it.each([0.02, 0.2, 0.45])('grades the next note pressed %s beat late as a wrong key', (lag) => {
  const t = attempt([60, 64, 62], 10, 60)
  expect(t.press(64, 10 + lag)).toBe('Wrong key')
  expect(t.press(64, 11)).toBe('On beat')
  expect(t.result()).toMatchObject({ pitch: 1, extras: 0 })
})

it('does not spend a repeated target on a rapid duplicate', () => {
  const run = attempt([60, 60], 1, 60)
  expect(run.press(60, 1)).toBe('On beat')
  expect(run.press(60, 1.03)).toBe('Extra tap')
  expect(run.press(60, 2)).toBe('On beat')
})
