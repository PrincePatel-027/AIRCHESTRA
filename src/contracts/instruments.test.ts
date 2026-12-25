import { describe, expect, it } from 'vitest'

import {
  INSTRUMENTS,
  SCALE_INTERVALS,
  degreeToMidi,
  mirrorInstrument,
  snapToScale,
} from './instruments'
import type { Scale } from './types'

const expectedScaleIntervals: Readonly<Record<Scale, readonly number[]>> = {
  major: [0, 2, 4, 5, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10],
  bhairav: [0, 1, 4, 5, 7, 8, 11],
  yaman: [0, 2, 4, 6, 7, 9, 11],
  kafi: [0, 2, 3, 5, 7, 9, 10],
}

const expectedScaleMidi: Readonly<Record<Scale, readonly number[]>> = {
  major: [60, 62, 64, 65, 67, 69, 71],
  minor: [60, 62, 63, 65, 67, 68, 70],
  bhairav: [60, 61, 64, 65, 67, 68, 71],
  yaman: [60, 62, 64, 66, 67, 69, 71],
  kafi: [60, 62, 63, 65, 67, 69, 70],
}

describe('degreeToMidi', () => {
  it('matches the documented C major degrees 0 through 14', () => {
    const expected = [60, 62, 64, 65, 67, 69, 71, 72, 74, 76, 77, 79, 81, 83, 84]

    expect(expected.map((_, degree) => degreeToMidi('C', 'major', degree))).toEqual(expected)
  })

  it('matches every documented scale interval table', () => {
    for (const scale of Object.keys(expectedScaleIntervals) as Scale[]) {
      expect(SCALE_INTERVALS[scale]).toEqual(expectedScaleIntervals[scale])
      expect(expectedScaleMidi[scale].map((_, degree) => degreeToMidi('C', scale, degree))).toEqual(
        expectedScaleMidi[scale],
      )
    }
  })
})

describe('snapToScale', () => {
  it.each([
    ['major', 64.2, 64],
    ['minor', 63.2, 63],
    ['bhairav', 61.2, 61],
    ['yaman', 66.2, 66],
    ['kafi', 70.2, 70],
  ] as const)('snaps to a documented %s scale note', (scale, pitch, expected) => {
    expect(snapToScale(pitch, 'C', scale)).toBe(expected)
  })

  it.each([
    ['major', 61, 60],
    ['minor', 61, 60],
    ['bhairav', 60.5, 60],
    ['yaman', 65, 64],
    ['kafi', 61, 60],
  ] as const)('chooses the lower %s scale note on a tie', (scale, pitch, expected) => {
    expect(snapToScale(pitch, 'C', scale)).toBe(expected)
  })
})

describe('mirrorInstrument', () => {
  it('returns strike instruments unchanged', () => {
    expect(mirrorInstrument(INSTRUMENTS.tabla)).toBe(INSTRUMENTS.tabla)
    expect(mirrorInstrument(INSTRUMENTS.drumkit)).toBe(INSTRUMENTS.drumkit)
    expect(mirrorInstrument(INSTRUMENTS.keys)).toBe(INSTRUMENTS.keys)
  })

  it('swaps and mirrors the guitar hands and geometry', () => {
    const mirrored = mirrorInstrument(INSTRUMENTS.guitar)

    expect(mirrored.lineHand).toBe('Left')
    expect(mirrored.lines[0]).toMatchObject({ id: 's6', label: '6', chordTone: 0, y: 0.4 })
    expect(mirrored.lines[0].x0).toBeCloseTo(0.06, 10)
    expect(mirrored.lines[0].x1).toBeCloseTo(0.5, 10)
    expect(mirrored.rects[0]).toMatchObject({
      id: 'chord1',
      label: '1',
      degree: 0,
      y0: 0.2,
      y1: 0.35,
    })
    expect(mirrored.rects[0].x0).toBeCloseTo(0.64, 10)
    expect(mirrored.rects[0].x1).toBeCloseTo(0.94, 10)
    expect(mirrored.samples).toBe(INSTRUMENTS.guitar.samples)
  })

  it('swaps and mirrors the sitar hands and geometry', () => {
    const mirrored = mirrorInstrument(INSTRUMENTS.sitar)

    expect(mirrored.lineHand).toBe('Left')
    expect(mirrored.lines[0]).toMatchObject({ id: 'pluck', label: 'pluck', y: 0.6 })
    expect(mirrored.lines[0].x0).toBeCloseTo(0.06, 10)
    expect(mirrored.lines[0].x1).toBeCloseTo(0.38, 10)
    expect(mirrored.rects[0]).toMatchObject({
      id: 'fret',
      label: 'fret',
      y0: 0.3,
      y1: 0.5,
    })
    expect(mirrored.rects[0].x0).toBeCloseTo(0.44, 10)
    expect(mirrored.rects[0].x1).toBeCloseTo(0.94, 10)
  })

  it('swaps and mirrors the theremin hands and geometry', () => {
    const mirrored = mirrorInstrument(INSTRUMENTS.theremin)

    expect(mirrored.lineHand).toBe('Left')
    expect(mirrored.rects[0]).toMatchObject({
      id: 'pitch',
      label: 'pitch',
      y0: 0.1,
      y1: 0.9,
    })
    expect(mirrored.rects[0].x0).toBeCloseTo(0.04, 10)
    expect(mirrored.rects[0].x1).toBeCloseTo(0.5, 10)
    expect(mirrored.rects[1]).toMatchObject({
      id: 'volume',
      label: 'volume',
      y0: 0.1,
      y1: 0.9,
    })
    expect(mirrored.rects[1].x0).toBeCloseTo(0.5, 10)
    expect(mirrored.rects[1].x1).toBeCloseTo(0.96, 10)
  })
})
