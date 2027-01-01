import { expect, it } from 'vitest'
import { cameraOctave, octave, letters, letter } from './keys'
import { guided, pieces, phrase } from './score'

it('uses eight continuous targets aligned with the laptop octave', () => {
  expect(octave.map((l) => l.note)).toEqual([60, 62, 64, 65, 67, 69, 71, 72])
  expect(octave.map((l) => letter(l.note)).join('')).toBe('ASDFGHJK')
  for (let i = 1; i < letters.length; i++) expect(octave[i - 1].x1).toBe(octave[i].x0)
  for (const piece of pieces) for (const note of phrase(piece, 0)) expect(letter(note)).toBeTruthy()
})
it('waits on the same target after mistakes and requires fresh strikes for repeats', () => {
  const run = guided([60, 60, 67])
  expect(run.press(64)).toEqual({ step: 0, correct: false })
  expect(run.press(60).step).toBe(1)
  expect(run.press(60).step).toBe(2)
  expect(run.press(60).step).toBe(2)
  expect(run.press(67).step).toBe(3)
  expect(run.press(67).step).toBe(3)
  expect(run.mistakes()).toBe(2)
})
it('reduces travel while preserving note order and centering the camera octave', () => {
  const short = cameraOctave(true)
  expect(short.map((l) => l.note)).toEqual(octave.map((l) => l.note))
  expect(short[0].x0).toBeCloseTo(0.24)
  expect(short[7].x1).toBeCloseTo(0.76)
})
