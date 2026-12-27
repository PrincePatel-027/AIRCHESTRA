import { expect, it } from 'vitest'

import type { HandFrame } from '../../contracts/types'
import type { TrackedHand } from '../hands'
import { createTrackingReadout } from './tracking'

function tracked(id: number, handedness: 'Left' | 'Right'): TrackedHand {
  return {
    id,
    hand: {
      handedness,
      score: 0.95,
      landmarks: Array.from({ length: 21 }, () => ({ x: 0.5, y: 0.5, z: 0 })),
    },
  }
}

function push(
  readout: ReturnType<typeof createTrackingReadout>,
  time: number,
  tracks: TrackedHand[],
) {
  const frame: HandFrame = {
    time,
    timeSource: 'captureTime',
    hands: tracks.map(({ hand }) => hand),
  }
  return readout.push(frame, tracks)
}

it('counts a dropped hand frame and a later track reset inside five seconds', () => {
  const readout = createTrackingReadout()

  push(readout, 0, [tracked(1, 'Left'), tracked(2, 'Right')])
  const dropped = push(readout, 0.04, [tracked(1, 'Left')])
  push(readout, 0.16, [tracked(1, 'Left')])
  const reset = push(readout, 0.2, [tracked(1, 'Left'), tracked(3, 'Right')])

  expect(dropped).toMatchObject({
    hands: 1,
    ids: [1],
    right: { droppedFrames: 1, resets: 0 },
  })
  expect(reset).toMatchObject({
    hands: 2,
    ids: [1, 3],
    right: { id: 3, droppedFrames: 2, resets: 1 },
  })

  const pruned = push(readout, 5.21, [tracked(1, 'Left'), tracked(3, 'Right')])
  expect(pruned.right.droppedFrames).toBe(0)
  expect(pruned.right.resets).toBe(0)
})
