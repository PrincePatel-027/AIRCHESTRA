import { describe, expect, it } from 'vitest'

import { INSTRUMENTS } from '../../contracts/instruments'
import type {
  ControlChange,
  HandFrame,
  HitLog,
  NoteCancel,
  NoteEvent,
  NoteOff,
  PitchBend,
} from '../../contracts/types'
import { createVisionEngine } from '../engine'
import { resolveInstrumentLayout, type LayoutResolver } from '../layouts'

interface Point {
  x: number
  y: number
}

const pitchRect = INSTRUMENTS.theremin.rects.find((rect) => rect.id === 'pitch')!
const volumeRect = INSTRUMENTS.theremin.rects.find((rect) => rect.id === 'volume')!

function hand(handedness: 'Left' | 'Right', point: Point): HandFrame['hands'][number] {
  return {
    handedness,
    score: 0.95,
    landmarks: Array.from({ length: 21 }, () => ({ ...point, z: 0 })),
  }
}

function frame(
  time: number,
  pitch: Point | undefined,
  volume: Point | undefined,
  flipped = false,
): HandFrame {
  const hands: HandFrame['hands'] = []
  if (pitch) hands.push(hand(flipped ? 'Left' : 'Right', pitch))
  if (volume) hands.push(hand(flipped ? 'Right' : 'Left', volume))
  return { time, timeSource: 'captureTime', hands }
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

function harness(mirrorHands: boolean) {
  const notes: NoteEvent[] = []
  const offs: NoteOff[] = []
  const bends: PitchBend[] = []
  const controls: ControlChange[] = []
  const cancels: NoteCancel[] = []
  const logs: HitLog[] = []
  let now = 0
  let nextId = 1
  const layoutResolver: LayoutResolver = {
    current: () => resolveInstrumentLayout('theremin', 'C', 'major', mirrorHands),
    stop: () => undefined,
  }
  const engine = createVisionEngine({
    predict: true,
    now: () => now,
    id: () => `theremin-${nextId++}`,
    emitNote: (event) => notes.push(event),
    emitOff: (event) => offs.push(event),
    emitBend: (event) => bends.push(event),
    emitControl: (event) => controls.push(event),
    emitCancel: (event) => cancels.push(event),
    emitLog: (log) => logs.push(log),
    layoutResolver,
  })

  return {
    notes,
    offs,
    bends,
    controls,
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

const pitchX = (pitchRect.x0 + pitchRect.x1) / 2
const volumeX = (volumeRect.x0 + volumeRect.x1) / 2
const volumePoint = (y: number): Point => ({ x: volumeX, y })
const pitchPoint = (x: number, y: number): Point => ({ x, y })

describe('theremin continuous control', () => {
  for (const y of [pitchRect.y0, 0.5, pitchRect.y1 - 0.001]) {
    it(`maps pitch height ${y} to its continuous semitone offset`, () => {
      const test = harness(false)
      const expected = -12 + (24 * (pitchRect.y1 - y)) / (pitchRect.y1 - pitchRect.y0)

      test.push([frame(0, pitchPoint(pitchX, y), volumePoint(0.5))])

      expect(test.notes).toHaveLength(1)
      expect(test.notes[0]).toMatchObject({ instrument: 'theremin', note: 60, velocity: 0.8 })
      expect(test.bends).toHaveLength(1)
      expect(test.bends[0].noteId).toBe(test.notes[0].id)
      expect(test.bends[0].semitones).toBeCloseTo(expected, 12)
      expect(test.logs).toEqual([])
      expect(test.cancels).toEqual([])
    })
  }

  for (const y of [volumeRect.y0, 0.5, volumeRect.y1 - 0.001]) {
    it(`maps volume height ${y} to its contracted control value`, () => {
      const test = harness(false)
      const expected = (volumeRect.y1 - y) / (volumeRect.y1 - volumeRect.y0)

      test.push([frame(0, pitchPoint(pitchX, 0.5), volumePoint(y))])

      expect(test.controls).toHaveLength(1)
      expect(test.controls[0]).toMatchObject({
        instrument: 'theremin',
        param: 'volume',
        time: 0,
      })
      expect(test.controls[0].value).toBeCloseTo(expected, 12)
    })
  }

  it('emits exactly one note:on on entry and one note:off on exit', () => {
    const test = harness(false)
    const xValues = [0.45, 0.49, 0.53, 0.57, 0.57, 0.53, 0.49, 0.45]

    test.push(xValues.map((x, index) => frame(index * 0.04, pitchPoint(x, 0.5), volumePoint(0.5))))

    expect(test.notes).toHaveLength(1)
    expect(test.offs).toHaveLength(1)
    expect(test.offs[0].id).toBe(test.notes[0].id)
    expect(test.logs).toEqual([])
    expect(test.cancels).toEqual([])
  })

  it('plays with the documented default volume when the volume hand is missing', () => {
    const test = harness(false)

    test.push([frame(0, pitchPoint(pitchX, 0.5), undefined)])

    expect(test.notes).toHaveLength(1)
    expect(test.controls).toEqual([
      { instrument: 'theremin', param: 'volume', value: 0.8, time: 0 },
    ])
  })

  it('ends the note after the pitch hand is missing for more than 100 ms', () => {
    const test = harness(false)

    test.push([
      frame(0, pitchPoint(pitchX, 0.5), volumePoint(0.5)),
      frame(0.05, undefined, volumePoint(0.5)),
      frame(0.11, undefined, volumePoint(0.5)),
    ])

    expect(test.notes).toHaveLength(1)
    expect(test.offs).toEqual([{ id: test.notes[0].id, time: 0.11 }])
  })

  it('does not add another note when handedness labels flip', () => {
    const test = harness(false)

    test.push([
      frame(0, pitchPoint(pitchX, 0.5), volumePoint(0.5)),
      frame(0.04, pitchPoint(pitchX, 0.45), volumePoint(0.55), true),
      frame(0.08, pitchPoint(pitchX, 0.4), volumePoint(0.6), true),
    ])

    expect(test.notes).toHaveLength(1)
    expect(test.offs).toEqual([])
    expect(test.bends).toHaveLength(3)
    expect(test.controls).toHaveLength(3)
  })

  it('produces the same events for the item 10 mirrored replay', () => {
    const x = [0.45, 0.52, 0.6, 0.65, 0.55, 0.47, 0.45]
    const pitchY = [0.5, 0.45, 0.35, 0.5, 0.6, 0.7, 0.75]
    const volumeY = [0.8, 0.7, 0.6, 0.5, 0.4, 0.3, 0.2]
    const recorded = x.map((pitchXValue, index) =>
      frame(index * 0.04, pitchPoint(pitchXValue, pitchY[index]), volumePoint(volumeY[index])),
    )
    const normal = harness(false)
    const mirrored = harness(true)

    normal.push(recorded)
    mirrored.push(mirrorStream(recorded))

    expect(mirrored.notes.map(({ note, time }) => ({ note, time }))).toEqual(
      normal.notes.map(({ note, time }) => ({ note, time })),
    )
    expect(mirrored.offs).toEqual(normal.offs)
    expect(mirrored.bends).toHaveLength(normal.bends.length)
    for (const [index, bend] of mirrored.bends.entries()) {
      expect(bend.time).toBe(normal.bends[index].time)
      expect(bend.semitones).toBeCloseTo(normal.bends[index].semitones, 12)
    }
    expect(mirrored.controls).toHaveLength(normal.controls.length)
    for (const [index, control] of mirrored.controls.entries()) {
      expect(control.time).toBe(normal.controls[index].time)
      expect(control.value).toBeCloseTo(normal.controls[index].value, 12)
    }
    expect(normal.notes).toHaveLength(1)
    expect(normal.offs).toHaveLength(1)
  })
})
it.each(['Left', 'Right'] as const)('recovers when both hands arrive labelled %s', (label) => {
  const test = harness(false),
    reference = harness(false)
  const poses = Array.from({ length: 6 }, (_, i) =>
    frame(i / 30, pitchPoint(pitchX, 0.5 - 0.01 * i), volumePoint(0.4 + 0.02 * i)),
  )
  reference.push(poses)
  test.push(
    poses.map((f, i) =>
      i ? f : { ...f, hands: f.hands.map((h) => ({ ...h, handedness: label })).reverse() },
    ),
  )
  expect(test.notes).toEqual(reference.notes)
  expect(test.bends).toEqual(reference.bends)
  expect(test.controls).toEqual(reference.controls)
  expect(test.offs).toEqual([])
})
it('releases at the 100ms loss boundary', () => {
  const test = harness(false)
  test.push([
    frame(0, pitchPoint(pitchX, 0.5), undefined),
    frame(0.099, undefined, undefined),
    frame(0.1, undefined, undefined),
  ])
  expect(test.offs).toEqual([{ id: test.notes[0].id, time: 0.1 }])
})
