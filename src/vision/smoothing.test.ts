import { describe, expect, it } from 'vitest'

import type { HandFrame } from '../contracts/types'
import {
  ONE_EURO_BETA,
  ONE_EURO_D_CUTOFF_HZ,
  ONE_EURO_MIN_CUTOFF_HZ,
  OneEuroFilter,
  createHandSmoother,
} from './smoothing'

const alpha = (cutoff: number, elapsed: number) =>
  1 / (1 + 1 / (2 * Math.PI * cutoff * elapsed))

const frame = (time: number, x: number, y: number): HandFrame => ({
  time,
  timeSource: 'captureTime',
  hands: [
    {
      handedness: 'Right',
      score: 0.9,
      landmarks: Array.from({ length: 21 }, () => ({ x, y, z: -0.1 })),
    },
  ],
})

describe('OneEuroFilter', () => {
  it('matches the documented formula with an uneven sample interval', () => {
    const filter = new OneEuroFilter()
    expect(filter.filter(0, 0)).toBe(0)

    const elapsed = 0.1
    const derivative = 10
    const derivativeAlpha = alpha(ONE_EURO_D_CUTOFF_HZ, elapsed)
    const filteredDerivative = derivativeAlpha * derivative
    const cutoff = ONE_EURO_MIN_CUTOFF_HZ + ONE_EURO_BETA * filteredDerivative
    const expected = alpha(cutoff, elapsed)

    expect(filter.filter(1, elapsed)).toBeCloseTo(expected, 12)
    expect(filter.filter(1, elapsed)).toBeCloseTo(expected, 12)
  })

  it('resets to the next raw sample', () => {
    const filter = new OneEuroFilter()
    filter.filter(0, 0)
    filter.filter(1, 0.1)
    filter.reset()

    expect(filter.filter(0.25, 5)).toBe(0.25)
  })
})

describe('hand smoother', () => {
  it('filters x and y while preserving z and input data', () => {
    const smoother = createHandSmoother()
    const first = frame(0, 0.2, 0.3)
    const second = frame(0.05, 0.3, 0.4)
    const originalSecond = structuredClone(second)

    expect(smoother.push(first)).toEqual(first)
    const smoothed = smoother.push(second)

    expect(smoothed.hands[0].landmarks[0].x).toBeGreaterThan(0.2)
    expect(smoothed.hands[0].landmarks[0].x).toBeLessThan(0.3)
    expect(smoothed.hands[0].landmarks[0].y).toBeGreaterThan(0.3)
    expect(smoothed.hands[0].landmarks[0].y).toBeLessThan(0.4)
    expect(smoothed.hands[0].landmarks[0].z).toBe(-0.1)
    expect(second).toEqual(originalSecond)
  })
})
