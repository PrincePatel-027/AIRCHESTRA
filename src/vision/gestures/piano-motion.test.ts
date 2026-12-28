import { expect, it } from 'vitest'
import { createKeysGesture, TIPS } from './keys'
import { resolveInstrumentLayout } from '../layouts'
import type { TrackedHand } from '../hands'

const layout = resolveInstrumentLayout('keys', 'C', 'major', false)
const { lines } = layout
const center = (i: number) => (lines[i].x0 + lines[i].x1) / 2
const note = (i: number) => lines[i].resolvedNote!
function hand(id: number, x: number, y: number, point = 8, palm = 0.75): TrackedHand {
  const landmarks = Array.from({ length: 21 }, () => ({ x: 0.5, y: palm, z: 0 }))
  landmarks[point] = { x, y, z: 0 }
  return { id, hand: { landmarks, handedness: id === 1 ? 'Left' : 'Right', score: 0.95 } }
}
function setup() {
  let time = 0
  const events: string[] = []
  const voices = new Map<string, number>()
  const keys = createKeysGesture(
    {
      id: () => String(events.length),
      emitNote: (e) => {
        voices.set(e.id, e.note)
        events.push('on ' + e.note)
      },
      emitOff: (e) => {
        events.push('off ' + voices.get(e.id))
        voices.delete(e.id)
      },
    },
    { pianoMotion: true },
  )
  return {
    events,
    voices,
    push(...tracks: TrackedHand[]) {
      time += 0.04
      return keys.push(time, tracks, layout)
    },
  }
}
it.each([0, 14])('accepts a short pinky bend at the outer edge of key %i', (i) => {
  const s = setup()
  const x = i === 0 ? lines[i].x0 - 0.012 : lines[i].x1 + 0.012
  s.push(hand(1, x, 0.61, 20))
  s.push(hand(1, x, 0.63, 20))
  s.push(hand(1, x, 0.61, 20))
  expect(s.events).toEqual(['on ' + note(i), 'off ' + note(i)])
})
it('keeps the normal threshold on inner keys and the normal reach for other fingers', () => {
  const s = setup()
  s.push(hand(1, center(1), 0.61, 20), hand(2, 0.97, 0.61))
  s.push(hand(1, center(1), 0.63, 20), hand(2, 0.97, 0.72))
  expect(s.events).toEqual([])
})
it('does not sound a resting hand entering the band or a sudden whole-palm drop', () => {
  const s = setup()
  for (const [palm, tip] of [
    [0.65, 0.46],
    [0.75, 0.61],
    [0.8, 0.67],
    [0.8, 0.71],
    [0.8, 0.71],
  ]) {
    const current = hand(1, center(3), tip, 8, palm)
    for (const i of TIPS) current.hand.landmarks[i] = { x: center(i / 4), y: tip, z: 0 }
    s.push(current)
  }
  expect(s.events).toEqual([])
  const pressed = hand(1, center(2), 0.77, 8, 0.8)
  for (const i of TIPS) if (i !== 8) pressed.hand.landmarks[i] = { x: center(i / 4), y: 0.71, z: 0 }
  s.push(pressed)
  expect(s.events).toEqual(['on ' + note(2)])
})
it('switches a bent finger both ways without retriggering on jitter or a one-frame jump', () => {
  const s = setup()
  const move = (x: number, y = 0.7) => s.push(hand(1, x, y))
  move(center(5), 0.61)
  move(center(5))
  for (const x of [lines[5].x1 + 0.003, lines[5].x1 + 0.004, center(6), center(5)]) move(x)
  expect(s.events).toEqual(['on ' + note(5)])
  move(center(6))
  move(center(6))
  expect(s.events).toEqual(['on ' + note(5), 'off ' + note(5), 'on ' + note(6)])
  move(center(5))
  move(center(5))
  move(center(5), 0.61)
  expect(s.events.slice(3)).toEqual(['off ' + note(6), 'on ' + note(5), 'off ' + note(5)])
  expect(s.voices.size).toBe(0)
})
it('shares the destination note across hands until its final owner lifts', () => {
  const s = setup()
  for (const y of [0.61, 0.69]) s.push(hand(1, center(5), y), hand(2, center(6), y))
  for (let i = 0; i < 2; i++) s.push(hand(1, center(6), 0.69), hand(2, center(6), 0.69))
  s.push(hand(1, center(6), 0.69), hand(2, center(6), 0.61))
  expect(s.events).toEqual(['on ' + note(5), 'on ' + note(6), 'off ' + note(5)])
  s.push(hand(1, center(6), 0.61), hand(2, center(6), 0.61))
  expect(s.events.at(-1)).toBe('off ' + note(6))
})
it('releases a held note on exit and waits for the finger to settle on return', () => {
  const s = setup()
  const tip = (y: number) => s.push(hand(1, center(3), y)).find((v) => v.point === 8)
  tip(0.61)
  tip(0.71)
  tip(0.5)
  expect(tip(0.59)?.state).toBe('outside')
  tip(0.65)
  expect(tip(0.65)?.state).toBe('ready')
  expect(s.events).toEqual(['on ' + note(3), 'off ' + note(3)])
  tip(0.7)
  expect(s.events.at(-1)).toBe('on ' + note(3))
})
it('keeps two independent hands balanced through repeated slides and releases', () => {
  const s = setup()
  for (let n = 0; n < 250; n++) {
    const pair = (a: number, b: number, y: number) =>
      s.push(hand(1, center(a), y), hand(2, center(b), y))
    pair(3, 11, 0.61)
    pair(3, 11, 0.7)
    pair(4, 10, 0.7)
    pair(4, 10, 0.7)
    pair(4, 10, 0.61)
    expect(s.voices.size).toBe(0)
  }
  expect(s.events).toHaveLength(250 * 8)
})
