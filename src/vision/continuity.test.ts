import { poseAt, withDuplicate } from './handPose.fixture'
import { expect, it } from 'vitest'
import { bus } from '../contracts/bus'
import type { HandFrame, NoteCancel, NoteEvent } from '../contracts/types'
import { createVisionEngine } from './engine'
import { createHandIdentityTracker, type VisionFrame } from './hands'

function hand(x: number, y: number, handedness: 'Left' | 'Right' = 'Right') {
  return { handedness, score: 0.95, landmarks: Array.from({ length: 21 }, () => ({ x, y, z: 0 })) }
}
function frame(time: number, ...hands: HandFrame['hands']): HandFrame {
  return { time, timeSource: 'captureTime', hands }
}
function trackedFrame(time: number, ...hands: HandFrame['hands']): VisionFrame {
  return {
    ...frame(time, ...hands),
    tracks: hands.map((tracked, index) => ({ id: index + 1, hand: tracked })),
  }
}
function closeTablaHands(leftY: number, rightY: number): HandFrame['hands'] {
  return [poseAt(0.647, leftY, 'Left'), poseAt(0.653, rightY)]
}
function setup(predict = false) {
  const notes: NoteEvent[] = [],
    cancels: NoteCancel[] = []
  const engine = createVisionEngine({
    predict,
    id: () => String(notes.length + 1),
    now: () => 0.06,
    emitNote: (n) => notes.push(n),
    emitCancel: (c) => cancels.push(c),
    emitLog: () => {},
    emitOff: () => {},
    emitControl: () => {},
    emitBend: () => {},
  })
  return { engine, notes, cancels }
}
for (const predict of [false, true]) {
  it('preserves two close simultaneous tabla hits with prediction ' + predict, () => {
    const { engine, notes } = setup(predict)
    try {
      engine.push(frame(0, hand(0.641, 0.65, 'Left'), hand(0.671, 0.65)))
      engine.push(frame(0.05, hand(0.671, 0.77), hand(0.641, 0.77, 'Left')))
      expect(notes.map((n) => n.note).sort()).toEqual([61, 62])
      expect(notes[0].time).toBeCloseTo(notes[1].time)
      expect(new Set(notes.map((n) => n.id)).size).toBe(2)
    } finally {
      engine.stop()
    }
  })
}
it('preserves two close tabla crossings after identities reach the engine', () => {
  const { engine, notes } = setup()
  try {
    engine.push(trackedFrame(0, ...closeTablaHands(0.66, 0.66)))
    engine.push(trackedFrame(0.05, ...closeTablaHands(0.74, 0.74)))
    expect(notes.map((note) => note.note).sort()).toEqual([61, 62])
  } finally {
    engine.stop()
  }
})
it.each([
  [
    'in the same frame',
    [
      [0, 0.66, 0.66],
      [0.05, 0.74, 0.74],
    ],
  ],
  [
    'in adjacent frames',
    [
      [0, 0.66, 0.66],
      [0.05, 0.74, 0.68],
      [0.1, 0.74, 0.74],
    ],
  ],
] as const)('preserves close tabla strikes %s', (_name, samples) => {
  const { engine, notes } = setup()
  try {
    for (const [time, leftY, rightY] of samples)
      engine.push(frame(time, ...closeTablaHands(leftY, rightY)))
    expect(notes.map((note) => note.note).sort()).toEqual([61, 62])
    expect(new Set(notes.map((note) => note.id)).size).toBe(2)
  } finally {
    engine.stop()
  }
})
it('emits both tabla strokes that form dha', () => {
  const { engine, notes } = setup()
  try {
    engine.push(frame(0, hand(0.1, 0.66, 'Left'), hand(0.85, 0.62)))
    engine.push(frame(0.05, hand(0.1, 0.8, 'Left'), hand(0.85, 0.76)))
    expect(notes.map((note) => note.note).sort()).toEqual([60, 63])
    expect(new Set(notes.map((note) => note.id)).size).toBe(2)
  } finally {
    engine.stop()
  }
})
it('preserves identities through rapid movement and a short dropout, then expires', () => {
  const t = createHandIdentityTracker()
  const id = t.update([hand(0.4, 0.3)], 0)[0].id
  expect(t.update([hand(0.4, 0.56)], 0.035)[0].id).toBe(id)
  expect(t.update([], 0.06)).toEqual([])
  expect(t.update([hand(0.4, 0.58, 'Left')], 0.09)[0].id).toBe(id)
  expect(t.update([hand(0.4, 0.58)], 0.21)[0].id).not.toBe(id)
})
it('associates crossing hands by motion even when input order changes', () => {
  const t = createHandIdentityTracker()
  const pair = (a: number, b: number) => [hand(a, 0.5, 'Left'), hand(b, 0.5)]
  const initial = t.update(pair(0.32, 0.68), 0)
  t.update(pair(0.45, 0.55), 0.04)
  const crossed = t.update(pair(0.57, 0.43).reverse(), 0.08)
  expect(crossed.map((h) => h.id)).toEqual(initial.map((h) => h.id).reverse())
})
it('does not interpolate a phantom strike across stale frames', () => {
  const { engine, notes } = setup()
  engine.push(frame(0, hand(0.6, 0.56)))
  engine.push(frame(0.15, hand(0.6, 0.8)))
  expect(notes).toHaveLength(0)
  engine.stop()
})
for (const action of ['switch', 'stop', 'reset']) {
  it('cancels a scheduled hit on ' + action + ' before another frame arrives', () => {
    const { engine, notes, cancels } = setup(true)
    for (const [t, y] of [
      [0, 0.4],
      [0.025, 0.45],
      [0.05, 0.5],
    ])
      engine.push(frame(t, hand(0.57, y)))
    expect(notes).toHaveLength(1)
    expect(notes[0].predicted).toBe(true)
    if (action === 'switch') bus.emit('instrument:select', { instrument: 'theremin' })
    else if (action === 'stop') engine.stop()
    else engine.reset()
    expect(cancels).toEqual([{ id: notes[0].id, time: 0.06 }])
    engine.stop()
    expect(cancels).toHaveLength(1)
  })
}
it('plays a displaced duplicate as one strike', () => {
  const { engine, notes } = setup()
  try {
    engine.push(frame(0, ...withDuplicate(0.64)))
    engine.push(frame(0.05, ...withDuplicate(0.78)))
    expect(notes.map((n) => n.note)).toEqual([62])
  } finally {
    engine.stop()
  }
})
it.each([true, false])(
  'keeps both strokes across one missing hand frame with prediction %s',
  (predict) => {
    const { engine, notes } = setup(predict)
    try {
      for (let i = 5; i <= 18; i++) {
        const t = i / 30,
          offset = (i - 15.5) * 0.05
        const a = poseAt(0.38, 0.74 + offset, 'Left'),
          b = poseAt(0.58, 0.7 + offset)
        engine.push(frame(t, ...(i === 15 ? [a] : [b, a])))
      }
      expect(notes.map((n) => n.note).sort()).toEqual([62, 64])
    } finally {
      engine.stop()
    }
  },
)
