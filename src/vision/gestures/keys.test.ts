import { expect, it } from 'vitest'
import { bus } from '../../contracts/bus'
import type { HandFrame, NoteEvent, NoteOff } from '../../contracts/types'
import { createVisionEngine } from '../engine'
import { resolveInstrumentLayout } from '../layouts'
import { TIPS, KEY_FRAME_GAP_MS } from './keys'
import { createHandIdentityTracker } from '../hands'

const layout = resolveInstrumentLayout('keys', 'C', 'major', false)
const center = (index: number) => (layout.lines[index].x0 + layout.lines[index].x1) / 2

function pose(side: 'Right' | 'Left', pressed: readonly number[] = [], shift = 0, sameKey = false) {
  const offset = side === 'Right' ? 8 : 1
  const landmarks = Array.from({ length: 21 }, () => ({
    x: center(offset + 2),
    y: 0.75 + shift,
    z: 0,
  }))
  TIPS.forEach((tip, i) => {
    landmarks[tip] = {
      x: center(offset + (sameKey ? 0 : i)),
      y: (pressed.includes(tip) ? 0.71 : 0.61) + shift,
      z: 0,
    }
  })
  return { landmarks, score: 0.92, handedness: side }
}
function lab() {
  const notes: NoteEvent[] = [],
    offs: NoteOff[] = []
  let now = 0
  const engine = createVisionEngine({
    experimentalKeys: {},
    predict: false,
    id: () => String(notes.length + 1),
    now: () => now,
    emitNote: (e) => notes.push(e),
    emitOff: (e) => offs.push(e),
    emitCancel: () => {},
    emitControl: () => {},
    emitLog: () => {},
    emitBend: () => {},
  })
  bus.emit('instrument:select', { instrument: 'keys' })
  return {
    notes,
    offs,
    engine,
    push(time: number, ...hands: HandFrame['hands']) {
      now = time
      engine.push({ time, hands, timeSource: 'captureTime' })
    },
  }
}
for (const tip of TIPS)
  it('presses, holds and releases fingertip ' + tip, () => {
    const s = lab()
    s.push(0, pose('Left'))
    s.push(0.04, pose('Left', [tip]))
    s.push(0.08, pose('Left', [tip]))
    expect(s.notes.map((n) => n.note)).toEqual([layout.lines[TIPS.indexOf(tip) + 1].resolvedNote])
    expect(s.offs).toHaveLength(0)
    s.push(0.12, pose('Left'))
    expect(s.offs).toEqual([{ id: '1', time: 0.12 }])
    s.push(0.16, pose('Left', [tip]))
    expect(s.notes).toHaveLength(2)
    s.engine.stop()
  })
it('supports ten independent presses and partial release despite reordered detections', () => {
  const s = lab()
  s.push(0, pose('Left'), pose('Right'))
  s.push(0.04, pose('Right', TIPS), pose('Left', TIPS))
  expect(new Set(s.notes.map((n) => n.id)).size).toBe(10)
  expect(new Set(s.notes.map((n) => n.note)).size).toBe(10)
  expect(s.notes.every((n) => n.time === 0.04)).toBe(true)
  s.push(0.08, pose('Right', [8, 12]), pose('Left', TIPS))
  expect(s.offs).toHaveLength(3)
  s.engine.stop()
  expect(new Set(s.offs.map((n) => n.id)).size).toBe(10)
})
it('keeps one shared key sounding until the last finger lifts', () => {
  const s = lab()
  s.push(0, pose('Left', [], 0, true))
  s.push(0.04, pose('Left', [8, 12], 0, true))
  s.push(0.08, pose('Left', [12], 0, true))
  expect(s.notes).toHaveLength(1)
  expect(s.offs).toHaveLength(0)
  s.push(0.12, pose('Left', [], 0, true))
  expect(s.offs).toHaveLength(1)
  s.engine.stop()
})
it('does not play when the entire hand travels down or jitters', () => {
  const s = lab()
  for (let i = 0; i < 12; i++) s.push(i * 0.033, pose('Left', [], i * 0.012 + (i % 2) * 0.003))
  expect(s.notes).toEqual([])
  s.engine.stop()
})
it('keeps a brief dropout silent and releases on sustained loss', () => {
  const s = lab()
  s.push(0, pose('Right'))
  s.push(0.03, pose('Right', [8]))
  s.push(0.06)
  s.push(0.09, pose('Right', [8]))
  expect(s.offs).toHaveLength(0)
  expect(s.notes).toHaveLength(1)
  s.push(0.2)
  expect(s.offs).toEqual([{ id: '1', time: 0.2 }])
  s.engine.stop()
})
it('does not slide between keys while held and releases on instrument change', () => {
  const s = lab()
  const moved = pose('Right', [8])
  moved.landmarks[8].x = center(10)
  s.push(0, pose('Right'))
  s.push(0.04, pose('Right', [8]))
  s.push(0.08, moved)
  expect(s.notes).toHaveLength(1)
  bus.emit('instrument:select', { instrument: 'tabla' })
  expect(s.offs).toEqual([{ id: '1', time: 0.08 }])
  s.engine.stop()
})

