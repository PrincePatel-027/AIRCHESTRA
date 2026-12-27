import {
  CAMERA_HEIGHT,
  CAMERA_WIDTH,
  DEFAULT_KEY,
  DEFAULT_SCALE,
  SAMPLE_RATE,
  TARGET_FPS,
} from '../../contracts/constants'
import { createVisionEngine } from '../engine'
import { BAND_HALF_HEIGHT, TIPS, type FingerView } from '../gestures/keys'
import { createHandLandmarker } from '../index'
import { resolveInstrumentLayout } from '../layouts'
import { TRACK_RESET_MS } from '../hands'
import { startVisionTracker } from '../tracker'
import type { VisionFrame } from '../hands'

const get = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const video = document.querySelector('video')!
const canvas = document.querySelector('canvas')!
const g = canvas.getContext('2d')!
const button = get<HTMLButtonElement>('camera')
const keys = get('keys')
const height = get<HTMLInputElement>('height')
const travel = get<HTMLInputElement>('travel')
const status = get('status')
const layout = resolveInstrumentLayout('keys', DEFAULT_KEY, DEFAULT_SCALE, false)
const settings = { center: layout.lines[0].y, travel: Number(travel.value) / 1000 }
height.value = String(settings.center * 100)
const buttons = new Map<number, HTMLButtonElement>()
const voices = new Map<string, { tone: OscillatorNode; gain: GainNode; note: number }>()
const nameOf = (n: number) =>
  ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'][n % 12] +
  (Math.floor(n / 12) - 1)
let audio: AudioContext | undefined
let stream: MediaStream | undefined
let engine: ReturnType<typeof createVisionEngine> | undefined
let stopTracking: (() => void) | undefined
let count = 0
let next = 0
let session = 0

const save = get<HTMLButtonElement>('save')
const log: string[] = []
function logEvent(event: 'on' | 'off', id: string, time: number, note: number | undefined) {
  log.push([time.toFixed(6), event, id, note, settings.center, settings.travel].join(','))
  save.disabled = false
}
save.onclick = () => {
  const csv = ['audio_seconds,event,id,midi,center,travel', ...log].join('\n')
  const link = document.createElement('a')
  link.download = 'airchestra-keys.csv'
  link.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }))
  link.click()
  URL.revokeObjectURL(link.href)
}

function refresh() {
  const notes = new Set([...voices.values()].map((v) => v.note))
  for (const [note, key] of buttons) key.classList.toggle('pressed', notes.has(note))
  get('notes').textContent =
    [...notes]
      .sort((a, b) => a - b)
      .map(nameOf)
      .join(' ') || '—'
  get('count').textContent = String(count)
}
function unlock() {
  audio ??= new AudioContext({ sampleRate: SAMPLE_RATE, latencyHint: 'interactive' })
  void audio.resume().catch(() => {
    status.textContent = 'Audio paused. Click a key to resume.'
  })
  return audio
}
// Standalone diagnostic tones. No access to other lanes or their sample assets.
function play(id: string, note: number, velocity: number) {
  release(id)
  const ctx = audio!
  const tone = ctx.createOscillator(),
    gain = ctx.createGain()
  tone.type = 'triangle'
  tone.frequency.value = 440 * 2 ** ((note - 69) / 12)
  const t = ctx.currentTime
  gain.gain.setValueAtTime(0, t)
  gain.gain.linearRampToValueAtTime(0.065 * velocity, t + 0.008)
  tone.connect(gain).connect(ctx.destination)
  tone.onended = () => {
    tone.disconnect()
    gain.disconnect()
  }
  tone.start(t)
  voices.set(id, { tone, gain, note })
  refresh()
}
function release(id: string) {
  const voice = voices.get(id)
  if (!voice) return
  const t = voice.tone.context.currentTime
  voice.gain.gain.cancelAndHoldAtTime(t)
  voice.gain.gain.linearRampToValueAtTime(0, t + 0.035)
  voice.tone.stop(t + 0.04)
  voices.delete(id)
  refresh()
}
for (const line of layout.lines) {
  const key = document.createElement('button')
  const note = line.resolvedNote!
  key.textContent = nameOf(note)
  key.style.left = line.x0 * 100 + '%'
  key.style.width = (line.x1 - line.x0) * 100 + '%'
  key.onpointerdown = (e) => {
    key.setPointerCapture(e.pointerId)
    unlock()
    play('tap' + e.pointerId, note, 0.8)
  }
  key.onpointerup =
    key.onpointercancel =
    key.onlostpointercapture =
      (e) => release('tap' + e.pointerId)
  key.onkeydown = (e) => {
    if (!e.repeat && ['Enter', ' '].includes(e.key)) {
      unlock()
      play('key' + note, note, 0.8)
    }
  }
  key.onkeyup = key.onblur = () => release('key' + note)
  keys.append(key)
  buttons.set(note, key)
}
function calibrate() {
  engine?.reset()
  settings.center = Number(height.value) / 100
  settings.travel = Number(travel.value) / 1000
  get('distance').textContent = (settings.travel * 100).toFixed(1) + '%'
  keys.style.top = (settings.center - BAND_HALF_HEIGHT) * 100 + '%'
  keys.style.height = 2 * BAND_HALF_HEIGHT * 100 + '%'
}
height.oninput = travel.oninput = calibrate
calibrate()

