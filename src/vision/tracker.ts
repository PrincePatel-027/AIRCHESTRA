import type { HandLandmarkerResult } from '@mediapipe/tasks-vision'

import { FRAME_LAG_MS } from '../contracts/constants'
import type { HandFrame, VisionStats } from '../contracts/types'
import { perfToAudio } from '../contracts/clock'
import { createHandIdentityTracker, type TrackedHand } from './hands'

// No live strike should be replayed when a stalled worker returns.
export const MAX_RESULT_AGE_MS = 250

type TimeSource = HandFrame['timeSource']

export interface VisionLandmarker {
  detectForVideo(video: HTMLVideoElement, timestamp: number): HandLandmarkerResult
  close(): void
}

export type Detection = Pick<HandLandmarkerResult, 'landmarks' | 'handedness'>
export type Complete = (result: Detection, ms: number) => void
export interface AsyncLandmarker {
  readonly label: string
  discard(): void
  submit(video: HTMLVideoElement, timestamp: number, complete: Complete): void
  close(): void
}

export interface VisionTrackerOptions {
  video: HTMLVideoElement
  ctx: AudioContext
  landmarker: VisionLandmarker | AsyncLandmarker
  emitHandFrame(frame: HandFrame, tracks: TrackedHand[]): void
  emitVisionStats(stats: VisionStats, detail: { cameraFps: number; backend: string }): void
  onTrackingGap?(): void
  onRecordedFrame?(frame: HandFrame, metadata: VideoFrameCallbackMetadata): void
  now?: () => number
  predict?: boolean
}

function toHands(result: Detection): HandFrame['hands'] {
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
  let lastUpdate: number | undefined
  let lastPresented: number | undefined
  let processedFrames = 0
  let totalTrackingMs = 0
  const handIdentities = createHandIdentityTracker()

  const stream = options.video.srcObject
  const track = stream && 'getVideoTracks' in stream ? stream.getVideoTracks()[0] : undefined
  const blocked = () =>
    (typeof document !== 'undefined' && document.hidden) ||
    track?.muted ||
    track?.readyState === 'ended'
  const invalidate = () => {
    lastUpdate = undefined
    handIdentities.reset()
    if ('discard' in options.landmarker) options.landmarker.discard()
  }
  const onVisibility = () => {
    invalidate()
    statsStartedAt = now()
    lastPresented = undefined
    callbackFrames = processedFrames = totalTrackingMs = 0
  }
  if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisibility)
  track?.addEventListener('mute', invalidate)
  track?.addEventListener('ended', invalidate)

  const emitStatsIfReady = (callbackNow: number) => {
    if (timeSource === null) return
    const statsElapsedMs = callbackNow - statsStartedAt
    if (statsElapsedMs < 1_000) return

    options.emitVisionStats(
      {
        fps: (processedFrames * 1_000) / statsElapsedMs,
        trackMs: processedFrames === 0 ? 0 : totalTrackingMs / processedFrames,
        timeSource,
        predict,
      },
      {
        cameraFps: (callbackFrames * 1000) / statsElapsedMs,
        backend: 'label' in options.landmarker ? options.landmarker.label : 'Direct',
      },
    )
    statsStartedAt = callbackNow
    callbackFrames = 0
    processedFrames = 0
    totalTrackingMs = 0
  }

  const onFrame: VideoFrameRequestCallback = (callbackNow, metadata) => {
    if (stopped) return
    callbackId = options.video.requestVideoFrameCallback(onFrame)
    if (blocked()) return
    if (lastUpdate !== undefined && callbackNow - lastUpdate > MAX_RESULT_AGE_MS) {
      invalidate()
      options.onTrackingGap?.()
    }
    callbackFrames +=
      lastPresented === undefined ? 1 : Math.max(1, metadata.presentedFrames - lastPresented)
    lastPresented = metadata.presentedFrames

    timeSource ??= metadata.captureTime !== undefined ? 'captureTime' : 'presentationTime'
    const rawTimestamp =
      timeSource === 'captureTime' ? metadata.captureTime : metadata.presentationTime
    if (rawTimestamp === undefined) {
      emitStatsIfReady(callbackNow)
      return
    }

    const timestampMs = rawTimestamp - FRAME_LAG_MS[timeSource]
    if (timestampMs <= lastTimestampMs) {
      emitStatsIfReady(callbackNow)
      return
    }
    lastTimestampMs = timestampMs

    const source = timeSource
    const time = perfToAudio(options.ctx, timestampMs)
    const complete: Complete = (result, ms) => {
      if (stopped || blocked()) return
      if ('submit' in options.landmarker) lastUpdate = now()
      totalTrackingMs += ms
      processedFrames++
      const rawHands = toHands(result)
      const tracks = handIdentities.update(rawHands, time)
      const frame: HandFrame = {
        time,
        timeSource: source,
        hands: tracks.map((tracked) => tracked.hand),
      }
      options.emitHandFrame(frame, tracks)
      options.onRecordedFrame?.({ ...frame, hands: rawHands }, metadata)
    }
    if ('submit' in options.landmarker)
      options.landmarker.submit(options.video, timestampMs, complete)
    else {
      const trackingStartedAt = now()
      const result = options.landmarker.detectForVideo(options.video, timestampMs)
      complete(result, now() - trackingStartedAt)
    }
    emitStatsIfReady(callbackNow)
  }

  callbackId = options.video.requestVideoFrameCallback(onFrame)

  return () => {
    if (stopped) return
    stopped = true
    if (callbackId !== undefined) options.video.cancelVideoFrameCallback(callbackId)
    if (typeof document !== 'undefined')
      document.removeEventListener('visibilitychange', onVisibility)
    track?.removeEventListener('mute', invalidate)
    track?.removeEventListener('ended', invalidate)
    options.landmarker.close()
  }
}
