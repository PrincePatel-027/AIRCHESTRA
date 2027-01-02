import { describe, expect, it } from 'vitest'

import type { Track, TrackNote } from '../contracts/types'
import { quantizeNotes, quantizeOffset } from './quantize'

// 120 bpm: a sixteenth is g = 60 / 120 / 4 = 0.125 s. The loop is 2 bars of 4/4 = 4.0 s.
const BPM = 120
const LOOP = 4

describe('quantizeOffset', () => {
  it('snaps 0.3 to the nearest sixteenth, 0.25, by the given strength', () => {
    // 0.3 / 0.125 = 2.4, which rounds to 2, so the grid point is 2 x 0.125 = 0.25 (0.05 earlier).
    expect(quantizeOffset(0.3, 0, BPM, LOOP)).toBe(0.3) // strength 0 is the recorded offset
    expect(quantizeOffset(0.3, 0.5, BPM, LOOP)).toBeCloseTo(0.275, 12) // 0.3 + 0.5 x (0.25 - 0.3)
    expect(quantizeOffset(0.3, 1, BPM, LOOP)).toBeCloseTo(0.25, 12)
  })

  it('snaps 0.07 up to the sixteenth after it', () => {
    // 0.07 / 0.125 = 0.56, which rounds to 1, so the grid point is 0.125 (0.055 later).
    expect(quantizeOffset(0.07, 0.5, BPM, LOOP)).toBeCloseTo(0.0975, 12) // 0.07 + 0.5 x 0.055
    expect(quantizeOffset(0.07, 1, BPM, LOOP)).toBeCloseTo(0.125, 12)
  })

  it('wraps a note just before the loop end to 0 at full strength', () => {
    // 3.99 / 0.125 = 31.92, which rounds to 32, so the grid point is 4.0 = loopDuration; 4.0 mod 4 = 0.
    expect(quantizeOffset(3.99, 1, BPM, LOOP)).toBe(0)
    // Half strength: 3.99 + 0.5 x (4.0 - 3.99) = 3.995, still inside the loop.
    expect(quantizeOffset(3.99, 0.5, BPM, LOOP)).toBeCloseTo(3.995, 12)
  })

  it('leaves a note already on the grid where it is', () => {
    expect(quantizeOffset(1.5, 1, BPM, LOOP)).toBe(1.5) // 1.5 / 0.125 = 12
    expect(quantizeOffset(0, 1, BPM, LOOP)).toBe(0)
  })

  it('computes the grid from the tempo: 96 bpm gives a 0.15625 s sixteenth', () => {
    // g = 60 / 96 / 4 = 0.15625. 0.2 / g = 1.28, which rounds to 1, so the grid point is 0.15625.
    expect(quantizeOffset(0.2, 1, 96, 5)).toBeCloseTo(0.15625, 12)
  })
})

describe('quantizeNotes', () => {
  const recorded = (id: string, recordedOffset: number, extra: Partial<TrackNote> = {}) => ({
    id,
    note: 60,
    velocity: 0.5,
    offset: recordedOffset,
    recordedOffset,
    ...extra,
  })
  const track = (notes: TrackNote[], quantize = 0): Track => ({
    id: 't1',
    name: 'keys',
    instrument: 'keys',
    notes,
    quantize,
    muted: false,
    volume: 1,
  })

  it('stores the strength and moves only offset, from recordedOffset', () => {
    const before = track([recorded('a', 0.3, { duration: 0.2 }), recorded('b', 0.07)])

    const half = quantizeNotes(before, 0.5, BPM, LOOP)

    expect(half.quantize).toBe(0.5)
    expect(half.notes[0]?.offset).toBeCloseTo(0.275, 12)
    expect(half.notes[1]?.offset).toBeCloseTo(0.0975, 12)
    expect(half.notes.map((n) => n.recordedOffset)).toEqual([0.3, 0.07])
    expect(half.notes[0]?.duration).toBe(0.2)
    expect(before.quantize).toBe(0) // the input track is untouched
    expect(before.notes[0]?.offset).toBe(0.3)
  })

  it('starts from recordedOffset every time: full strength, then back to exactly 0', () => {
    const start = track([recorded('a', 0.3), recorded('b', 3.99)])

    const full = quantizeNotes(start, 1, BPM, LOOP)
    const again = quantizeNotes(full, 1, BPM, LOOP) // not quantized twice
    const none = quantizeNotes(again, 0, BPM, LOOP)

    expect(full.notes.map((n) => n.offset)).toEqual([0.25, 0])
    expect(again.notes.map((n) => n.offset)).toEqual([0.25, 0])
    expect(none.notes.map((n) => n.offset)).toEqual([0.3, 3.99]) // exact raw, bit for bit
    expect(none.quantize).toBe(0)
  })

  it('rejects a strength outside 0-1', () => {
    const t = track([recorded('a', 0.3)])

    expect(() => quantizeNotes(t, 1.1, BPM, LOOP)).toThrow(RangeError)
    expect(() => quantizeNotes(t, -0.1, BPM, LOOP)).toThrow(RangeError)
    expect(() => quantizeNotes(t, Number.NaN, BPM, LOOP)).toThrow(RangeError)
  })
})
