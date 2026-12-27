import {
  CAMERA_HEIGHT,
  CAMERA_WIDTH,
  DEFAULT_KEY,
  DEFAULT_SCALE,
  SAMPLE_RATE,
  TARGET_FPS,
} from '../../contracts/constants'
import type { PlayableInstrumentId } from '../../contracts/types'
import { createVisionEngine } from '../engine'
import { measureRest } from './calibration'
import { createTrialMachine, INTENDED_TAPS } from './trial'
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
type LabInstrumentId = Extract<PlayableInstrumentId, 'keys' | 'tabla' | 'drumkit'>
const keysLayout = resolveInstrumentLayout('keys', DEFAULT_KEY, DEFAULT_SCALE, false)
let instrument: LabInstrumentId = 'keys'
let layout = keysLayout
const settings = { center: keysLayout.lines[0].y, travel: Number(travel.value) / 1000 }
height.value = String(settings.center * 100)
const buttons = new Map<number, HTMLButtonElement>()
const voices = new Map<string, { tone: OscillatorNode; gain: GainNode; note: number }>()
const strikeVoices = new Map<string, { tone: OscillatorNode; gain: GainNode; note: number }>()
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
const instrumentPicker = get<HTMLSelectElement>('instrument')
const fit = get<HTMLButtonElement>('fit')
const trial = get<HTMLButtonElement>('trial')
const target = get<HTMLSelectElement>('target')
const targetKind = get('target-kind')
const calibration = get('calibration')
const reportButton = get<HTMLButtonElement>('report')
const feedback = get('feedback')
let measuring: ReturnType<typeof measureRest> | undefined
// Counts come from the gesture events below, never from the CSV log.
const tapTrial = createTrialMachine(
  () => ({ ...settings }),
  () => instrument,
)
const audioNow = () => audio?.currentTime ?? 0

function targetName(note: number, selected: PlayableInstrumentId = instrument) {
  if (selected === 'keys') return nameOf(note)
  const selectedLayout =
    selected === instrument
      ? layout
      : resolveInstrumentLayout(selected, DEFAULT_KEY, DEFAULT_SCALE, false)
  return selectedLayout.lines.find((line) => line.resolvedNote === note)?.label ?? String(note)
}

