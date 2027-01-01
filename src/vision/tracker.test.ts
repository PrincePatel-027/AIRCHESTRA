import type { HandLandmarkerResult } from '@mediapipe/tasks-vision'
import { describe, expect, it, vi } from 'vitest'

import type { HandFrame, VisionStats } from '../contracts/types'
import { startVisionTracker, type VisionLandmarker } from './tracker'

class FakeVideoFrames {
  readonly callbacks = new Map<number, VideoFrameRequestCallback>()
  readonly cancelled: number[] = []
  private nextId = 1

  requestVideoFrameCallback(callback: VideoFrameRequestCallback): number {
    const id = this.nextId
    this.nextId += 1
    this.callbacks.set(id, callback)
    return id
  }

  cancelVideoFrameCallback(id: number): void {
    this.cancelled.push(id)
    this.callbacks.delete(id)
  }

  fire(now: number, metadata: VideoFrameCallbackMetadata): void {
    const entry = this.callbacks.entries().next().value as
      [number, VideoFrameRequestCallback] | undefined
    if (!entry) return
    this.callbacks.delete(entry[0])
    entry[1](now, metadata)
  }
}

function metadata(
  presentationTime: number,
  options: { captureTime?: number; presentedFrames?: number } = {},
): VideoFrameCallbackMetadata {
  return {
    presentationTime,
    expectedDisplayTime: presentationTime + 10,
    mediaTime: presentationTime / 1_000,
    presentedFrames: options.presentedFrames ?? 1,
    width: 640,
    height: 480,
    captureTime: options.captureTime,
  } as VideoFrameCallbackMetadata
}

function result(handedness: 'Left' | 'Right' = 'Left'): HandLandmarkerResult {
  const landmarks = Array.from({ length: 21 }, (_, index) => ({
    x: 0.25 + index / 100,
    y: 0.5,
    z: -0.125,
    visibility: 1,
  }))
  const category = { categoryName: handedness, score: 0.9, index: 0, displayName: '' }
  return {
    landmarks: [landmarks],
    worldLandmarks: [],
    handedness: [[category]],
    handednesses: [[category]],
  }
}

function audioContext(): AudioContext {
  return {
    currentTime: 0,
    baseLatency: 0,
    getOutputTimestamp: () => ({ contextTime: 10, performanceTime: 1_000 }),
  } as unknown as AudioContext
}

function landmarker(output = result()) {
  return {
    detectForVideo: vi.fn(() => output),
    close: vi.fn(),
  } satisfies VisionLandmarker
}

