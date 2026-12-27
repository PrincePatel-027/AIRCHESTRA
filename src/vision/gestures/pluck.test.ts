import { describe, expect, it } from 'vitest'

import { INSTRUMENTS, type Rect } from '../../contracts/instruments'
import type {
  HandFrame,
  HitLog,
  Key,
  NoteCancel,
  NoteEvent,
  NoteOff,
  PitchBend,
  Scale,
} from '../../contracts/types'
import { createVisionEngine } from '../engine'
import { resolveInstrumentLayout, type LayoutResolver } from '../layouts'
import { createPluckGesture } from './pluck'

const fret = INSTRUMENTS.sitar.rects.find((rect) => rect.id === 'fret')!
const cMajorNotes = [48, 50, 52, 53, 55, 57, 59, 60, 62, 64, 65, 67, 69, 71, 72]

function fretX(position: number, rect: Rect = fret): number {
  return rect.x0 + ((position + 0.5) * (rect.x1 - rect.x0)) / 15
}

function hand(handedness: 'Left' | 'Right', x: number, y: number): HandFrame['hands'][number] {
  return {
    handedness,
    score: 0.95,
    landmarks: Array.from({ length: 21 }, () => ({ x, y, z: 0 })),
  }
}

function frame(time: number, pluckY: number, fretPositionX: number, flipped = false): HandFrame {
  return {
    time,
    timeSource: 'captureTime',
    hands: [
      hand(flipped ? 'Left' : 'Right', 0.8, pluckY),
      hand(flipped ? 'Right' : 'Left', fretPositionX, 0.4),
    ],
  }
}

function pluckStream(position: number, direction: 'down' | 'up' = 'down'): HandFrame[] {
  const down = [0.45, 0.54, 0.66, 0.75]
  const y = direction === 'down' ? down : [...down].reverse()
  return y.map((pluckY, index) => frame(index * 0.04, pluckY, fretX(position)))
}

function mirrorStream(frames: readonly HandFrame[]): HandFrame[] {
  return frames.map((sourceFrame) => ({
    ...sourceFrame,
    hands: sourceFrame.hands.map((sourceHand) => ({
      ...sourceHand,
      handedness: sourceHand.handedness === 'Left' ? 'Right' : 'Left',
      landmarks: sourceHand.landmarks.map((landmark) => ({
        ...landmark,
        x: 1 - landmark.x,
      })),
    })),
  }))
}

function harness(mirrorHands: boolean, key: Key = 'C', scale: Scale = 'major', predict = false) {
  const notes: NoteEvent[] = []
  const offs: NoteOff[] = []
  const bends: PitchBend[] = []
  const cancels: NoteCancel[] = []
  const logs: HitLog[] = []
  let now = 0
  let nextId = 1
  const layoutResolver: LayoutResolver = {
    current: () => resolveInstrumentLayout('sitar', key, scale, mirrorHands),
    stop: () => undefined,
  }
  const engine = createVisionEngine({
    predict,
    now: () => now,
    id: () => `sitar-${nextId++}`,
    emitNote: (event) => notes.push(event),
    emitOff: (event) => offs.push(event),
    emitBend: (event) => bends.push(event),
    emitControl: () => undefined,
    emitCancel: (event) => cancels.push(event),
    emitLog: (log) => logs.push(log),
    layoutResolver,
  })

  return {
    notes,
    offs,
    bends,
    cancels,
    logs,
    push(frames: readonly HandFrame[]) {
      for (const nextFrame of frames) {
        now = nextFrame.time
        engine.push(nextFrame)
      }
    },
  }
}