function renderTrial(note?: string) {
  const view = tapTrial.view()
  const pending = view.phase === 'preparing' || view.phase === 'ready'
  const running = view.phase === 'running'
  trial.textContent = running ? 'Finish test' : pending ? 'Cancel test' : 'Start tap test'
  target.disabled = pending || running
  instrumentPicker.disabled = pending || running || measuring !== undefined
  reportButton.disabled = !tapTrial.report()
  if (note !== undefined) {
    get('result').textContent = note
    return
  }
  if (view.target === undefined) return
  const report = tapTrial.report()
  const selected = report && !pending && !running ? report.instrument : instrument
  const targetLabel = targetName(view.target, selected)
  if (pending)
    get('result').textContent =
      (view.phase === 'ready' ? 'Ready. ' : 'Preparing. ') +
      'Rest your hands, then tap ' +
      targetLabel +
      ' ' +
      INTENDED_TAPS +
      ' times and click Finish test.'
  else if (running)
    get('result').textContent = 'Recording ' + targetLabel + '. ' + tapTrial.summary() + '.'
  else if (view.phase === 'finished')
    get('result').textContent =
      tapTrial.summary() + ' on ' + targetLabel + '. Counts only, not accuracy or latency.'
  else if (view.phase === 'interrupted')
    get('result').textContent =
      'Test interrupted: ' + view.interrupted + '. ' + tapTrial.summary() + '. Not a finished run.'
}
trial.onclick = () => {
  const phase = tapTrial.phase()
  if (phase === 'running') {
    tapTrial.finish(audioNow())
    renderTrial()
    return
  }
  if (phase === 'preparing' || phase === 'ready') {
    tapTrial.interrupt('cancelled', audioNow())
    renderTrial('Test cancelled. Any saved report is unchanged.')
    return
  }
  engine?.reset()
  tapTrial.arm(Number(target.value))
  renderTrial()
}
reportButton.onclick = () => {
  const report = tapTrial.report()
  if (!report) return
  const link = document.createElement('a')
  link.download = 'airchestra-trial-' + report.trial + '.json'
  link.href = URL.createObjectURL(
    new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' }),
  )
  link.click()
  URL.revokeObjectURL(link.href)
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
  const notes = new Set([
    ...[...voices.values()].map((voice) => voice.note),
    ...[...strikeVoices.values()].map((voice) => voice.note),
  ])
  for (const [note, key] of buttons) key.classList.toggle('pressed', notes.has(note))
  get('notes').textContent =
    [...notes]
      .sort((a, b) => a - b)
      .map((note) => targetName(note))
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
function finishStrike(id: string, time: number) {
  const voice = strikeVoices.get(id)
  if (!voice) return
  strikeVoices.delete(id)
  voice.tone.onended = null
  voice.tone.disconnect()
  voice.gain.disconnect()
  logEvent('off', id, time, voice.note)
  if (tapTrial.noteOff({ id, time })) renderTrial()
  refresh()
}
function playStrike(
  id: string,
  selected: Extract<LabInstrumentId, 'tabla' | 'drumkit'>,
  note: number,
  velocity: number,
) {
  const ctx = audio!
  const tone = ctx.createOscillator()
  const gain = ctx.createGain()
  const start = ctx.currentTime
  const duration = selected === 'tabla' ? 0.16 : 0.11
  const end = start + duration
  tone.type = selected === 'tabla' ? 'triangle' : 'sine'
  tone.frequency.value = 440 * 2 ** ((note + (selected === 'drumkit' ? 24 : 0) - 69) / 12)
  gain.gain.setValueAtTime(0.0001, start)
  gain.gain.linearRampToValueAtTime(0.09 * velocity, start + 0.004)
  gain.gain.exponentialRampToValueAtTime(0.0001, end)
  tone.connect(gain).connect(ctx.destination)
  strikeVoices.set(id, { tone, gain, note })
  tone.onended = () => finishStrike(id, end)
  tone.start(start)
  tone.stop(end)
  refresh()
}
function stopStrike(id: string, time: number) {
  const voice = strikeVoices.get(id)
  if (!voice) return
  const now = voice.tone.context.currentTime
  voice.tone.onended = null
  voice.gain.gain.cancelAndHoldAtTime(now)
  voice.gain.gain.linearRampToValueAtTime(0, now + 0.02)
  voice.tone.stop(now + 0.025)
  finishStrike(id, time)
}
for (const line of keysLayout.lines) {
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
function populateTargets() {
  target.replaceChildren()
  for (const line of layout.lines) {
    if (line.resolvedNote === undefined) continue
    const option = document.createElement('option')
    option.value = String(line.resolvedNote)
    option.textContent = instrument === 'keys' ? nameOf(line.resolvedNote) : line.label
    target.append(option)
  }
  target.selectedIndex = Math.floor(target.options.length / 2)
  targetKind.textContent = instrument === 'keys' ? 'Target key' : 'Target pad'
}
function applyInstrument(selected: LabInstrumentId) {
  engine?.reset()
  for (const id of [...voices.keys()]) release(id)
  for (const id of [...strikeVoices.keys()]) stopStrike(id, audioNow())
  instrument = selected
  layout = resolveInstrumentLayout(selected, DEFAULT_KEY, DEFAULT_SCALE, false)
  instrumentPicker.value = selected
  keys.hidden = selected !== 'keys'
  calibration.hidden = selected !== 'keys'
  sound.disabled = selected !== 'keys'
  fit.disabled = !engine || selected !== 'keys'
  populateTargets()
  const intro = get('intro')
  const title = intro.querySelector('h1')
  const copy = intro.querySelector('p')
  if (title)
    title.textContent = selected === 'keys' ? 'Play with both hands' : 'Strike the visible pads'
  if (copy && selected === 'keys') {
    copy.replaceChildren(
      'Start the camera, then bend a finger down over a key.',
      document.createElement('br'),
      'Lift it to release. Try two fingers together.',
    )
  } else if (copy) {
    copy.textContent =
      'Move either index fingertip down through a labelled pad. Lift above it before striking again.'
  }
  if (!tapTrial.report() && tapTrial.phase() === 'idle')
    get('result').textContent =
      selected === 'keys'
        ? 'For a quick check, tap one key ten times, then finish the test.'
        : 'For a quick check, strike one target pad ten times, then finish the test.'
  if (engine)
    status.textContent =
      selected === 'keys'
        ? 'Bend a finger inside the keyboard. Lift to release.'
        : 'Move an index fingertip down through a visible pad.'
  drawHands(g, [], undefined, selected === 'keys' ? undefined : layout)
  refresh()
  renderTrial()
}
instrumentPicker.onchange = () => applyInstrument(instrumentPicker.value as LabInstrumentId)
applyInstrument('keys')
function finishFit(message: string) {
  measuring = undefined
  fit.textContent = 'Fit to hands'
  fit.disabled = !engine || instrument !== 'keys'
  trial.disabled = !engine
  feedback.textContent = message
  renderTrial()
}
fit.onclick = () => {
  if (measuring) {
    finishFit('Fit cancelled. Your settings are unchanged.')
    return
  }
  tapTrial.interrupt('fit started', audioNow())
  engine?.reset()
  measuring = measureRest()
  trial.disabled = true
  fit.textContent = 'Cancel fit'
  feedback.textContent = 'Keep your fingers still in playing position.'
  renderTrial()
}
get('restore').onclick = () => {
  height.value = String(keysLayout.lines[0].y * 100)
  travel.value = travel.defaultValue
  calibrate()
  finishFit('Original keyboard height and press distance restored.')
}
function calibrate() {
  tapTrial.interrupt('calibration changed', audioNow())
  renderTrial()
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

function observeTrial(frame: VisionFrame, pressed: boolean) {
  const phase = tapTrial.phase()
  if (phase !== 'preparing' && phase !== 'ready') return
  if (tapTrial.observe(frame.time, { hands: frame.hands.length, pressed }) === 'ready')
    tapTrial.start(frame.time, instrument === 'keys' ? voices.keys() : [])
  renderTrial()
}
function strikePressed(frame: VisionFrame) {
  return (frame.tracks ?? []).some(({ hand }) =>
    layout.points.some((pointIndex) => {
      const point = hand.landmarks[pointIndex]
      return layout.lines.some(
        (line) => point.x >= line.x0 && point.x < line.x1 && point.y >= line.y,
      )
    }),
  )
}
function drawKeys(frame: VisionFrame, view: FingerView[]) {
  get('hands').textContent = frame.hands.length + ' / 2'
  status.textContent = frame.hands.length
    ? 'Bend a finger inside the keyboard. Lift to release.'
    : 'Show both palms with fingers spread.'
  observeTrial(
    frame,
    view.some((finger) => finger.state === 'down'),
  )
  drawHands(g, frame.tracks ?? [], view)
}
function drawStrike(frame: VisionFrame) {
  get('hands').textContent = frame.hands.length + ' / 2'
  status.textContent = frame.hands.length
    ? 'Move an index fingertip down through a visible pad.'
    : 'Show one or both index fingers.'
  observeTrial(frame, strikePressed(frame))
  drawHands(g, frame.tracks ?? [], undefined, layout)
}
function stop(reason = 'camera stopped') {
  tapTrial.interrupt(reason, audioNow())
  renderTrial()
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
  for (const id of [...voices.keys()]) release(id)
  for (const id of [...strikeVoices.keys()]) stopStrike(id, audioNow())
  drawHands(g, [], undefined, instrument === 'keys' ? undefined : layout)
  get('intro').hidden = false
  get('slow').hidden = true
  button.textContent = 'Start camera'
  status.textContent =
    instrument === 'keys'
      ? 'Camera off. Click a key to check your sound.'
      : 'Camera off. Start it to strike the visible pads.'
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
      if (token === session) stop('camera lost')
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
        if (e.instrument === 'tabla' || e.instrument === 'drumkit')
          playStrike(e.id, e.instrument, e.note, e.velocity)
        else play(e.id, e.note, e.velocity)
        if (tapTrial.noteOn({ id: e.id, note: e.note, time: e.time })) renderTrial()
      },
      emitOff: (e) => {
        logEvent('off', e.id, e.time, voices.get(e.id)?.note)
        release(e.id)
        if (tapTrial.noteOff({ id: e.id, time: e.time })) renderTrial()
      },
      emitCancel: (e) => {
        release(e.id)
        stopStrike(e.id, e.time)
      },
      emitControl: () => {},
      emitBend: () => {},
      emitLog: () => {},
      onKeysFrame: drawKeys,
    })
    engine = current
    trial.disabled = false
    fit.disabled = instrument !== 'keys'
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
          const trackedFrame = { ...frame, tracks }
          current.push(trackedFrame)
          if (instrument !== 'keys') drawStrike(trackedFrame)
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
window.addEventListener('pagehide', () => stop('page hidden'))
document.addEventListener('visibilitychange', () => {
  if (document.hidden) stop('page hidden')
})
