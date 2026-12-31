import { FRAME_LAG_MS } from '../contracts/constants'
import type { HandFrame, Key, PlayableInstrumentId, Scale } from '../contracts/types'

export interface LandmarkTakeV1 {
  format: 'airchestra-landmark-take'
  version: 1
  recordedAt: string
  userAgent: string
  camera: { label: string; width: number; height: number; frameRate: number }
  frameLagMs: { captureTime: number; presentationTime: number }
  instrument: PlayableInstrumentId
  key: Key
  scale: Scale
  frames: {
    hand: HandFrame
    captureTime?: number
    presentationTime: number
    presentedFrames: number
  }[]
}

export interface LandmarkRecorderOptions {
  instrument: PlayableInstrumentId
  key: Key
  scale: Scale
  camera: LandmarkTakeV1['camera']
  recordedAt?: string
  userAgent?: string
}

export interface LandmarkRecorder {
  addFrame(frame: HandFrame, metadata: VideoFrameCallbackMetadata): void
  toTake(): LandmarkTakeV1
  toJson(): string
  download(filename?: string): void
}

const round = (value: number, decimals: number) => {
  const factor = 10 ** decimals
  return Math.round(value * factor) / factor
}

function roundFrame(frame: HandFrame): HandFrame {
  return {
    ...frame,
    hands: frame.hands.map((hand) => ({
      ...hand,
      landmarks: hand.landmarks.map((landmark) => ({
        x: round(landmark.x, 4),
        y: round(landmark.y, 4),
        z: round(landmark.z, 3),
      })),
    })),
  }
}

export function createLandmarkRecorder(options: LandmarkRecorderOptions): LandmarkRecorder {
  const frames: LandmarkTakeV1['frames'] = []
  const recordedAt = options.recordedAt ?? new Date().toISOString()
  const userAgent =
    options.userAgent ?? (typeof navigator === 'undefined' ? 'unknown' : navigator.userAgent)

  const toTake = (): LandmarkTakeV1 => ({
    format: 'airchestra-landmark-take',
    version: 1,
    recordedAt,
    userAgent,
    camera: { ...options.camera },
    frameLagMs: { ...FRAME_LAG_MS },
    instrument: options.instrument,
    key: options.key,
    scale: options.scale,
    frames: frames.map((frame) => ({ ...frame })),
  })

  return {
    addFrame(frame, metadata) {
      frames.push({
        hand: roundFrame(frame),
        ...(metadata.captureTime === undefined ? {} : { captureTime: metadata.captureTime }),
        presentationTime: metadata.presentationTime,
        presentedFrames: metadata.presentedFrames,
      })
    },
    toTake,
    toJson: () => JSON.stringify(toTake(), null, 2),
    download(filename = `${options.instrument}-${recordedAt.replaceAll(':', '-')}.take.json`) {
      const url = URL.createObjectURL(new Blob([JSON.stringify(toTake(), null, 2)], { type: 'application/json' }))
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = filename
      anchor.click()
      URL.revokeObjectURL(url)
    },
  }
}
