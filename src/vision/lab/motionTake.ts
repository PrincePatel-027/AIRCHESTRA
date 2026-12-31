import { DEFAULT_KEY, DEFAULT_SCALE } from '../../contracts/constants'
import { createLandmarkRecorder, type LandmarkRecorder } from '../recorder'
import type { VisionTrackerOptions } from '../tracker'

type Note = { time: number; event: 'on' | 'off'; id: string; midi?: number }

// The record flag only exposes the control. Start from a fresh resting pose
// on an explicit click. Keep input coordinates in memory until Save or reset.
export function motionTake(
  button: HTMLButtonElement,
  video: HTMLVideoElement,
  recenter: () => void,
  settings: () => { effort: number; profile?: { y: number; z: number; travel: number } },
) {
  const enabled = new URLSearchParams(location.search).get('record') === 'keys'
  let take: LandmarkRecorder | undefined
  let start: number | undefined
  let ready = false
  const notes: Note[] = []
  function reset() {
    take = undefined
    start = undefined
    ready = false
    notes.length = 0
    button.textContent = 'Capture 10 s of hand motion'
  }
  function logNote(event: Note['event'], id: string, time: number, midi?: number) {
    if (take && !ready) notes.push({ time, event, id, midi })
  }
  function save() {
    if (!take || !ready || start === undefined) return
    // Preserve the recorder's V1 fields and raw HandFrames. Only the lab
    // adds diagnostics, from the same clock and window as the captured input.
    const from = start
    const events = notes.filter((n) => n.time >= from && n.time < from + 10)
    const hover = { ...settings(), events }
    const json = JSON.stringify({ ...take.toTake(), hover })
    const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }))
    const link = document.createElement('a')
    link.href = url
    link.download = 'airchestra-hover.take.json'
    link.click()
    URL.revokeObjectURL(url)
  }
  button.onclick = () => {
    if (!enabled || button.disabled) return
    if (take) {
      if (ready) save()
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
    button.textContent = 'Waiting for a hand · Cancel'
  }
  const record: VisionTrackerOptions['onRecordedFrame'] = (frame, metadata) => {
    if (!take || ready) return
    // Skip reaching for the button. Keep all losses once play has begun.
    if (start === undefined && frame.hands.length === 0) return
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
  return { enabled, reset, logNote, record: enabled ? record : undefined }
}
