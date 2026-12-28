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

it.each([
  [4, 6, 10],
  [10, 7, 4],
  [4, 10, 10],
])('fills skipped keys from %i via %i to %i in pitch order', (from, via, to) => {
  const path: number[] = []
  const keys = createKeysGesture(
    {
      id: () => String(path.length),
      emitNote: (e, passed) => path.push(...(passed ?? []), e.note),
      emitOff: () => {},
    },
    { pianoMotion: true },
  )
  const push = (t: number, i: number, y = 0.71) => keys.push(t, [hand(1, center(i), y)], layout)
  push(0, from, 0.61)
  push(0.07, from)
  push(0.16, via)
  push(0.26, to)
  const dir = Math.sign(to - from)
  expect(path).toEqual(
    Array.from({ length: 1 + Math.abs(to - from) }, (_, i) => note(from + dir * i)),
  )
})
it('does not invent a sweep after hand loss or on a single noisy jump', () => {
  const s = setup()
  s.push(hand(1, center(2), 0.61))
  s.push(hand(1, center(2), 0.71))
  s.push(hand(1, center(10), 0.71))
  s.push(hand(1, center(2), 0.71))
  for (let i = 0; i < 4; i++) s.push()
  for (let i = 0; i < 3; i++) s.push(hand(1, center(12), 0.71))
  expect(s.events).toEqual(['on ' + note(2), 'off ' + note(2)])
})
it('ignores a straight finger moving with its knuckle and then accepts a real bend', () => {
  const s = setup()
  const push = (tip: number, base: number) => {
    const h = hand(1, center(6), tip)
    h.hand.landmarks[5] = { x: center(6), y: base, z: 0 }
    h.hand.landmarks[6] = { x: center(6), y: base - 0.05, z: 0 }
    s.push(h)
  }
  push(0.61, 0.75)
  push(0.65, 0.79)
  expect(s.events).toEqual([])
  push(0.72, 0.79)
  expect(s.events).toEqual(['on ' + note(6)])
})
it.each([0, 1])(
  'suppresses a small neighbouring reflex delayed by %i frames but allows a chord',
  (delay) => {
    const s = setup()
    const push = (index: number, middle: number) => {
      const h = hand(1, center(5), index)
      h.hand.landmarks[12] = { x: center(6), y: middle, z: 0 }
      s.push(h)
    }
    push(0.61, 0.61)
    if (delay) push(0.7, 0.61)
    push(0.7, 0.64)
    expect(s.events).toEqual(['on ' + note(5)])
    push(0.61, 0.61)
    push(0.7, 0.68)
    expect(s.voices.size).toBe(2)
  },
)

it('accepts a fast sweep in one frame when the palm moves with it', () => {
  const path: number[] = []
  const keys = createKeysGesture(
    {
      id: () => String(path.length),
      emitNote: (e, passed) => path.push(...(passed ?? []), e.note),
      emitOff: () => {},
    },
    { pianoMotion: true },
  )
  keys.push(0, [hand(1, center(4), 0.61)], layout)
  keys.push(0.06, [hand(1, center(4), 0.71)], layout)
  const moved = hand(1, center(9), 0.71)
  for (const i of [0, 5, 9, 13, 17]) moved.hand.landmarks[i].x += 0.18
  keys.push(0.17, [moved], layout)
  expect(path).toEqual([4, 5, 6, 7, 8, 9].map(note))
})

