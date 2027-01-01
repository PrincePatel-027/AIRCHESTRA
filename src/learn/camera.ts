import { CAMERA_WIDTH, CAMERA_HEIGHT, TARGET_FPS } from '../contracts/constants'
import { INSTRUMENTS, degreeToMidi } from '../contracts/instruments'
import { noteName } from './practice'

type StartVision = (video: HTMLVideoElement, ctx: AudioContext) => () => void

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
  const zones = INSTRUMENTS.keys.lines.map((line) => {
    const key = document.createElement('span')
    const note = degreeToMidi('C', 'major', line.degree!)
    key.textContent = noteName(note)
    key.style.left = line.x0 * 100 + '%'
    key.style.width = (line.x1 - line.x0) * 100 + '%'
    key.style.top = line.y * 100 + '%'
    lanes.append(key)
    return { note, key }
  })
  let stream: MediaStream | undefined
  let stopVision: (() => void) | undefined
  let request = 0
  function stop() {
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
        ? 'Start above the gold key. Lift back up after each flick.'
        : 'Show your hand or use the screen keys.'
  }
  button.onclick = async () => {
    if (stream) {
      stop()
      return
    }
    const token = ++request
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
      stopVision = start(video, ctx)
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
