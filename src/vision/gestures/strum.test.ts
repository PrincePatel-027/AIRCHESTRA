import { describe, expect, it } from 'vitest'

import { INSTRUMENTS, type Rect } from '../../contracts/instruments'
import type { HandFrame, HitLog, NoteCancel, NoteEvent } from '../../contracts/types'
import { createVisionEngine } from '../engine'
import { resolveInstrumentLayout, type LayoutResolver } from '../layouts'

const guitar = INSTRUMENTS.guitar
const chordCases = [
  { id: 'chord1', notes: [48, 52, 55, 60, 64, 67] },
  { id: 'chord4', notes: [41, 45, 48, 53, 57, 60] },
  { id: 'chord5', notes: [43, 47, 50, 55, 59, 62] },
  { id: 'chord6', notes: [45, 48, 52, 57, 60, 64] },
] as const

function rect(id: string): Rect {
  return guitar.rects.find((candidate) => candidate.id === id)!
}

function hand(handedness: 'Left' | 'Right', x: number, y: number): HandFrame['hands'][number] {
  return {
    handedness,
    score: 0.95,
    landmarks: Array.from({ length: 21 }, () => ({ x, y, z: 0 })),
  }
}

function twoHandStream(
  chord: Rect | undefined,
  yValues: readonly number[],
  options: { flipFrom?: number; leaveChordAfterFirst?: boolean } = {},
): HandFrame[] {
  const chordX = chord ? (chord.x0 + chord.x1) / 2 : 0.4
  const chordY = chord ? (chord.y0 + chord.y1) / 2 : 0.1
  return yValues.map((strumY, index) => {
    const flipped = index >= (options.flipFrom ?? Number.POSITIVE_INFINITY)
    const chordOutside = options.leaveChordAfterFirst && index > 0
    return {
      time: index * 0.04,
      timeSource: 'captureTime',
      hands: [
        hand(flipped ? 'Left' : 'Right', 0.72, strumY),
        hand(flipped ? 'Right' : 'Left', chordOutside ? 0.4 : chordX, chordOutside ? 0.1 : chordY),
      ],
    }
  })
}

function strumStream(
  chord: Rect | undefined,
  direction: 'down' | 'up',
  options: { flipFrom?: number; leaveChordAfterFirst?: boolean } = {},
): HandFrame[] {
  const down = [0.25, 0.33, 0.41, 0.49, 0.57, 0.65, 0.73, 0.81]
  return twoHandStream(chord, direction === 'down' ? down : [...down].reverse(), options)
}

function mirrorStream(frames: readonly HandFrame[]): HandFrame[] {
  return frames.map((frame) => ({
    ...frame,
    hands: frame.hands.map((source) => ({
      ...source,
      handedness: source.handedness === 'Left' ? 'Right' : 'Left',
      landmarks: source.landmarks.map((landmark) => ({ ...landmark, x: 1 - landmark.x })),
    })),
  }))
}

function harness(mirrorHands: boolean, predict = false) {
  const notes: NoteEvent[] = []
  const cancels: NoteCancel[] = []
  const logs: HitLog[] = []
  let now = 0
  let nextId = 1
  const layoutResolver: LayoutResolver = {
    current: (chordDegree = 0) =>
      resolveInstrumentLayout('guitar', 'C', 'major', mirrorHands, chordDegree),
    stop: () => undefined,
  }
  const engine = createVisionEngine({
    predict,
    now: () => now,
    id: () => `guitar-${nextId++}`,
    emitNote: (event) => notes.push(event),
    emitOff: () => undefined,
    emitBend: () => undefined,
    emitControl: () => undefined,
    emitCancel: (event) => cancels.push(event),
    emitLog: (log) => logs.push(log),
    layoutResolver,
  })

  return {
    notes,
    cancels,
    logs,
    push(frames: readonly HandFrame[]) {
      for (const frame of frames) {
        now = frame.time
        engine.push(frame)
      }
    },
  }
}

function expectOneStrum(test: ReturnType<typeof harness>, expectedNotes: readonly number[]): void {
  expect(test.notes.map((event) => event.note)).toEqual(expectedNotes)
  expect(new Set(test.notes.map((event) => event.id)).size).toBe(6)
  expect(test.notes.map((event) => event.time)).toEqual(
    [...test.notes].sort((first, second) => first.time - second.time).map((event) => event.time),
  )
  expect(test.logs).toHaveLength(6)
  expect(test.logs.every((log) => log.outcome !== 'ghost')).toBe(true)
  expect(test.cancels).toEqual([])
}

describe('guitar strum', () => {
  for (const chord of chordCases) {
    it(`plays the documented ${chord.id} voicing`, () => {
      const test = harness(false)

      test.push(strumStream(rect(chord.id), 'down'))

      expectOneStrum(test, chord.notes)
    })
  }

  it('plays down and up strums in crossing order', () => {
    const expected = chordCases[0].notes
    const down = harness(false)
    const up = harness(false)

    down.push(strumStream(undefined, 'down'))
    up.push(strumStream(undefined, 'up'))

    expectOneStrum(down, expected)
    expectOneStrum(up, [...expected].reverse())
  })

  it('keeps the selected chord after the chord hand leaves its rect', () => {
    const chord = chordCases[1]
    const test = harness(false)

    test.push(strumStream(rect(chord.id), 'down', { leaveChordAfterFirst: true }))

    expectOneStrum(test, chord.notes)
  })

  it('emits nothing for idle hands or a strum that stops short', () => {
    const idle = harness(false)
    const stopShort = harness(false)

    idle.push(twoHandStream(rect('chord1'), [0.3, 0.3, 0.3, 0.3]))
    stopShort.push(twoHandStream(rect('chord1'), [0.2, 0.3, 0.39]))

    expect(idle.notes).toEqual([])
    expect(idle.logs).toEqual([])
    expect(stopShort.notes).toEqual([])
    expect(stopShort.logs).toEqual([])
  })

  it('keeps one six-note event set when hand labels flip during a predicted strum', () => {
    const chord = chordCases[2]
    const test = harness(false, true)

    test.push(strumStream(rect(chord.id), 'down', { flipFrom: 3 }))

    expectOneStrum(test, chord.notes)
  })

  it('produces the same notes for the item 10 mirrored replay', () => {
    const chord = chordCases[3]
    const recorded = strumStream(rect(chord.id), 'down')
    const normal = harness(false)
    const mirrored = harness(true)

    normal.push(recorded)
    mirrored.push(mirrorStream(recorded))

    expect(mirrored.notes.map(({ note, time }) => ({ note, time }))).toEqual(
      normal.notes.map(({ note, time }) => ({ note, time })),
    )
    expectOneStrum(normal, chord.notes)
    expectOneStrum(mirrored, chord.notes)
  })
})
it.each(['down', 'up'] as const)(
  'does not predict a return after a %s strum followed by a hold',
  (direction) => {
    const test = harness(false, true)
    const frames = strumStream(rect('chord1'), direction)
    const last = frames.at(-1)!
    for (let i = 1; i <= 8; i++) frames.push({ ...last, time: last.time + 0.04 * i })
    test.push(frames)
    expectOneStrum(
      test,
      direction === 'down' ? chordCases[0].notes : [...chordCases[0].notes].reverse(),
    )
    expect(test.notes.filter((n) => n.predicted).length).toBeGreaterThan(1)
  },
)
