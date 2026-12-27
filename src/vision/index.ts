import {
  FilesetResolver,
  HandLandmarker,
  type HandLandmarkerOptions,
} from '@mediapipe/tasks-vision'

import { DEFAULT_KEY, DEFAULT_SCALE, ENABLED_INSTRUMENTS } from '../contracts/constants'
import { bus } from '../contracts/bus'
import { INSTRUMENTS } from '../contracts/instruments'
import type { PlayableInstrumentId } from '../contracts/types'
import { createLandmarkRecorder } from './recorder'
import { createVisionEngine } from './engine'
import { startVisionTracker } from './tracker'

import { attachPreview, offerKeysLab } from './lab/preview'

if (import.meta.env.DEV && !import.meta.env.TEST && typeof document !== 'undefined') {
  const root = document.getElementById('app')
  if (root && !new URLSearchParams(location.search).has('bench')) offerKeysLab(root)
}

const modelAssetPath = '/models/hand_landmarker.task'
const wasmPath = '/mediapipe/wasm'

const options = (delegate: 'GPU' | 'CPU'): HandLandmarkerOptions => ({
  baseOptions: { modelAssetPath, delegate },
  runningMode: 'VIDEO',
  numHands: 2,
})

export async function createHandLandmarker(): Promise<HandLandmarker> {
  const fileset = await FilesetResolver.forVisionTasks(wasmPath, false)
  try {
    return await HandLandmarker.createFromOptions(fileset, options('GPU'))
  } catch (error) {
    console.error('HandLandmarker GPU delegate failed; retrying on CPU', error)
    return HandLandmarker.createFromOptions(fileset, options('CPU'))
  }
}

function recordInstrument(params: URLSearchParams): PlayableInstrumentId | undefined {
  if (!params.has('record')) return undefined
  const requested = params.get('record')
  if (!requested) return ENABLED_INSTRUMENTS[0]
  if (requested in INSTRUMENTS) return requested as PlayableInstrumentId
  console.error(`Unknown record instrument: ${requested}`)
  return undefined
}

function cameraDetails(video: HTMLVideoElement) {
  const stream = video.srcObject instanceof MediaStream ? video.srcObject : undefined
  const track = stream?.getVideoTracks()[0]
  const settings = track?.getSettings()
  return {
    label: track?.label ?? '',
    width: settings?.width ?? video.videoWidth,
    height: settings?.height ?? video.videoHeight,
    frameRate: settings?.frameRate ?? 0,
  }
}

export function startVision(video: HTMLVideoElement, ctx: AudioContext): () => void {
  const preview =
    import.meta.env.DEV && !new URLSearchParams(window.location.search).has('bench')
      ? attachPreview(video)
      : undefined
  if (!video.requestVideoFrameCallback || !video.cancelVideoFrameCallback) {
    console.error('Video frame callbacks are unavailable; hand tracking is disabled')
    preview?.fail('Tracking requires a desktop browser with video frame callbacks.')
    return () => preview?.stop()
  }

  const params = new URLSearchParams(window.location.search)
  const polyKeys = params.get('polykeys') === '1'
  const predict = !polyKeys && params.get('predict') !== '0'
  let nextNoteId = 1
  const engine = createVisionEngine({
    predict,
    experimentalKeys: polyKeys ? {} : undefined,
    now: () => ctx.currentTime,
    id: () => `vision-${nextNoteId++}`,
    emitNote: (event) => bus.emit('note:on', event),
    emitOff: (event) => bus.emit('note:off', event),
    emitBend: (event) => bus.emit('note:bend', event),
    emitControl: (event) => bus.emit('control', event),
    emitCancel: (event) => bus.emit('note:cancel', event),
    emitLog: (log) => bus.emit('hit:log', log),
  })
  if (polyKeys) bus.emit('instrument:select', { instrument: 'keys' })
  const instrument = recordInstrument(params)
  const recorder = instrument
    ? createLandmarkRecorder({
        instrument,
        key: DEFAULT_KEY,
        scale: DEFAULT_SCALE,
        camera: cameraDetails(video),
      })
    : undefined
  const downloadButton = recorder ? document.createElement('button') : undefined
  if (downloadButton && recorder) {
    downloadButton.type = 'button'
    downloadButton.dataset.landmarkDownload = ''
    downloadButton.textContent = 'Download landmark take'
    downloadButton.addEventListener('click', () => recorder.download())
    ;(video.parentElement ?? document.body).append(downloadButton)
  }

  let stopped = false
  let stopTracker: (() => void) | undefined
  void createHandLandmarker()
    .then((landmarker) => {
      if (stopped) {
        landmarker.close()
        return
      }
      stopTracker = startVisionTracker({
        video,
        ctx,
        landmarker,
        predict,
        emitHandFrame: (frame, tracks) => {
          preview?.draw(tracks)
          bus.emit('hand:frame', frame)
          engine.push({ ...frame, tracks })
        },
        emitVisionStats: (stats) => bus.emit('vision:stats', stats),
        onRecordedFrame: recorder
          ? (frame, metadata) => recorder.addFrame(frame, metadata)
          : undefined,
      })
    })
    .catch((error) => {
      if (!stopped) preview?.fail('Hand model failed to load. Restart npm run dev and reload.')
      console.error('Hand tracking could not load', error)
    })

  return () => {
    if (stopped) return
    stopped = true
    stopTracker?.()
    preview?.stop()
    engine.stop()
    downloadButton?.remove()
  }
}