it('assigns an exact boundary to the key on the right and rejects outside tips', () => {
  const s = lab()
  for (const t of [0, 0.04]) {
    const hand = pose('Left', t ? [8, 12, 16, 20] : [])
    hand.landmarks[8].x = layout.lines[3].x0
    hand.landmarks[12].x = layout.lines[3].x0 - 0.0001
    hand.landmarks[16].x = layout.lines[14].x1
    hand.landmarks[20].y += 0.2
    s.push(t, hand)
  }
  expect(s.notes.map((n) => n.note)).toEqual([
    layout.lines[3].resolvedNote,
    layout.lines[2].resolvedNote,
  ])
  s.engine.stop()
})

it('preserves a held chord when handedness confidence drops and labels flip', () => {
  const s = lab()
  s.push(0, pose('Right'), pose('Left'))
  s.push(0.04, pose('Right', [8]), pose('Left', [12]))
  s.push(
    0.08,
    { ...pose('Left', [12]), handedness: 'Right', score: 0.51 },
    { ...pose('Right', [8]), handedness: 'Left', score: 0.51 },
  )
  expect(s.notes).toHaveLength(2)
  expect(s.offs).toHaveLength(0)
  s.engine.stop()
})

it('ignores fingertip tremor and never strikes from palm lift alone', () => {
  const s = lab()
  for (let i = 0; i < 10; i++) {
    const hand = pose('Right', [], -i * 0.006)
    for (const tip of TIPS) hand.landmarks[tip].y = 0.61 + (i % 2) * 0.009
    s.push(i * 0.03, hand)
  }
  expect(s.notes).toHaveLength(0)
  s.engine.stop()
})

it('sustains a folded finger through ten seconds of noisy and slow frames, then releases and repeats', () => {
  const s = lab()
  const tracker = createHandIdentityTracker(KEY_FRAME_GAP_MS)
  const push = (time: number, y: number) => {
    const hand = pose('Right')
    hand.landmarks[8].y = y
    const hands = [hand]
    s.engine.push({ time, hands, timeSource: 'captureTime', tracks: tracker.update(hands, time) })
  }
  push(0, 0.61)
  push(0.04, 0.65)
  for (let n = 1; n <= 80; n++) push(0.04 + n * 0.125, n === 22 ? 0.619 : n % 2 ? 0.71 : 0.674)
  expect(s.notes).toHaveLength(1)
  expect(s.offs).toEqual([])
  push(10.09, 0.61)
  expect(s.offs).toEqual([{ id: '1', time: 10.09 }])
  push(10.13, 0.65)
  expect(s.notes).toHaveLength(2)
  push(10.5, 0.65)
  expect(s.offs).toHaveLength(2)
  s.engine.stop()
})

it('does not reuse an old identity after a genuinely missing hand', () => {
  const tracker = createHandIdentityTracker(KEY_FRAME_GAP_MS)
  const id = tracker.update([pose('Right')], 0)[0].id
  tracker.update([], 0.05)
  expect(tracker.update([pose('Right')], 0.13)[0].id).not.toBe(id)
})

it('transfers a held lab key after two adjacent center samples through the full filter', () => {
  const notes: NoteEvent[] = []
  const offs: NoteOff[] = []
  const engine = createVisionEngine({
    experimentalKeys: { pianoMotion: true },
    predict: false,
    id: () => String(notes.length + 1),
    now: () => 1,
    emitNote: (e) => notes.push(e),
    emitOff: (e) => offs.push(e),
    emitCancel: () => {},
    emitControl: () => {},
    emitLog: () => {},
    emitBend: () => {},
  })
  bus.emit('instrument:select', { instrument: 'keys' })
  try {
    for (let i = 0; i < 4; i++) {
      const hand = pose('Right', i === 0 ? [] : [8])
      if (i >= 2) hand.landmarks[8].x = center(10)
      engine.push({ time: i * 0.033, hands: [hand], timeSource: 'captureTime' })
      if (i === 2) expect(notes).toHaveLength(1)
    }
    expect(notes.map((e) => e.note)).toEqual([
      layout.lines[9].resolvedNote,
      layout.lines[10].resolvedNote,
    ])
    expect(offs).toEqual([{ id: '1', time: 0.099 }])
  } finally {
    engine.stop()
  }
})
