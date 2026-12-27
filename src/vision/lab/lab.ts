import {
  CAMERA_HEIGHT,
  CAMERA_WIDTH,
  DEFAULT_KEY,
  DEFAULT_SCALE,
  SAMPLE_RATE,
  TARGET_FPS,
} from '../../contracts/constants'
import { createVisionEngine } from '../engine'
import { measureRest } from './calibration'
import { drawHands } from './overlay'
import { BAND_HALF_HEIGHT, type FingerView } from '../gestures/keys'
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

const sound = get<HTMLSelectElement>('sound')
const fit = get<HTMLButtonElement>('fit')
const trial = get<HTMLButtonElement>('trial')
const feedback = get('feedback')
let measuring: ReturnType<typeof measureRest> | undefined
let testStart: number | undefined
function endTrial() {
  if (testStart === undefined) return
  const hits = log
    .slice(testStart)
    .map((row) => row.split(','))
    .filter((row) => row[1] === 'on')
  const pitches = new Set(hits.map((row) => nameOf(Number(row[3]))))
  get('result').textContent =
    hits.length +
    (hits.length === 1 ? ' note start across ' : ' note starts across ') +
    pitches.size +
    (pitches.size === 1 ? ' key. ' : ' keys. ') +
    'Aim for 10 starts on one key.' +
    (hits.length ? ' Detected ' + [...pitches].join(', ') + '.' : '')
  testStart = undefined
  trial.textContent = 'Start tap test'
}
trial.onclick = () => {
  if (testStart !== undefined) {
    endTrial()
    return
  }
  engine?.reset()
  testStart = log.length
  trial.textContent = 'Finish test'
  get('result').textContent = 'Tap the same key ten times with one finger, then click Finish test.'
}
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
  const piano = sound.value === 'piano'
  if (piano) {
    // One oscillator per voice. A velocity-dependent attack loses high harmonics as it decays.
    tone.setPeriodicWave(
      ctx.createPeriodicWave(
        new Float32Array(9),
        new Float32Array([0, 1, 0.5, 0.24, 0.14, 0.09, 0.055, 0.04, 0.02]),
      ),
    )
  } else tone.type = 'triangle'
  tone.frequency.value = 440 * 2 ** ((note - 69) / 12)
  const t = ctx.currentTime
  gain.gain.setValueAtTime(0, t)
  gain.gain.linearRampToValueAtTime(0.065 * velocity, t + (piano ? 0.003 : 0.008))
  if (piano) {
    const filter = ctx.createBiquadFilter()
    filter.type = 'lowpass'
    filter.frequency.setValueAtTime(2600 + velocity * 5600, t)
    filter.frequency.exponentialRampToValueAtTime(1350, t + 0.38)
    gain.gain.exponentialRampToValueAtTime(0.018 * velocity, t + 0.28)
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 4)
    tone.connect(filter).connect(gain)
  } else tone.connect(gain)
  gain.connect(ctx.destination)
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
function finishFit(message: string) {
  measuring = undefined
  fit.textContent = 'Fit to hands'
  trial.disabled = !engine
  feedback.textContent = message
}
fit.onclick = () => {
  if (measuring) {
    finishFit('Fit cancelled. Your settings are unchanged.')
    return
  }
  endTrial()
  engine?.reset()
  measuring = measureRest()
  trial.disabled = true
  fit.textContent = 'Cancel fit'
  feedback.textContent = 'Keep your fingers still in playing position.'
}
get('restore').onclick = () => {
  height.value = String(layout.lines[0].y * 100)
  travel.value = travel.defaultValue
  calibrate()
  finishFit('Original keyboard height and press distance restored.')
}
function calibrate() {
  endTrial()
  if (measuring) finishFit('Using manual settings.')
  get('level').textContent = height.value + '%'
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
  get('hands').textContent = frame.hands.length + ' / 2'
  status.textContent = frame.hands.length
    ? 'Bend a finger inside the keyboard. Lift to release.'
    : 'Show both palms with fingers spread.'
  drawHands(g, frame.tracks ?? [], view)
}
function stop() {
  endTrial()
  session++
  stopTracking?.()
  stopTracking = undefined
  engine?.stop()
  engine = undefined
  if (measuring) finishFit('Fit interrupted. Your settings are unchanged.')
  trial.disabled = fit.disabled = true
  get('timing').textContent = '—'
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
    fit.disabled = trial.disabled = false
    count = 0
    log.length = 0
    save.disabled = true
    refresh()
    stopTracking = startVisionTracker({
      video,
      ctx,
      landmarker: model,
      predict: false,
      emitHandFrame: (frame, tracks) => {
        if (!measuring) {
          current.push({ ...frame, tracks })
          return
        }
        drawHands(g, tracks)
        get('hands').textContent = tracks.length + ' / 2'
        status.textContent = 'Fitting keyboard · notes paused'
        const reading = measuring(frame.time, tracks)
        feedback.textContent = reading.message
        if (!reading.done) return
        finishFit(reading.message)
        if (reading.center !== undefined && reading.travel !== undefined) {
          height.value = String(reading.center)
          travel.value = String(reading.travel)
          calibrate()
        }
      },
      emitVisionStats: (stats) => {
        get('timing').textContent = stats.trackMs.toFixed(1) + ' ms'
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
