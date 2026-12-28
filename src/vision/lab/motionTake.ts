import { DEFAULT_KEY, DEFAULT_SCALE } from '../../contracts/constants'
import { createLandmarkRecorder, type LandmarkRecorder } from '../recorder'
import type { VisionTrackerOptions } from '../tracker'

// The record flag only exposes the control. Start from a fresh resting pose
// on an explicit click. Keep input coordinates in memory until Save or reset.
export function motionTake(
  button: HTMLButtonElement,
  video: HTMLVideoElement,
  recenter: () => void,
) {
  const enabled = new URLSearchParams(location.search).get('record') === 'keys'
  let take: LandmarkRecorder | undefined
  let start: number | undefined
  let ready = false
  function reset() {
    take = undefined
    start = undefined
    ready = false
    button.textContent = 'Capture 10 s of hand motion'
  }
  button.onclick = () => {
    if (!enabled || button.disabled) return
    if (take) {
      if (ready) take.download('airchestra-hover.take.json')
      reset()
      return
    }
    recenter()
    const stream = video.srcObject
    if (!(stream instanceof MediaStream)) return
    const track = stream.getVideoTracks()[0]
    if (!track || track.readyState !== 'live') return
    take = createLandmarkRecorder({
      instrument: 'keys',
      key: DEFAULT_KEY,
      scale: DEFAULT_SCALE,
      userAgent: '',
      camera: {
        label: '',
        width: video.videoWidth,
        height: video.videoHeight,
        frameRate: track.getSettings().frameRate ?? 0,
      },
    })
    button.textContent = 'Waiting for a frame · Cancel'
  }
  const record: VisionTrackerOptions['onRecordedFrame'] = (frame, metadata) => {
    if (!take || ready) return
    start ??= frame.time
    const left = Math.ceil(10 - (frame.time - start))
    if (left <= 0) {
      ready = true
      button.textContent = 'Save motion (.json)'
      return
    }
    take.addFrame(frame, metadata)
    const label = 'Capturing · ' + left + ' s left · Cancel'
    if (button.textContent !== label) button.textContent = label
  }
  return { enabled, reset, record: enabled ? record : undefined }
}
