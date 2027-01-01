export { expired as handTrackExpired } from './hands'
import { createLiveLandmarker } from './live'
export { createHandLandmarker } from './landmarker'
import { DEFAULT_KEY, DEFAULT_SCALE, ENABLED_INSTRUMENTS } from '../contracts/constants'
import { bus } from '../contracts/bus'
import { resolveInstrumentLayout } from './layouts'
import { INSTRUMENTS, type Line } from '../contracts/instruments'
import type { PlayableInstrumentId } from '../contracts/types'
import { createLandmarkRecorder } from './recorder'
import { createVisionEngine } from './engine'
import { startVisionTracker } from './tracker'

import { attachPreview, offerKeysLab } from './lab/preview'

if (import.meta.env.DEV && !import.meta.env.TEST && typeof document !== 'undefined') {
  const root = document.getElementById('app')
  if (root && !new URLSearchParams(location.search).has('bench')) offerKeysLab(root)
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

export function startVision(
  video: HTMLVideoElement,
  ctx: AudioContext,
  lessonLines?: readonly Line[],
): () => void {
  const params = new URLSearchParams(window.location.search)
  const hands = lessonLines && params.get('hands') === '1' ? 1 : 2
  const preview =
    import.meta.env.DEV && !params.has('bench') ? attachPreview(video, hands) : undefined
  if (!video.requestVideoFrameCallback || !video.cancelVideoFrameCallback) {
    console.error('Video frame callbacks are unavailable; hand tracking is disabled')
    preview?.fail('Tracking requires a desktop browser with video frame callbacks.')
    return () => preview?.stop()
  }

  const polyKeys = !lessonLines && import.meta.env.DEV && params.get('polykeys') === '1'
  const predict = !polyKeys && params.get('predict') !== '0'
  let nextNoteId = 1
  const lesson = lessonLines && {
    ...resolveInstrumentLayout('keys', 'C', 'major', false),
    lines: lessonLines.map((line) => ({ ...line, resolvedNote: line.note })),
  }
  const engine = createVisionEngine({
    ...(lesson ? { layoutResolver: { current: () => lesson, stop() {} }, practiceKeys: true } : {}),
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
  const track =
    video.srcObject instanceof MediaStream ? video.srcObject.getVideoTracks()[0] : undefined
  const onVisibility = () => {
    if (document.hidden) engine.reset()
  }
  document.addEventListener('visibilitychange', onVisibility)
  track?.addEventListener('mute', engine.reset)
  track?.addEventListener('ended', engine.reset)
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
  const fail = (error: unknown) => {
    if (!stopped) preview?.fail('Hand model failed to load. Restart npm run dev and reload.')
    console.error('Hand tracking could not load', error)
  }
  void createLiveLandmarker(fail, hands)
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
        onTrackingGap() {
          engine.reset()
          preview?.draw([])
          preview?.fail('Waiting for fresh frames…')
        },
        emitHandFrame: (frame, tracks) => {
          if (document.hidden || track?.muted || track?.readyState === 'ended') return
          preview?.draw(tracks)
          bus.emit('hand:frame', frame)
          engine.push({ ...frame, tracks })
        },
        emitVisionStats: (stats, detail) => {
          preview?.performance(detail.cameraFps, stats.fps, detail.backend)
          bus.emit('vision:stats', stats)
        },
        onRecordedFrame: recorder
          ? (frame, metadata) => recorder.addFrame(frame, metadata)
          : undefined,
      })
    })
    .catch(fail)

  return () => {
    if (stopped) return
    stopped = true
    document.removeEventListener('visibilitychange', onVisibility)
    track?.removeEventListener('mute', engine.reset)
    track?.removeEventListener('ended', engine.reset)
    stopTracker?.()
    preview?.stop()
    engine.stop()
    downloadButton?.remove()
  }
}