function deskLab(tabletop = true) {
  const path: number[] = [],
    offs: string[] = []
  const keys = createKeysGesture(
    {
      id: () => String(path.length),
      emitNote: (e, via) => path.push(...(via ?? []), e.note),
      emitOff: (e) => offs.push(e.id),
    },
    { pianoMotion: true, tabletop, halfHeight: 0.24, center: 0.6, travel: 0.018 },
  )
  const push = (
    t: number,
    i: number,
    y: number,
    id = 1,
    base = 0.42,
    side: 'Left' | 'Right' = 'Left',
  ) => {
    const h = hand(id, center(i), y, 8, base)
    h.hand.handedness = side
    for (const j of [0, 5, 9, 13, 17]) h.hand.landmarks[j].x = center(i)
    h.hand.landmarks[6] = { x: center(i), y: base + 0.02, z: 0 }
    keys.push(t, [h], layout)
  }
  const gap = (t: number) => keys.push(t, [], layout)
  return { push, gap, path, offs }
}
it('accepts a tabletop tap moving away from the knuckle outside the old fixed band, but ignores whole hand movement', () => {
  const s = deskLab()
  s.push(0, 4, 0.75)
  s.push(0.05, 4, 0.78, 1, 0.45)
  expect(s.path).toEqual([])
  s.push(0.1, 4, 0.805, 1, 0.45)
  expect(s.path).toEqual([note(4)])
  s.push(0.15, 4, 0.78, 1, 0.45)
  expect(s.offs).toHaveLength(1)
})
it('reconnects a bent finger during a short sweep dropout with a changed tracker ID', () => {
  const s = deskLab()
  s.push(0, 4, 0.61)
  s.push(0.06, 4, 0.67)
  s.push(0.12, 6, 0.67)
  s.gap(0.23)
  s.push(0.3, 9, 0.67, 3)
  expect(s.path).toEqual([4, 5, 6, 7, 8, 9].map(note))
  s.push(0.36, 9, 0.61, 3)
  expect(s.offs).toHaveLength(3)
})
it('waits out a single blurred lift during a moving sweep, without playing that sample', () => {
  const s = deskLab()
  s.push(0, 4, 0.61)
  s.push(0.06, 4, 0.67)
  s.push(0.12, 6, 0.67)
  s.push(0.17, 7, 0.61)
  expect(s.path).toEqual([4, 5, 6].map(note))
  expect(s.offs).toHaveLength(1)
  s.push(0.22, 8, 0.67)
  expect(s.path).toEqual([4, 5, 6, 7, 8].map(note))
  s.push(0.28, 8, 0.61)
  expect(s.offs).toHaveLength(3)
})
it.each(['late', 'opposite', 'open'] as const)(
  'does not continue a sweep on an %s return',
  (reason) => {
    const s = deskLab()
    s.push(0, 4, 0.61)
    s.push(0.06, 4, 0.67)
    s.push(0.12, 6, 0.67)
    s.gap(0.23)
    s.push(
      reason === 'late' ? 0.4 : 0.3,
      9,
      reason === 'open' ? 0.61 : 0.67,
      3,
      0.42,
      reason === 'opposite' ? 'Right' : 'Left',
    )
    s.gap(0.57)
    expect(s.path).toEqual([4, 5, 6].map(note))
    expect(s.offs).toHaveLength(2)
  },
)

it('reconnects a reversed sweep using the last observed key, even before it crosses the original press', () => {
  const s = deskLab()
  s.push(0, 3, 0.61)
  s.push(0.04, 3, 0.67)
  s.push(0.09, 9, 0.67)
  s.push(0.14, 7, 0.67)
  s.gap(0.25)
  s.push(0.31, 5, 0.67, 3)
  expect(s.path).toEqual([3, 4, 5, 6, 7, 8, 9, 8, 7, 6, 5].map(note))
})

it.each([true, false])(
  'tracks a partial hand without knuckle motion or phantom notes (forced %s)',
  (forced) => {
    const notes: number[] = [],
      offs: string[] = []
    const keys = createKeysGesture(
      {
        id: () => String(notes.length),
        emitNote: (e) => notes.push(e.note),
        emitOff: (e) => offs.push(e.id),
      },
      { pianoMotion: true, tabletop: true, tipsOnly: forced, center: 0.7, travel: 0.014 },
    )
    let t = 0
    function push(y: number, press = 0, missing = 0) {
      const h = hand(1, center(4), y, 8, forced ? 0.55 : 1.08)
      TIPS.forEach((tip, i) => {
        h.hand.landmarks[tip] = {
          x: center(i + 3),
          y: i < missing ? 1.2 : y + (tip === 8 ? press : 0),
          z: 0,
        }
      })
      t += 0.05
      keys.push(t, [h], layout)
    }
    push(0.65)
    push(0.65)
    push(0.68)
    push(0.68)
    push(0.68, 0.025)
    push(0.68)
    push(0.68)
    expect(notes).toEqual([])
    push(0.68, -0.026)
    push(0.68)
    push(0.68)
    expect(notes).toEqual([])
    push(0.68, 0.023)
    push(0.68, 0.024)
    expect(notes).toEqual([note(4)])
    push(0.68)
    expect(offs).toHaveLength(1)
    push(0.7, 0.035, 1)
    push(0.7, 0.035, 1)
    push(0.7, 0, 3)
    push(0.7, 0.04, 3)
    expect(notes).toHaveLength(1)
  },
)
