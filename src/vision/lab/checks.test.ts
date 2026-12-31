import { describe, expect, it } from 'vitest'

import { INSTRUMENTS, type Rect } from '../../contracts/instruments'
import type {
  ControlChange,
  HandFrame,
  NoteEvent,
  NoteOff,
  PitchBend,
  PlayableInstrumentId,
} from '../../contracts/types'
import { createVisionEngine } from '../engine'
import { resolveInstrumentLayout } from '../layouts'
import { createLabChecks } from './checks'

function hand(handedness: 'Left' | 'Right', x: number, y: number): HandFrame['hands'][number] {
  return {
    handedness,
    score: 0.95,
    landmarks: Array.from({ length: 21 }, () => ({ x, y, z: 0 })),
  }
}

function harness(instrument: Extract<PlayableInstrumentId, 'guitar' | 'sitar' | 'theremin'>) {
  const checks = createLabChecks()
  const notes: NoteEvent[] = []
  const offs: NoteOff[] = []
  const bends: PitchBend[] = []
  const controls: ControlChange[] = []
  let now = 0
  let nextId = 1
  let viewLayout = resolveInstrumentLayout(instrument, 'C', 'major', false)
  checks.select(instrument)
  checks.begin(instrument)
  const engine = createVisionEngine({
    predict: false,
    now: () => now,
    id: () => `${instrument}-${nextId++}`,
    emitNote: (event) => {
      notes.push(event)
      checks.noteOn(event, viewLayout)
    },
    emitOff: (event) => {
      offs.push(event)
      checks.noteOff(event)
    },
    emitBend: (event) => {
      bends.push(event)
      checks.bend(event)
    },
    emitControl: (event) => {
      controls.push(event)
      checks.control(event)
    },
    emitCancel: () => undefined,
    emitLog: () => undefined,
    layoutResolver: {
      current: (chordDegree = 0) =>
        resolveInstrumentLayout(instrument, 'C', 'major', false, chordDegree),
      stop: () => undefined,
    },
  })

  return {
    checks,
    notes,
    offs,
    bends,
    controls,
    push(frame: HandFrame) {
      now = frame.time
      checks.frame(frame, viewLayout)
      if (instrument === 'guitar')
        viewLayout = resolveInstrumentLayout(
          instrument,
          'C',
          'major',
          false,
          checks.state().guitarChordDegree,
        )
      engine.push(frame)
    },
    end() {
      checks.end()
      engine.stop()
    },
  }
}

function center(rect: Rect) {
  return { x: (rect.x0 + rect.x1) / 2, y: (rect.y0 + rect.y1) / 2 }
}

describe('guitar lab check', () => {
  it('counts one six-string chord set per strum without doubles', () => {
    const test = harness('guitar')
    const chord = center(INSTRUMENTS.guitar.rects[0])
    const yValues = [0.25, 0.33, 0.41, 0.49, 0.57, 0.65, 0.73, 0.81]

    for (const [index, y] of yValues.entries())
      test.push({
        time: index * 0.04,
        timeSource: 'captureTime',
        hands: [hand('Right', 0.72, y), hand('Left', chord.x, chord.y)],
      })
    test.end()

    expect(test.notes).toHaveLength(6)
    expect(new Set(test.notes.map((event) => event.id)).size).toBe(6)
    expect(test.checks.counts()).toEqual({
      strums: 1,
      chordSets: 1,
      stringsPerStrum: [6],
    })
    expect(test.checks.state()).toMatchObject({
      guitarChord: '1',
      guitarStrumDirection: 'down',
    })
  })
})

describe('sitar lab check', () => {
  const fret = INSTRUMENTS.sitar.rects.find((rect) => rect.id === 'fret')!
  const fretX = (position: number) => fret.x0 + ((position + 0.5) * (fret.x1 - fret.x0)) / 15
  const frame = (time: number, pluckY: number, position: number): HandFrame => ({
    time,
    timeSource: 'captureTime',
    hands: [hand('Right', 0.8, pluckY), hand('Left', fretX(position), 0.4)],
  })

  it('tracks fret bends and ignores bends after that note turns off', () => {
    const test = harness('sitar')
    for (const next of [
      frame(0, 0.45, 7),
      frame(0.04, 0.54, 7),
      frame(0.08, 0.66, 7),
      frame(0.12, 0.75, 8),
      frame(0.16, 0.66, 8),
      frame(0.2, 0.54, 8),
      frame(0.24, 0.45, 9),
    ])
      test.push(next)

    expect(test.notes).toHaveLength(2)
    expect(test.offs).toEqual([{ id: test.notes[0].id, time: test.notes[1].time }])
    expect(
      test.bends.filter(
        (bend) => bend.noteId === test.notes[0].id && bend.time >= test.offs[0].time,
      ),
    ).toEqual([])
    expect(test.checks.state().sitarFret).toBe(9)
    expect(test.checks.state().sitarBend).toBeDefined()
    const before = test.checks.counts().bends
    test.checks.bend({
      instrument: 'sitar',
      noteId: test.notes[0].id,
      semitones: 4,
      time: 0.3,
    })
    expect(test.checks.counts().bends).toBe(before)
    expect(test.checks.counts().plucks).toBe(2)
    test.end()
  })
})

