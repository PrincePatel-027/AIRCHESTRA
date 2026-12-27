import { describe, expect, it } from 'vitest'

import type { HandFrame } from '../contracts/types'
import { createHandIdentityTracker } from './hands'

const hand = (
  handedness: 'Left' | 'Right',
  x: number,
  y: number,
  score = 0.9,
): HandFrame['hands'][number] => ({
  handedness,
  score,
  landmarks: Array.from({ length: 21 }, () => ({ x, y, z: 0 })),
})

describe('hand identity tracking', () => {
  it('collapses overlapping duplicate detections under opposite labels', () => {
    const tracker = createHandIdentityTracker()

    const tracked = tracker.update([
      hand('Left', 0.25, 0.4, 0.95),
      hand('Right', 0.252, 0.402, 0.8),
    ])

    expect(tracked).toHaveLength(1)
    expect(tracked[0].hand.handedness).toBe('Left')
    expect(tracked[0].hand.score).toBe(0.95)
  })

  it('keeps distinct nearby hands on opposite sides of a tabla pad boundary', () => {
    const tracker = createHandIdentityTracker()

    const tracked = tracker.update([hand('Left', 0.647, 0.66), hand('Right', 0.653, 0.66)], 0)

    expect(tracked).toHaveLength(2)
  })

  it('keeps one physical identity and stable handedness through a label flip', () => {
    const tracker = createHandIdentityTracker()
    const first = tracker.update([hand('Right', 0.7, 0.3)])
    const flipped = tracker.update([hand('Left', 0.71, 0.35)])

    expect(flipped).toHaveLength(1)
    expect(flipped[0].id).toBe(first[0].id)
    expect(flipped[0].hand.handedness).toBe('Right')
  })
})