describe('sitar pluck and meend', () => {
  for (const [position, expectedNote] of cMajorNotes.entries()) {
    it(`plays fret position ${position} as MIDI ${expectedNote}`, () => {
      const test = harness(false)

      test.push(pluckStream(position))

      expect(test.notes.map((event) => event.note)).toEqual([expectedNote])
      expect(test.offs).toEqual([])
      expect(test.logs).toHaveLength(1)
      expect(test.logs[0].outcome).not.toBe('ghost')
    })
  }

  it('plays the same fret note for down and up plucks', () => {
    const down = harness(false)
    const up = harness(false)

    down.push(pluckStream(3, 'down'))
    up.push(pluckStream(3, 'up'))

    expect(down.notes.map((event) => event.note)).toEqual([53])
    expect(up.notes.map((event) => event.note)).toEqual([53])
  })

  it('covers the documented 48-83 range', () => {
    const low = harness(false, 'C', 'major')
    const high = harness(false, 'B', 'major')

    low.push(pluckStream(0))
    high.push(pluckStream(14))

    expect(low.notes[0].note).toBe(48)
    expect(high.notes[0].note).toBe(83)
  })

  it('plays the open-string degree when the fret hand is outside the rect', () => {
    const test = harness(false, 'D', 'major')
    const outside = [0.45, 0.54, 0.66, 0.75].map((pluckY, index) =>
      frame(index * 0.04, pluckY, 0.58),
    )

    test.push(outside)

    expect(test.notes.map((event) => event.note)).toEqual([50])
  })

  it('emits the continuous semitone bend for a fret-hand slide', () => {
    const bends: PitchBend[] = []
    const gesture = createPluckGesture({
      emitOff: () => undefined,
      emitBend: (event) => bends.push(event),
    })
    const layout = resolveInstrumentLayout('sitar', 'C', 'major', false)
    const start = frame(0, 0.5, fretX(7))
    const halfway = fret.x0 + (8 * (fret.x1 - fret.x0)) / 15

    const resolved = gesture.resolve(start, layout)
    gesture.noteOn({
      id: 'sitar-note',
      instrument: 'sitar',
      note: resolved.lines[0].resolvedNote!,
      velocity: 0.8,
      time: 0,
      source: 'gesture',
    })
    gesture.afterFrame(0)
    gesture.resolve(frame(0.1, 0.5, halfway), layout)
    gesture.afterFrame(0.1)

    expect(bends.at(-1)).toMatchObject({
      instrument: 'sitar',
      noteId: 'sitar-note',
      time: 0.1,
    })
    expect(bends.at(-1)!.semitones).toBeCloseTo(1, 12)
  })

  it('never bends an old note after its note:off', () => {
    const test = harness(false)
    const frames = [
      frame(0, 0.45, fretX(7)),
      frame(0.04, 0.54, fretX(7)),
      frame(0.08, 0.66, fretX(7)),
      frame(0.12, 0.75, fretX(8)),
      frame(0.16, 0.66, fretX(8)),
      frame(0.2, 0.54, fretX(8)),
      frame(0.24, 0.45, fretX(9)),
    ]

    test.push(frames)

    expect(test.notes).toHaveLength(2)
    expect(test.offs).toEqual([{ id: test.notes[0].id, time: test.notes[1].time }])
    expect(
      test.bends.filter(
        (bend) => bend.noteId === test.notes[0].id && bend.time >= test.offs[0].time,
      ),
    ).toEqual([])
    expect(test.bends.some((bend) => bend.noteId === test.notes[1].id)).toBe(true)
  })

  it('emits nothing for idle hands or a pluck that stops short', () => {
    const idle = harness(false)
    const stopShort = harness(false)

    idle.push([frame(0, 0.5, fretX(4)), frame(0.04, 0.5, fretX(4))])
    stopShort.push([frame(0, 0.45, fretX(4)), frame(0.04, 0.58, fretX(4))])

    expect(idle.notes).toEqual([])
    expect(idle.bends).toEqual([])
    expect(idle.logs).toEqual([])
    expect(stopShort.notes).toEqual([])
    expect(stopShort.bends).toEqual([])
    expect(stopShort.logs).toEqual([])
  })

  it('does not add a second pluck when hand labels flip', () => {
    const test = harness(false)
    const frames = [
      frame(0, 0.45, fretX(10)),
      frame(0.02, 0.52, fretX(10), true),
      frame(0.04, 0.64, fretX(10), true),
      frame(0.06, 0.75, fretX(10), true),
    ]

    test.push(frames)

    expect(test.notes.map((event) => event.note)).toEqual([65])
    expect(test.logs).toHaveLength(1)
    expect(test.offs).toEqual([])
  })

  it('produces the same note and bends for the item 10 mirrored replay', () => {
    const step = (fret.x1 - fret.x0) / 15
    const recorded = [
      frame(0, 0.45, fretX(4)),
      frame(0.04, 0.54, fretX(4)),
      frame(0.08, 0.66, fretX(4)),
      frame(0.12, 0.75, fretX(4) + step / 2),
      frame(0.16, 0.76, fretX(5)),
    ]
    const normal = harness(false)
    const mirrored = harness(true)

    normal.push(recorded)
    mirrored.push(mirrorStream(recorded))

    expect(mirrored.notes.map(({ note, time }) => ({ note, time }))).toEqual(
      normal.notes.map(({ note, time }) => ({ note, time })),
    )
    expect(mirrored.bends).toHaveLength(normal.bends.length)
    for (const [index, bend] of mirrored.bends.entries()) {
      expect(bend.time).toBe(normal.bends[index].time)
      expect(bend.semitones).toBeCloseTo(normal.bends[index].semitones, 12)
    }
    expect(normal.bends.length).toBeGreaterThan(0)
  })
})
it('keeps the sounding note through a cancelled prediction and releases it on confirmation', () => {
  const offs: NoteOff[] = [],
    bends: PitchBend[] = []
  const gesture = createPluckGesture({
    emitOff: (e) => offs.push(e),
    emitBend: (e) => bends.push(e),
  })
  const layout = resolveInstrumentLayout('sitar', 'C', 'major', false)
  const first: NoteEvent = {
    instrument: 'sitar',
    id: 'a',
    time: 0,
    note: 60,
    velocity: 0.8,
    source: 'gesture',
  }
  gesture.resolve(frame(0, 0.69, fretX(7)), layout)
  gesture.noteOn(first)
  gesture.afterFrame(0)
  gesture.noteOn({ ...first, id: 'b', time: 0.15, predicted: true })
  gesture.cancel({ id: 'b', time: 0.2 })
  gesture.resolve(frame(0.21, 0.69, fretX(8)), layout)
  gesture.afterFrame(0.21)
  expect(offs).toEqual([])
  expect(bends.at(-1)?.noteId).toBe('a')
  gesture.noteOn({ ...first, id: 'c', time: 0.32, predicted: true })
  expect(offs).toEqual([])
  gesture.confirm('c')
  gesture.afterFrame(0.31)
  expect(offs).toEqual([{ id: 'a', time: 0.32 }])
  expect(bends.at(-1)).toMatchObject({ noteId: 'c', time: 0.32 })
})
it('does not let a stopped-short predicted return cut the confirmed pluck in the engine', () => {
  const t = harness(false, 'C', 'major', true)
  const ys = [
    0.38,
    0.44,
    0.5,
    0.56,
    0.62,
    0.69,
    0.73,
    0.77,
    0.81,
    0.77,
    0.73,
    0.69,
    ...Array(12).fill(0.665),
  ]
  t.push(ys.map((y, i) => frame(i / 30, y, fretX(i > 16 ? 8 : 7))))
  expect(t.logs.some((l) => l.outcome === 'hit')).toBe(true)
  expect(t.cancels.length).toBeGreaterThan(0)
  expect(t.offs).toEqual([])
  expect(t.bends.at(-1)?.noteId).toBe(t.notes[0].id)
})
