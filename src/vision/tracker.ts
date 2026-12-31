import type { HandLandmarkerResult } from '@mediapipe/tasks-vision'

import { FRAME_LAG_MS } from '../contracts/constants'
import type { HandFrame, VisionStats } from '../contracts/types'
import { perfToAudio } from '../contracts/clock'
import { createHandIdentityTracker, type TrackedHand } from './hands'

type TimeSource = HandFrame['timeSource']

export interface VisionLandmarker {
  detectForVideo(
    video: HTMLVideoElement,
    timestamp: number,
  ): HandLandmarkerResult | Promise<HandLandmarkerResult>
  close(): void
}

export interface VisionTrackerOptions {
  video: HTMLVideoElement
  ctx: AudioContext
  landmarker: VisionLandmarker
  emitHandFrame(frame: HandFrame, tracks: TrackedHand[]): void
  emitVisionStats(stats: VisionStats): void
  onDetectionError?(error: unknown): void
  onRecordedFrame?(frame: HandFrame, metadata: VideoFrameCallbackMetadata): void
  now?: () => number
  yieldAfterDetection?: boolean
  continuousGapMs?: number
  predict?: boolean
}

function toHands(result: HandLandmarkerResult): HandFrame['hands'] {
  return result.landmarks.flatMap((landmarks, index) => {
    const category = result.handedness[index]?.[0]
    if (!category) return []

    return [
      {
        handedness: category.categoryName === 'Left' ? ('Right' as const) : ('Left' as const),
        landmarks: landmarks.map((landmark) => ({
          x: 1 - landmark.x,
          y: landmark.y,
          z: landmark.z,
        })),
        score: category.score,
      },
    ]
  })
}

export function startVisionTracker(options: VisionTrackerOptions): () => void {
  const now = options.now ?? (() => performance.now())
  const predict = options.predict ?? true
  let stopped = false
  let callbackId: number | undefined
  let timeSource: TimeSource | null = null
  let lastTimestampMs = Number.NEGATIVE_INFINITY
  let statsStartedAt = now()
  let callbackFrames = 0
  let skippedFrames = 0
  let processedFrames = 0
  let totalTrackingMs = 0
  const handIdentities = createHandIdentityTracker(options.continuousGapMs)
  let busy = false
  let resumeAfter = 0

  const emitStatsIfReady = (callbackNow: number) => {
    if (timeSource === null) return
    const statsElapsedMs = callbackNow - statsStartedAt
    if (statsElapsedMs < 1_000) return

    const visibleProcessedFrames = callbackFrames - skippedFrames
    options.emitVisionStats({
      fps: (visibleProcessedFrames * 1_000) / statsElapsedMs,
      trackMs: processedFrames === 0 ? 0 : totalTrackingMs / processedFrames,
      timeSource,
      predict,
    })
    statsStartedAt = callbackNow
    callbackFrames = 0
    skippedFrames = 0
    processedFrames = 0
    totalTrackingMs = 0
  }

  const onFrame: VideoFrameRequestCallback = async (callbackNow, metadata) => {
    if (stopped) return
    callbackId = options.video.requestVideoFrameCallback(onFrame)
    callbackFrames += 1
    if (busy || (options.yieldAfterDetection && now() < resumeAfter)) {
      skippedFrames++
      return
    }

    timeSource ??= metadata.captureTime !== undefined ? 'captureTime' : 'presentationTime'
    const rawTimestamp =
      timeSource === 'captureTime' ? metadata.captureTime : metadata.presentationTime
    if (rawTimestamp === undefined) {
      skippedFrames += 1
      emitStatsIfReady(callbackNow)
      return
    }

    const timestampMs = rawTimestamp - FRAME_LAG_MS[timeSource]
    if (timestampMs <= lastTimestampMs) {
      skippedFrames += 1
      emitStatsIfReady(callbackNow)
      return
    }
    lastTimestampMs = timestampMs

    const trackingStartedAt = now()
    let result: HandLandmarkerResult
    try {
      const detection = options.landmarker.detectForVideo(options.video, timestampMs)
      if (detection instanceof Promise) {
        busy = true
        result = await detection
        if (stopped) return
      } else result = detection
    } catch (error) {
      if (stopped) return
      if (!options.onDetectionError) throw error
      options.onDetectionError(error)
      return
    } finally {
      busy = false
    }
    const finished = now()
    const duration = finished - trackingStartedAt
    // Allow the main thread to paint and handle input after slow synchronous CPU inference.
    if (options.yieldAfterDetection && duration > 25) resumeAfter = finished + 6
    totalTrackingMs += duration
    processedFrames += 1

    const time = perfToAudio(options.ctx, timestampMs)
    const rawHands = toHands(result)
    const tracks = handIdentities.update(rawHands, time)
    const frame: HandFrame = {
      time,
      timeSource,
      hands: tracks.map((tracked) => tracked.hand),
    }
    options.emitHandFrame(frame, tracks)
    options.onRecordedFrame?.({ ...frame, hands: rawHands }, metadata)
    emitStatsIfReady(callbackNow)
  }

  callbackId = options.video.requestVideoFrameCallback(onFrame)

  return () => {
    if (stopped) return
    stopped = true
    if (callbackId !== undefined) options.video.cancelVideoFrameCallback(callbackId)
    options.landmarker.close()
  }
}
