import { describe, expect, it } from 'vitest'

import { INSTRUMENTS } from '../contracts/instruments'
import type { HandFrame } from '../contracts/types'
import { createCrossingDetector } from './crossing'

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

const frame = (time: number, hands: HandFrame['hands']): HandFrame => ({
  time,
  timeSource: 'captureTime',
  hands,
})

describe('strike crossing detector', () => {
  it('emits one event at the hand-computed interpolated crossing time', () => {
    const detector = createCrossingDetector()

    expect(detector.push(frame(0, [hand('Right', 0.1, 0.7)]), INSTRUMENTS.tabla)).toEqual([])
    const events = detector.push(frame(0.1, [hand('Right', 0.1, 0.78)]), INSTRUMENTS.tabla)

    expect(events).toHaveLength(1)
    expect(events[0]).toMatchObject({
      handedness: 'Right',
      point: 8,
      direction: 'down',
      time: 0.05,
      x: 0.1,
      line: { id: 'ge', note: 63 },
    })
    expect(events[0].speed).toBeCloseTo(0.8, 12)
  })

  it('deduplicates overlapping hands reported under both labels', () => {
    const detector = createCrossingDetector()
    detector.push(
      frame(0, [hand('Left', 0.1, 0.7, 0.95), hand('Right', 0.102, 0.701, 0.8)]),
      INSTRUMENTS.tabla,
    )

    const events = detector.push(
      frame(0.1, [hand('Left', 0.1, 0.78, 0.95), hand('Right', 0.102, 0.781, 0.8)]),
      INSTRUMENTS.tabla,
    )

    expect(events).toHaveLength(1)
  })

  it('preserves crossing state when MediaPipe flips a hand label', () => {
    const detector = createCrossingDetector()
    detector.push(frame(0, [hand('Right', 0.1, 0.7)]), INSTRUMENTS.tabla)

    const events = detector.push(frame(0.1, [hand('Left', 0.1, 0.78)]), INSTRUMENTS.tabla)

    expect(events).toHaveLength(1)
    expect(events[0].handedness).toBe('Right')
    expect(events[0].time).toBeCloseTo(0.05, 12)
  })

  it('re-arms above the line before allowing a second downward crossing', () => {
    const detector = createCrossingDetector()
    const events = [
      ...detector.push(frame(0, [hand('Right', 0.1, 0.68)]), INSTRUMENTS.tabla),
      ...detector.push(frame(0.1, [hand('Right', 0.1, 0.78)]), INSTRUMENTS.tabla),
      ...detector.push(frame(0.2, [hand('Right', 0.1, 0.8)]), INSTRUMENTS.tabla),
      ...detector.push(frame(0.3, [hand('Right', 0.1, 0.68)]), INSTRUMENTS.tabla),
      ...detector.push(frame(0.4, [hand('Right', 0.1, 0.78)]), INSTRUMENTS.tabla),
    ]

    expect(events).toHaveLength(2)
    expect(events[0].time).toBeCloseTo(0.06, 12)
    expect(events[1].time).toBeCloseTo(0.36, 12)
  })

  it('emits nothing for a ghost that stops short or for slow idle jitter', () => {
    const ghost = createCrossingDetector()
    ghost.push(frame(0, [hand('Right', 0.1, 0.65)]), INSTRUMENTS.tabla)
    expect(ghost.push(frame(0.1, [hand('Right', 0.1, 0.73)]), INSTRUMENTS.tabla)).toEqual([])

    const idle = createCrossingDetector()
    idle.push(frame(0, [hand('Right', 0.1, 0.735)]), INSTRUMENTS.tabla)
    expect(idle.push(frame(1, [hand('Right', 0.1, 0.745)]), INSTRUMENTS.tabla)).toEqual([])
  })
})

it('accepts a gentle downward tap only with the practice threshold and rejects drift', () => {
  function run(minSpeed: number | undefined, speed: number) {
    const detector = createCrossingDetector(minSpeed)
    const instrument = INSTRUMENTS.keys
    const y = instrument.lines[0].y
    detector.push(frame(1, [hand('Right', 0.07, y - speed * 0.02)]), instrument)
    return detector.push(frame(1.04, [hand('Right', 0.07, y + speed * 0.02)]), instrument)
  }
  expect(run(undefined, 0.45)).toHaveLength(0)
  expect(run(0.3, 0.45)).toHaveLength(1)
  expect(run(0.3, 0.1)).toHaveLength(0)
})
