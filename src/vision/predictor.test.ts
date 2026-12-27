import { describe, expect, it } from 'vitest'

import type { HitLog, HandFrame, NoteCancel, NoteEvent } from '../contracts/types'
import type { CrossingEvent } from './crossing'
import { resolveInstrumentLayout } from './layouts'
import { createPredictor } from './predictor'

const layout = resolveInstrumentLayout('tabla', 'C', 'major', false)
const ge = layout.lines.find((line) => line.id === 'ge')!

const frame = (time: number, y: number): HandFrame => ({
  time,
  timeSource: 'captureTime',
  hands: [
    {
      handedness: 'Right',
      score: 0.9,
      landmarks: Array.from({ length: 21 }, () => ({ x: 0.1, y, z: 0 })),
    },
  ],
})

const confirmedCrossing = (): CrossingEvent => ({
  handId: 1,
  handedness: 'Right',
  point: 8,
  line: ge,
  direction: 'down',
  time: 0.24,
  x: 0.1,
  speed: 1,
  velocity: 0.25,
})

function harness(predict: boolean) {
  const notes: NoteEvent[] = []
  const cancels: NoteCancel[] = []
  const logs: HitLog[] = []
  let now = 0
  let id = 1
  const predictor = createPredictor({
    predict,
    now: () => now,
    id: () => `note-${id++}`,
    emitNote: (event) => notes.push(event),
    emitCancel: (event) => cancels.push(event),
    emitLog: (log) => logs.push(log),
  })
  const approach = () => {
    now = 0.05
    predictor.push(frame(0.05, 0.55), layout, [])
    now = 0.1
    predictor.push(frame(0.1, 0.6), layout, [])
    now = 0.125
    predictor.push(frame(0.125, 0.625), layout, [])
  }
  return {
    predictor,
    notes,
    cancels,
    logs,
    approach,
    setNow: (value: number) => {
      now = value
    },
  }
}

describe('predictor', () => {
  it('emits an uncalibrated predicted note at the hand-computed crossing time', () => {
    const test = harness(true)
    test.approach()

    expect(test.notes).toHaveLength(1)
    expect(test.notes[0]).toMatchObject({
      id: 'note-1',
      instrument: 'tabla',
      note: 63,
      source: 'gesture',
      predicted: true,
    })
    expect(test.notes[0].velocity).toBeCloseTo(0.25, 10)
    expect(test.notes[0].time).toBeCloseTo(0.24, 10)
    expect(test.notes[0].time - 0.125).toBeCloseTo(0.115, 10)
  })

  it('does not emit a second note when the predicted hit is confirmed', () => {
    const test = harness(true)
    test.approach()
    test.setNow(0.26)

    test.predictor.push(frame(0.25, 0.75), layout, [confirmedCrossing()])

    expect(test.notes).toHaveLength(1)
    expect(test.logs).toHaveLength(1)
    expect(test.logs[0]).toMatchObject({
      noteId: 'note-1',
      instrument: 'tabla',
      note: 63,
      predict: true,
      reactiveTime: 0.26,
      outcome: 'hit',
    })
    expect(test.logs[0].predictedTime).toBeCloseTo(0.24, 10)
    expect(test.logs[0].predictedStart).toBeCloseTo(0.24, 10)
    expect(test.logs[0].confirmedTime).toBeCloseTo(0.24, 10)
  })

  it('with prediction off emits at confirmation and still logs predictedStart', () => {
    const test = harness(false)
    test.approach()
    expect(test.notes).toEqual([])
    test.setNow(0.26)

    test.predictor.push(frame(0.25, 0.75), layout, [confirmedCrossing()])

    expect(test.notes).toHaveLength(1)
    expect(test.notes[0]).toMatchObject({
      id: 'note-1',
      time: 0.24,
    })
    expect(test.notes[0].predicted).toBeUndefined()
    expect(test.logs[0]).toMatchObject({
      predict: false,
      reactiveTime: 0.26,
      outcome: 'hit',
    })
    expect(test.logs[0].predictedTime).toBeCloseTo(0.24, 10)
    expect(test.logs[0].predictedStart).toBeCloseTo(0.24, 10)
    expect(test.logs[0].confirmedTime).toBeCloseTo(0.24, 10)
  })

  it('cancels a stopped-short ghost with the predicted note id', () => {
    const test = harness(true)
    test.approach()
    test.setNow(0.29)

    test.predictor.push(frame(0.29, 0.625), layout, [])

    expect(test.notes).toHaveLength(1)
    expect(test.cancels).toEqual([{ id: 'note-1', time: 0.29 }])
    expect(test.logs).toHaveLength(1)
    expect(test.logs[0]).toMatchObject({
      noteId: 'note-1',
      predict: true,
      outcome: 'ghost',
    })
    expect(test.logs[0].predictedTime).toBeCloseTo(0.24, 10)
    expect(test.logs[0].predictedStart).toBeCloseTo(0.24, 10)
  })

  it('does not emit early while the crossing lies outside the placeholder horizon', () => {
    const test = harness(true)
    test.setNow(0)
    test.predictor.push(frame(0, 0.5), layout, [])
    test.setNow(0.05)
    test.predictor.push(frame(0.05, 0.55), layout, [])
    test.setNow(0.1)
    test.predictor.push(frame(0.1, 0.6), layout, [])

    expect(test.notes).toEqual([])
    expect(test.logs).toEqual([])
  })
})
it('clamps the logged start when a prediction falls behind the audio clock', () => {
  const t = harness(true)
  t.setNow(0.3)
  for (const time of [0.05, 0.1, 0.125]) t.predictor.push(frame(time, 0.5 + time), layout, [])
  t.predictor.push(frame(0.25, 0.75), layout, [confirmedCrossing()])
  expect(t.logs[0].predictedStart).toBe(0.3)
  expect(t.logs[0].predictedTime).toBeCloseTo(0.24)
})
it('does not confirm an attack against a crossing in the opposite direction', () => {
  const t = harness(true)
  t.approach()
  t.predictor.push(frame(0.25, 0.73), layout, [{ ...confirmedCrossing(), direction: 'up' }])
  expect(t.cancels.map((c) => c.id)).toEqual(['note-1'])
  expect(t.logs.map((l) => l.outcome)).toEqual(['ghost', 'missed-prediction'])
})
