import { afterEach, describe, expect, it, vi } from 'vitest'

import { perfToAudio } from './clock'

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('perfToAudio', () => {
  it('converts a performance timestamp from the output timestamp', () => {
    const ctx = {
      currentTime: 4,
      getOutputTimestamp: () => ({ contextTime: 10, performanceTime: 2_000 }),
    } as unknown as AudioContext

    expect(perfToAudio(ctx, 2_250)).toBeCloseTo(10.25, 10)
  })

  it('uses the current audio and injected performance clocks for zero timestamps', () => {
    vi.stubGlobal('performance', { now: () => 1_000 })
    const ctx = {
      currentTime: 4,
      getOutputTimestamp: () => ({ contextTime: 0, performanceTime: 0 }),
    } as unknown as AudioContext

    expect(perfToAudio(ctx, 1_250)).toBeCloseTo(4.25, 10)
  })
})