function draw(frame: VisionFrame, view: FingerView[]) {
  const w = canvas.width,
    h = canvas.height
  g.clearRect(0, 0, w, h)
  get('hands').textContent = frame.hands.length + ' / 2'
  status.textContent = frame.hands.length
    ? 'Bend a finger inside the keyboard. Lift to release.'
    : 'Show both palms with fingers spread.'
  for (const { id, hand } of frame.tracks ?? []) {
    const p = hand.landmarks
    g.strokeStyle = '#0b2e29'
    g.lineWidth = 3
    g.beginPath()
    for (const tip of TIPS) {
      g.moveTo(p[0].x * w, p[0].y * h)
      for (let i = tip - 3; i <= tip; i++) g.lineTo(p[i].x * w, p[i].y * h)
    }
    g.stroke()
    for (const [i, point] of p.entries()) {
      const finger = view.find((f) => f.handId === id && f.point === i)
      g.fillStyle =
        finger?.state === 'down' ? '#ffbe65' : finger?.state === 'ready' ? '#80efc0' : '#fafafa'
      g.beginPath()
      g.arc(point.x * w, point.y * h, finger ? 10 : 4, 0, Math.PI * 2)
      g.fill()
      g.stroke()
    }
    const label = hand.handedness + ' #' + id + ' · ' + Math.round(hand.score * 100) + '% label'
    const x = Math.max(8, Math.min(w - 202, p[0].x * w - 75)),
      y = Math.max(28, Math.min(h - 12, p[0].y * h + 32))
    g.font = 'bold 17px system-ui'
    g.fillStyle = '#0c1d17'
    g.fillRect(x - 6, y - 20, g.measureText(label).width + 12, 28)
    g.fillStyle = '#fff'
    g.fillText(label, x, y)
  }
}
function stop() {
  session++
  stopTracking?.()
  stopTracking = undefined
  engine?.stop()
  engine = undefined
  stream?.getTracks().forEach((t) => t.stop())
  stream = undefined
  video.srcObject = null
  for (const id of voices.keys()) release(id)
  g.clearRect(0, 0, canvas.width, canvas.height)
  get('intro').hidden = false
  get('slow').hidden = true
  button.textContent = 'Start camera'
  status.textContent = 'Camera off. Click a key to check your sound.'
  get('hands').textContent = '0 / 2'
  get('fps').textContent = '—'
}
button.onclick = async () => {
  if (stream || button.textContent === 'Cancel') {
    stop()
    return
  }
  const token = ++session
  button.textContent = 'Cancel'
  status.textContent = 'Waiting for camera access…'
  try {
    const ctx = unlock()
    const camera = await navigator.mediaDevices.getUserMedia({
      video: { width: CAMERA_WIDTH, height: CAMERA_HEIGHT, frameRate: { ideal: TARGET_FPS } },
      audio: false,
    })
    if (token !== session) {
      camera.getTracks().forEach((t) => t.stop())
      return
    }
    stream = camera
    const track = camera.getVideoTracks()[0]
    track.onmute = () => {
      if (token === session) engine?.reset()
    }
    track.onended = () => {
      if (token === session) stop()
    }
    video.srcObject = camera
    await video.play()
    if (token !== session) return
    get('intro').hidden = true
    status.textContent = 'Loading hand tracking…'
    const model = await createHandLandmarker()
    if (token !== session) {
      model.close()
      return
    }
    const current = createVisionEngine({
      predict: false,
      experimentalKeys: settings,
      layoutResolver: { current: () => layout, stop: () => {} },
      now: () => ctx.currentTime,
      id: () => String(++next),
      emitNote: (e) => {
        logEvent('on', e.id, e.time, e.note)
        count++
        play(e.id, e.note, e.velocity)
      },
      emitOff: (e) => {
        logEvent('off', e.id, e.time, voices.get(e.id)?.note)
        release(e.id)
      },
      emitCancel: (e) => release(e.id),
      emitControl: () => {},
      emitBend: () => {},
      emitLog: () => {},
      onKeysFrame: draw,
    })
    engine = current
    count = 0
    log.length = 0
    save.disabled = true
    refresh()
    stopTracking = startVisionTracker({
      video,
      ctx,
      landmarker: model,
      predict: false,
      emitHandFrame: (frame, tracks) => current.push({ ...frame, tracks }),
      emitVisionStats: (stats) => {
        get('slow').hidden = stats.fps > 1000 / TRACK_RESET_MS
        get('fps').textContent = Math.round(stats.fps) + ' fps'
      },
    })
    button.textContent = 'Stop camera'
  } catch (error) {
    if (token !== session) return
    stop()
    status.textContent =
      error instanceof DOMException && error.name === 'NotAllowedError'
        ? 'Camera access denied. Allow it in your browser to try again.'
        : 'Camera or model unavailable. Check localhost and camera access.'
    console.error(error)
  }
}
window.addEventListener('pagehide', stop)
document.addEventListener('visibilitychange', () => {
  if (document.hidden) stop()
})
