import { expect, it } from 'vitest'
import { lessons, practice, noteName } from './practice'

it('explains middle C with position and gives directional feedback without skipping', () => {
  const lesson = practice(lessons[0])
  expect(lesson.state().target).toBe(60)
  expect(lesson.press(61).hint).toContain('left')
  expect(lesson.state().step).toBe(0)
  expect(lesson.press(60).completed).toBe(true)
  expect(lesson.state().retries).toBe(1)
  const done = lesson.state()
  expect(lesson.press(60)).toEqual(done)
  expect(noteName(61)).toBe('C♯4')
})

it('a repeated target requires two different inputs and a retry resets the counters', () => {
  const lesson = practice(lessons[1])
  lesson.press(60)
  expect(lesson.state().completed).toBe(false)
  expect(lesson.press(60).completed).toBe(true)
  expect(lesson.reset()).toMatchObject({ step: 0, retries: 0, completed: false })
})

it('accepts only confirmed, distinct piano inputs and pauses when a hand disappears', () => {
  const l = practice(lessons[1])
  const hit = {
    instrument: 'keys',
    source: 'gesture',
    id: 'g1',
    velocity: 0.8,
    note: 60,
    time: 1,
  } as const
  l.tracking(false)
  l.input(hit)
  expect(l.state().paused).toBe(true)
  l.tracking(true)
  for (const source of ['loop', 'hum', 'beatbox'] as const) l.input({ ...hit, source })
  l.input({ ...hit, instrument: 'tabla' })
  l.input({ ...hit, predicted: true })
  expect(l.state()).toMatchObject({ step: 0, retries: 0 })
  l.input({ ...hit, id: 'g2' })
  l.input({ ...hit, id: 'g2' })
  expect(l.state().step).toBe(1)
  expect(l.input({ ...hit, id: 'k', source: 'keyboard' }).completed).toBe(true)
})

it('keeps the hint and target aligned through all five exercises', () => {
  expect(lessons).toHaveLength(5)
  for (const exercise of lessons) {
    const l = practice(exercise)
    for (const midi of exercise.notes) {
      expect(midi).toBeGreaterThanOrEqual(60)
      expect(midi).toBeLessThanOrEqual(72)
      expect(l.state().target).toBe(midi)
      expect(l.press(midi - 1).hint).toContain('right')
      l.press(midi)
    }
    expect(l.state()).toMatchObject({
      completed: true,
      target: undefined,
      retries: exercise.notes.length,
    })
  }
})
