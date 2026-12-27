import { describe, it, expect } from 'vitest'
import { createPlayable, playableLayout, spatialFrame } from './playable'
import type {
  PlayableInstrumentId,
  NoteEvent,
  NoteOff,
  PitchBend,
  ControlChange,
} from '../../contracts/types'
import type { TrackedHand } from '../hands'

function hand(id: number, x: number, y: number): TrackedHand {
  return {
    id,
    hand: {
      score: 0.95,
      handedness: 'Left',
      landmarks: Array.from({ length: 21 }, () => ({ x, y, z: 0 })),
    },
  }
}
function harness(instrument: PlayableInstrumentId) {
  const notes: NoteEvent[] = [],
    offs: NoteOff[] = [],
    bends: PitchBend[] = [],
    controls: ControlChange[] = []
  let id = 0,
    time = 0
  const p = createPlayable({
    id: () => String(++id),
    emitNote: (e) => notes.push(e),
    emitOff: (e) => offs.push(e),
    emitBend: (e) => bends.push(e),
    emitControl: (e) => controls.push(e),
  })
  const layout = playableLayout(instrument)
  return {
    notes,
    offs,
    bends,
    controls,
    layout,
    p,
    push(...tracks: TrackedHand[]) {
      time += 0.04
      p.push({ time, tracks, hands: tracks.map((t) => t.hand), timeSource: 'captureTime' }, layout)
    },
    reset: () => p.reset(time),
  }
}
describe('playable lab geometry', () => {
  for (const instrument of ['tabla', 'drumkit'] as const) {
    it('taps every ' + instrument + ' pad, holds without repeats and lifts to repeat', () => {
      const h = harness(instrument)
      for (const l of h.layout.lines) {
        const x = (l.x0 + l.x1) / 2
        h.push(hand(1, x, 0.55))
        h.push(hand(1, x, 0.59))
        h.push(hand(1, x, 0.59))
        h.push(hand(1, x, 0.6))
        h.push(hand(1, x, 0.51))
        h.push(hand(1, x, 0.56))
        h.push(hand(1, x, 0.48))
      }
      expect(h.notes.map((n) => n.note)).toEqual(
        h.layout.lines.flatMap((l) => [l.resolvedNote, l.resolvedNote]),
      )
    })
    it('keeps simultaneous ' + instrument + ' strikes independent', () => {
      const h = harness(instrument)
      h.push(hand(1, 0.12, 0.55), hand(2, 0.89, 0.55))
      h.push(hand(2, 0.89, 0.59), hand(1, 0.12, 0.59))
      expect(h.notes).toHaveLength(2)
      expect(new Set(h.notes.map((n) => n.id)).size).toBe(2)
      expect(h.notes[0].time).toBe(h.notes[1].time)
    })
  }
  it('recognizes a tap even as the idle anchor expires', () => {
    const h = harness('tabla')
    for (let i = 0; i < 5; i++) h.push(hand(1, 0.12, 0.55))
    h.push(hand(1, 0.12, 0.59))
    expect(h.notes).toHaveLength(1)
  })
  it('does not play when a hand only moves sideways or appears on a pad', () => {
    const h = harness('tabla')
    h.push(hand(1, 0.12, 0.64))
    h.push(hand(1, 0.35, 0.64))
    h.push(hand(1, 0.6, 0.64))
    expect(h.notes).toEqual([])
  })
  it('strums all six strings both directions on a slow sweep even with swapped handedness', () => {
    const h = harness('guitar')
    for (let i = 0; i <= 28; i++) h.push(hand(1, 0.74, 0.26 + i * 0.018))
    for (let i = 28; i >= 0; i--) h.push(hand(1, 0.74, 0.26 + i * 0.018))
    const pitches = h.layout.lines.map((l) => l.resolvedNote)
    expect(h.notes.map((n) => n.note)).toEqual([...pitches, ...pitches.slice().reverse()])
  })
  it('emits all six in order when a fast sweep crosses multiple strings in one frame', () => {
    const h = harness('guitar')
    h.push(hand(1, 0.7, 0.2))
    h.push(hand(1, 0.7, 0.85))
    expect(h.notes.map((n) => n.note)).toEqual(h.layout.lines.map((l) => l.resolvedNote))
  })
  it('does not strum while moving only within the chord area', () => {
    const h = harness('guitar')
    h.push(hand(1, 0.2, 0.25))
    h.push(hand(1, 0.2, 0.8))
    expect(h.notes).toEqual([])
  })
  it('plucks and bends across wider frets, releases on loss or reset', () => {
    const h = harness('sitar')
    h.push(hand(1, 0.7, 0.5), hand(2, 0.2, 0.4))
    h.push(hand(1, 0.7, 0.65), hand(2, 0.2, 0.4))
    h.push(hand(1, 0.7, 0.65), hand(2, 0.4, 0.4))
    expect(h.notes).toHaveLength(1)
    expect(h.bends.at(-1)?.semitones).toBeGreaterThan(0)
    h.push()
    h.push()
    h.push()
    expect(h.offs.map((x) => x.id)).toEqual([h.notes[0].id])
    h.reset()
    expect(h.offs).toHaveLength(1)
  })
  it('plays theremin with any hand in the right area and controls volume independently', () => {
    const h = harness('theremin')
    h.push(hand(1, 0.7, 0.7))
    h.push(hand(1, 0.7, 0.3), hand(2, 0.2, 0.2))
    expect(h.notes).toHaveLength(1)
    expect(h.bends[1].semitones).toBeGreaterThan(h.bends[0].semitones)
    expect(h.controls.at(-1)?.value).toBeGreaterThan(0.8)
    h.push(hand(1, 0.7, 0.95))
    expect(h.offs).toHaveLength(1)
    h.reset()
    expect(h.offs).toHaveLength(1)
  })
  it('maps spatial roles without changing the original track identities', () => {
    const tracks = [hand(1, 0.2, 0.3), hand(2, 0.8, 0.3)]
    const f = spatialFrame({
      tracks,
      hands: tracks.map((t) => t.hand),
      time: 0,
      timeSource: 'captureTime',
    })
    expect(f.hands.map((h) => h.handedness)).toEqual(['Left', 'Right'])
    expect(tracks.map((t) => t.hand.handedness)).toEqual(['Left', 'Left'])
  })
})
it.each([4.05, 4.95])('holds exact fret 5 pitch at position %s', (pos) => {
  const h = harness('sitar')
  const fret = hand(1, 0.04 + (0.45 * pos) / 7, 0.4)
  h.push(fret, hand(2, 0.72, 0.5))
  h.push(fret, hand(2, 0.72, 0.65))
  h.push(fret, hand(2, 0.72, 0.65))
  expect(h.notes[0].note).toBe(62)
  expect(h.bends.at(-1)?.semitones).toBe(0)
  h.push(fret, hand(2, 0.3, 0.65))
  expect(h.offs).toEqual([{ id: h.notes[0].id, time: 0.16 }])
})
it('does not change volume when a pitch hand crosses to the left', () => {
  const h = harness('theremin')
  h.push(hand(1, 0.7, 0.5))
  h.push(hand(1, 0.3, 0.2))
  h.push(hand(1, 0.3, 0.2))
  expect(h.offs).toEqual([{ id: h.notes[0].id, time: 0.08 }])
  expect(h.controls.map((c) => c.value)).toEqual([0.8, 0.8, 0.8])
})
it('distinguishes open string from fret one', () => {
  const h = harness('sitar')
  h.push(hand(2, 0.7, 0.5))
  h.push(hand(2, 0.7, 0.65))
  h.push(hand(1, 0.06, 0.4), hand(2, 0.7, 0.5))
  expect(h.notes.map((n) => n.note)).toEqual([53, 55])
})
it('does not retrigger a held theremin when an occupied pitch area gets a new track ID', () => {
  const h = harness('theremin')
  const push = (time: number, ...tracks: TrackedHand[]) =>
    h.p.push(
      { time, tracks, hands: tracks.map((t) => t.hand), timeSource: 'captureTime' },
      h.layout,
    )
  push(0, hand(1, 0.73, 0.52))
  push(0.15, hand(2, 0.73, 0.51))
  push(0.2, hand(2, 0.73, 0.49))
  expect(h.notes).toHaveLength(1)
  expect(h.offs).toEqual([])
  push(0.32)
  expect(h.offs).toEqual([{ id: h.notes[0].id, time: 0.32 }])
  push(0.38, hand(3, 0.73, 0.49))
  expect(h.notes).toHaveLength(2)
})