describe('startVisionTracker', () => {
  it('uses captureTime, mirrors landmarks, swaps handedness and emits the contracted frame', () => {
    const fakeVideo = new FakeVideoFrames()
    const video = fakeVideo as unknown as HTMLVideoElement
    const fakeLandmarker = landmarker()
    const frames: HandFrame[] = []
    let clock = 0
    const stop = startVisionTracker({
      video,
      ctx: audioContext(),
      landmarker: fakeLandmarker,
      emitHandFrame: (frame) => frames.push(frame),
      emitVisionStats: () => undefined,
      now: () => clock++,
    })

    fakeVideo.fire(100, metadata(1_250, { captureTime: 1_200, presentedFrames: 7 }))

    expect(fakeLandmarker.detectForVideo).toHaveBeenCalledWith(video, 1_200)
    expect(frames).toHaveLength(1)
    expect(frames[0]).toMatchObject({
      time: 10.2,
      timeSource: 'captureTime',
      hands: [{ handedness: 'Right', score: 0.9 }],
    })
    expect(frames[0].hands[0].landmarks).toHaveLength(21)
    expect(frames[0].hands[0].landmarks[0]).toEqual({ x: 0.75, y: 0.5, z: -0.125 })

    stop()
  })

  it('falls back to presentationTime once and skips non-increasing timestamps', () => {
    const fakeVideo = new FakeVideoFrames()
    const video = fakeVideo as unknown as HTMLVideoElement
    const fakeLandmarker = landmarker()
    const frames: HandFrame[] = []
    let clock = 0
    const stop = startVisionTracker({
      video,
      ctx: audioContext(),
      landmarker: fakeLandmarker,
      emitHandFrame: (frame) => frames.push(frame),
      emitVisionStats: () => undefined,
      now: () => clock++,
    })

    fakeVideo.fire(100, metadata(1_300))
    fakeVideo.fire(200, metadata(1_350, { captureTime: 1_400 }))
    fakeVideo.fire(300, metadata(1_340, { captureTime: 1_500 }))

    expect(fakeLandmarker.detectForVideo).toHaveBeenNthCalledWith(1, video, 1_300)
    expect(fakeLandmarker.detectForVideo).toHaveBeenNthCalledWith(2, video, 1_350)
    expect(fakeLandmarker.detectForVideo).toHaveBeenCalledTimes(2)
    expect(frames.map((frame) => frame.timeSource)).toEqual([
      'presentationTime',
      'presentationTime',
    ])

    stop()
  })

  it('skips a later frame missing the chosen source and exposes the skip through processed FPS', () => {
    const fakeVideo = new FakeVideoFrames()
    const fakeLandmarker = landmarker()
    const stats: VisionStats[] = []
    let clock = 0
    const stop = startVisionTracker({
      video: fakeVideo as unknown as HTMLVideoElement,
      ctx: audioContext(),
      landmarker: fakeLandmarker,
      emitHandFrame: () => undefined,
      emitVisionStats: (value) => stats.push(value),
      now: () => clock++,
    })

    fakeVideo.fire(100, metadata(1_200, { captureTime: 1_150 }))
    fakeVideo.fire(1_100, metadata(1_300))

    expect(fakeLandmarker.detectForVideo).toHaveBeenCalledTimes(1)
    expect(stats).toHaveLength(1)
    expect(stats[0].timeSource).toBe('captureTime')
    expect(stats[0].fps).toBeCloseTo(1_000 / 1_100, 10)
    expect(Number.isFinite(stats[0].fps)).toBe(true)
    expect(Number.isFinite(stats[0].trackMs)).toBe(true)

    stop()
  })

  it('emits contracted vision stats once a one-second frame window closes', () => {
    const fakeVideo = new FakeVideoFrames()
    const fakeLandmarker = landmarker()
    const stats: VisionStats[] = []
    let clock = 0
    const stop = startVisionTracker({
      video: fakeVideo as unknown as HTMLVideoElement,
      ctx: audioContext(),
      landmarker: fakeLandmarker,
      emitHandFrame: () => undefined,
      emitVisionStats: (value) => stats.push(value),
      now: () => clock++,
      predict: false,
    })

    fakeVideo.fire(100, metadata(1_200, { captureTime: 1_150 }))
    fakeVideo.fire(1_100, metadata(1_300, { captureTime: 1_250 }))

    expect(stats).toHaveLength(1)
    expect(stats[0]).toMatchObject({
      timeSource: 'captureTime',
      predict: false,
      trackMs: 1,
    })
    expect(stats[0].fps).toBeCloseTo(2_000 / 1_100, 10)

    stop()
  })

  it('cancels the pending video callback and closes the landmarker once', () => {
    const fakeVideo = new FakeVideoFrames()
    const fakeLandmarker = landmarker()
    const stop = startVisionTracker({
      video: fakeVideo as unknown as HTMLVideoElement,
      ctx: audioContext(),
      landmarker: fakeLandmarker,
      emitHandFrame: () => undefined,
      emitVisionStats: () => undefined,
    })

    expect(fakeVideo.callbacks.size).toBe(1)
    stop()
    stop()

    expect(fakeVideo.callbacks.size).toBe(0)
    expect(fakeVideo.cancelled).toHaveLength(1)
    expect(fakeLandmarker.close).toHaveBeenCalledTimes(1)
  })
})
it('keeps mirrored raw detections for opt-in replay while live gestures receive one track', () => {
  const fake = new FakeVideoFrames(),
    data = result()
  data.landmarks.push(data.landmarks[0])
  data.handedness.push(result('Right').handedness[0])
  const live: HandFrame[] = [],
    recorded: HandFrame[] = []
  const stop = startVisionTracker({
    video: fake as unknown as HTMLVideoElement,
    ctx: audioContext(),
    landmarker: landmarker(data),
    emitVisionStats: () => {},
    emitHandFrame: (f) => live.push(f),
    onRecordedFrame: (f) => recorded.push(f),
  })
  fake.fire(100, metadata(1200))
  expect(live[0].hands).toHaveLength(1)
  expect(recorded[0].hands.map((h) => h.handedness)).toEqual(['Right', 'Left'])
  expect(recorded[0].hands[1].landmarks[0].x).toBe(0.75)
  stop()
})

it('reports completed detections separately from presented video frames and preserves capture time', () => {
  const video = new FakeVideoFrames()
  const gap = vi.fn()
  const finish: ((output: HandLandmarkerResult, ms: number) => void)[] = []
  const stats = vi.fn(),
    emit = vi.fn(),
    record = vi.fn()
  const stop = startVisionTracker({
    video: video as unknown as HTMLVideoElement,
    ctx: audioContext(),
    landmarker: {
      label: 'CPU',
      submit: (_video, _ts, done) => finish.push(done),
      discard: vi.fn(),
      close: vi.fn(),
    },
    emitHandFrame: emit,
    emitVisionStats: stats,
    onRecordedFrame: record,
    onTrackingGap: gap,
    now: () => 0,
  })
  const initial = metadata(1300, { captureTime: 1200, presentedFrames: 9 })
  video.fire(100, initial)
  video.fire(200, metadata(1400, { captureTime: 1300, presentedFrames: 10 }))
  finish[0](result(), 48)
  video.fire(1000, metadata(2200, { captureTime: 2100, presentedFrames: 38 }))
  expect(stats).toHaveBeenCalledWith(expect.objectContaining({ fps: 1, trackMs: 48 }), {
    cameraFps: 30,
    backend: 'CPU',
  })
  expect(gap).toHaveBeenCalledOnce()
  expect(record).toHaveBeenCalledWith(
    expect.objectContaining({ time: 10.2, timeSource: 'captureTime' }),
    initial,
  )
  stop()
  finish[1](result(), 50)
  expect(emit).toHaveBeenCalledOnce()
})
