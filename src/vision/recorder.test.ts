import { describe, expect, it } from 'vitest'

import type { HandFrame } from '../contracts/types'
import { createLandmarkRecorder, type LandmarkTakeV1 } from './recorder'

const frame: HandFrame = {
  time: 4.25,
  timeSource: 'captureTime',
  hands: [
    {
      handedness: 'Right',
      score: 0.95,
      landmarks: [{ x: 0.123456, y: 0.654321, z: -0.12345 }],
    },
  ],
}

function metadata(captureTime?: number): VideoFrameCallbackMetadata {
  return {
    captureTime,
    presentationTime: 1_250,
    expectedDisplayTime: 1_260,
    mediaTime: 1.25,
    presentedFrames: 42,
    width: 640,
    height: 480,
  } as VideoFrameCallbackMetadata
}

describe('landmark recorder', () => {
  it('serializes the documented take shape with raw frame metadata', () => {
    const recorder = createLandmarkRecorder({
      instrument: 'tabla',
      key: 'C',
      scale: 'major',
      recordedAt: '2026-12-25T12:00:00.000Z',
      userAgent: 'Airchestra test browser',
      camera: { label: 'Test camera', width: 640, height: 480, frameRate: 60 },
    })

    recorder.addFrame(frame, metadata(1_200))
    recorder.addFrame({ ...frame, timeSource: 'presentationTime' }, metadata())
    const take = JSON.parse(recorder.toJson()) as LandmarkTakeV1

    expect(take).toMatchObject({
      format: 'airchestra-landmark-take',
      version: 1,
      recordedAt: '2026-12-25T12:00:00.000Z',
      userAgent: 'Airchestra test browser',
      camera: { label: 'Test camera', width: 640, height: 480, frameRate: 60 },
      frameLagMs: { captureTime: 0, presentationTime: 0 },
      instrument: 'tabla',
      key: 'C',
      scale: 'major',
    })
    expect(take.frames).toHaveLength(2)
    expect(take.frames[0]).toMatchObject({
      captureTime: 1_200,
      presentationTime: 1_250,
      presentedFrames: 42,
      hand: {
        time: 4.25,
        timeSource: 'captureTime',
        hands: [
          {
            handedness: 'Right',
            score: 0.95,
            landmarks: [{ x: 0.1235, y: 0.6543, z: -0.123 }],
          },
        ],
      },
    })
    expect(take.frames[1]).not.toHaveProperty('captureTime')
    expect(take.frames[1]).toMatchObject({
      presentationTime: 1_250,
      presentedFrames: 42,
      hand: { timeSource: 'presentationTime' },
    })
  })
})
