import { CAMERA_WIDTH, CAMERA_HEIGHT, TARGET_FPS } from '../contracts/constants'
import { cameraOctave, octave } from './keys'
import { noteName } from './practice'

type StartVision = (video: HTMLVideoElement, ctx: AudioContext, lines: typeof octave) => () => void

export function camera(
  start: StartVision,
  context: () => AudioContext,
  pause: () => void,
  reconnect: () => void,
  render: () => void,
) {
  const button = document.querySelector<HTMLButtonElement>('#camera')!
  const status = document.querySelector<HTMLElement>('#tracking')!
  const stage = document.querySelector<HTMLElement>('#stage')!
  const video = stage.querySelector('video')!
  const lanes = stage.querySelector<HTMLElement>('#lanes')!
  const reach = document.querySelector<HTMLSelectElement>('#reach')!
  const zones = octave.map((line) => {
    const key = document.createElement('span')
    const note = line.note
    key.textContent = noteName(note)

    lanes.append(key)
    return { note, key }
  })
  let stream: MediaStream | undefined
  let stopVision: (() => void) | undefined
  let request = 0
  function stop() {
    reach.disabled = false
    request++
    pause()
    stopVision?.()
    stopVision = undefined
    stream?.getTracks().forEach((t) => t.stop())
    stream = undefined
    video.srcObject = null
    stage.hidden = true
    render()
    button.textContent = 'Play by hand'
    button.disabled = false
    status.textContent = 'No mic · MediaPipe may send diagnostics'
  }
  function tracking(visible: boolean) {
    if (stream)
      status.textContent = visible
        ? 'Tap down across the gold edge, then lift your index finger.'
        : 'Show your hand or play with A S D F G H J K.'
  }
  button.onclick = async () => {
    if (stream) {
      stop()
      return
    }
    const token = ++request
    reach.disabled = true
    button.disabled = true
    status.textContent = 'Waiting for camera access…'
    try {
      const ctx = context()
      await ctx.resume()
      if (token !== request) return
      const media = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          width: { ideal: CAMERA_WIDTH },
          height: { ideal: CAMERA_HEIGHT },
          frameRate: { ideal: TARGET_FPS },
        },
      })
      if (token !== request) {
        media.getTracks().forEach((t) => t.stop())
        return
      }
      stream = media
      const track = media.getVideoTracks()[0]
      track.onended = () => {
        if (token === request) stop()
      }
      track.onmute = () => {
        if (token === request) pause()
      }
      video.srcObject = media
      await video.play()
      if (token !== request) return
      reconnect()
      stage.hidden = false
      render()
      const lines = cameraOctave(reach.value === 'short')
      lines.forEach((line, i) => {
        const { key } = zones[i]
        key.style.left = line.x0 * 100 + '%'
        key.style.width = (line.x1 - line.x0) * 100 + '%'
        key.style.top = line.y * 100 + '%'
      })
      stopVision = start(video, ctx, lines)
      tracking(false)
      button.disabled = false
      button.textContent = 'Stop camera'
    } catch {
      if (token === request) {
        stop()
        status.textContent = 'Camera unavailable. Try again or use the screen keys.'
      }
    }
  }
  window.addEventListener('pagehide', stop)
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) pause()
  })
  return {
    tracking,
    mark(target?: number) {
      for (const { note, key } of zones) key.classList.toggle('aim', note === target)
    },
  }
}
