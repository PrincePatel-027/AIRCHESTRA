import { expect, it } from 'vitest'
import { contactKeys } from './contact'
import { createKeysGesture, TIPS } from '../gestures/keys'
import { resolveInstrumentLayout } from '../layouts'
import type { TrackedHand } from '../hands'
const layout = resolveInstrumentLayout('keys', 'C', 'major', false)
function hand(id = 1, lift = 0, xShift = 0, shared = 0): TrackedHand {
  const landmarks = Array.from({ length: 21 }, () => ({ x: 0.5, y: 0.5, z: 0 }))
  TIPS.forEach((t, i) => {
    const l = layout.lines[id === 1 ? 5 - i : 9 + i]
    const x = (l.x0 + l.x1) / 2
    landmarks[t] = {
      x: x + (i === 1 ? xShift : 0),
      y: [0.61, 0.76, 0.83, 0.8, 0.71][i] - shared - (i === 1 ? lift : 0),
      z: 0,
    }
    landmarks[t - 3] = { x, y: 0.5 - shared, z: 0 }
  })
  return { id, hand: { landmarks, handedness: id === 1 ? 'Right' : 'Left', score: 0.96 } }
}
function setup() {
  const notes: number[] = [],
    offs: string[] = []
  const callbacks = {
    id: () => String(notes.length + 1),
    emitNote: (e: { note: number }) => notes.push(e.note),
    emitOff: (e: { id: string }) => offs.push(e.id),
  }
  const tracker = contactKeys(callbacks)
  let time = 0
  function push(...hands: TrackedHand[]) {
    time += 1 / 9
    return tracker.push(time, hands, layout, 0.74, 0.2, 0.018)
  }
  return { tracker, notes, offs, push, callbacks }
}
it('reproduces the multiple held notes in hover and stays silent in rest mode', () => {
  const old = setup(),
    rest = setup()
  const hover = createKeysGesture(old.callbacks, {
    tabletop: true,
    pianoMotion: true,
    center: 0.74,
    halfHeight: 0.2,
    travel: 0.018,
  })
  for (let i = 0; i < 90; i++) {
    const pair = [hand(), hand(2)]
    if (i >= 5) for (const h of pair) for (const t of [8, 12, 16]) h.hand.landmarks[t].y += 0.03
    hover.push(i / 9, pair, layout)
    rest.push(...pair)
  }
  expect(old.notes.length).toBeGreaterThanOrEqual(6)
  expect(rest.notes).toEqual([])
})
it('rejects rest jitter, a single bad frame, whole-hand lifts and tracking loss', () => {
  const s = setup()
  for (let i = 0; i < 100; i++) s.push(hand(1, 0.012 * Math.sin(i), 0, 0.007 * Math.cos(i)))
  s.push(hand(1, 0.07))
  s.push(hand())
  for (const h of [0, 0.05, 0.06, 0, 0, 0, 0]) s.push(hand(1, 0, 0, h))
  s.push(hand(1, 0.06))
  s.push(hand(1, 0.06))
  s.push()
  s.push(hand())
  expect(s.notes).toEqual([])
})
it('locks the target before the lift and supports ten repeated taps at 9 fps', () => {
  const s = setup()
  for (let i = 0; i < 10; i++) {
    for (let j = 0; j < 4; j++) s.push(hand())
    s.push(hand(1, 0.05, 0.035))
    expect([...s.push(hand(1, 0.055, 0.035)).raised]).toEqual([67])
    s.push(hand(1, 0, 0.006))
  }
  s.tracker.reset(10)
  expect(s.notes).toEqual(Array(10).fill(67))
  expect(s.offs).toHaveLength(10)
})
it('accepts two independent hands and releases after contact', () => {
  const s = setup()
  for (const h of [0, 0, 0, 0, 0.05, 0.05, 0, 0, 0, 0]) s.push(hand(1, h), hand(2, h))
  expect(s.notes).toEqual([67, layout.lines[10].resolvedNote])
  expect(s.offs).toHaveLength(2)
})