describe('theremin lab check', () => {
  it('reports one enter/leave note and changing pitch and volume', () => {
    const test = harness('theremin')
    const pitch = INSTRUMENTS.theremin.rects.find((rect) => rect.id === 'pitch')!
    const volume = INSTRUMENTS.theremin.rects.find((rect) => rect.id === 'volume')!
    const pitchX = (pitch.x0 + pitch.x1) / 2
    const volumeX = (volume.x0 + volume.x1) / 2
    const frame = (time: number, pitchPoint: { x: number; y: number }): HandFrame => ({
      time,
      timeSource: 'captureTime',
      hands: [
        hand('Right', pitchPoint.x, pitchPoint.y),
        hand('Left', volumeX, time < 0.08 ? 0.7 : 0.25),
      ],
    })

    const xValues = [
      pitch.x0 - 0.05,
      pitch.x0 - 0.01,
      pitchX,
      pitchX,
      pitchX,
      pitchX,
      pitch.x0 - 0.01,
      pitch.x0 - 0.05,
    ]
    for (const [index, x] of xValues.entries())
      test.push(
        frame(index * 0.04, {
          x,
          y: index < 4 ? 0.65 : 0.25,
        }),
      )
    test.end()

    expect(test.notes).toHaveLength(1)
    expect(test.offs).toHaveLength(1)
    expect(test.offs[0].id).toBe(test.notes[0].id)
    const counts = test.checks.counts()
    expect(counts.noteOns).toBe(1)
    expect(counts.noteOffs).toBe(1)
    expect(counts.pitchChanges).toBeGreaterThan(0)
    expect(counts.volumeChanges).toBeGreaterThan(0)
    expect(test.checks.state().thereminPitch).toBeUndefined()
    expect(test.checks.state().thereminVolume).toBeCloseTo(0.8125, 12)
  })
})

it('does not combine isolated strings into a complete chord set', () => {
  const checks = createLabChecks()
  const layout = resolveInstrumentLayout('guitar', 'C', 'major', false)
  checks.select('guitar')
  checks.begin('guitar')
  for (const [i, line] of layout.lines.entries()) {
    checks.noteOn(
      {
        id: String(i),
        note: line.resolvedNote!,
        instrument: 'guitar',
        velocity: 0.8,
        time: i * 5,
        source: 'gesture',
      },
      layout,
    )
  }
  checks.end()
  expect(checks.counts().chordSets).toBe(0)
})
function strums(groups: number[][], mixed = false) {
  const c = createLabChecks()
  c.select('guitar')
  c.begin('guitar')
  groups.forEach((group, j) =>
    group.forEach((i, k) => {
      const l = resolveInstrumentLayout('guitar', 'C', 'major', false, mixed && k > 2 ? 3 : 0)
      c.noteOn(
        {
          instrument: 'guitar',
          note: l.lines[i].resolvedNote!,
          id: String(j * 10 + k),
          velocity: 0.7,
          time: j * 0.5 + k * 0.01,
          source: 'gesture',
        },
        l,
      )
    }),
  )
  c.end()
  return c.counts()
}
it('keeps a skipped string in its sweep and separates the next return stroke', () => {
  expect(strums([[0, 1, 3, 4, 5]])).toEqual({ strums: 1, chordSets: 0, stringsPerStrum: [5] })
  expect(
    strums([
      [0, 1, 2, 3, 4],
      [5, 4, 3, 2, 1, 0],
    ]),
  ).toEqual({ strums: 2, chordSets: 1, stringsPerStrum: [5, 6] })
  expect(strums([[0, 1, 2, 3, 4, 5]], true).chordSets).toBe(0)
  expect(strums([[0, 1, 2, 1, 0]]).stringsPerStrum).toEqual([3, 2])
})
it('counts changes, not the initial offset or repeated holds, and clears released bends', () => {
  const c = createLabChecks()
  c.select('sitar')
  c.begin('sitar')
  c.noteOn(
    { instrument: 'sitar', id: 's', note: 60, velocity: 0.7, time: 0, source: 'gesture' },
    resolveInstrumentLayout('sitar', 'C', 'major', false),
  )
  for (const semitones of [0, 0, 2, 2])
    c.bend({ instrument: 'sitar', noteId: 's', time: 0.1, semitones })
  expect(c.counts()).toEqual({ plucks: 1, bends: 1 })
  c.noteOff({ id: 's', time: 0.2 })
  expect(c.state().sitarBend).toBeUndefined()
})
it('keeps seven experimental fret cells when resizing the fretboard', () => {
  const c = createLabChecks()
  c.select('sitar')
  const l = { ...resolveInstrumentLayout('sitar', 'C', 'major', false), fretCount: 7 }
  const layout = { ...l, rects: l.rects.map((r) => ({ ...r, x0: 0.04, x1: 0.5 })) }
  c.frame(
    { hands: [hand('Left', 0.04 + (0.46 * 4.5) / 7, 0.4)], time: 0, timeSource: 'captureTime' },
    layout,
  )
  expect(c.state().sitarFret).toBe(4)
})
