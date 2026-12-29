import { airKeys } from './air'
import { airPanel } from './airPanel'
import { palmKeys, type Aim } from './palm'
import { contactKeys } from './contact'
import { flatCamera, flatTaps } from './flat'
import { openCamera, cpuLoader } from './startup'
import { cpuDetector, directDetector } from './detector'
import { quickCheck } from './quick'
import { DEFAULT_KEY, DEFAULT_SCALE, SAMPLE_RATE } from '../../contracts/constants'
import { createPlayable, playableLayout, spatialFrame, fretNote, FRET_COUNT } from './playable'
import type { VisionEngineOptions } from '../engine'
import { degreeToMidi } from '../../contracts/instruments'
import type { ControlChange, PitchBend, PlayableInstrumentId } from '../../contracts/types'
import { createVisionEngine } from '../engine'
import {
  clampHorizontal,
  clampCenter,
  measurePalm,
  measureRest,
  fittedWidth,
  resizeKeys,
} from './calibration'
import { createTrialMachine, INTENDED_TAPS, type TrialCounts } from './trial'
import { createLabChecks } from './checks'
import { createTrackingReadout, type TrackingReadout } from './tracking'
import { drawBand } from './band'
import { contact as playingPoint, type Contact } from './technique'
import { stickCamera } from './sticks'
import { drawHands } from './overlay'
import { KEY_FRAME_GAP_MS, BAND_HALF_HEIGHT, croppedHand, type FingerView } from '../gestures/keys'
import { resolveInstrumentLayout } from '../layouts'
import { TRACK_RESET_MS } from '../hands'
import { monitorSession } from './session'
import type { VisionFrame } from '../hands'

const get = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const video = document.querySelector('video')!
const canvas = document.querySelector('canvas')!
const g = canvas.getContext('2d')!
const button = get<HTMLButtonElement>('camera')
const source = get<HTMLSelectElement>('source')
let cameraListVersion = 0
async function listCameras() {
  const version = ++cameraListVersion
  try {
    const inputs = (await navigator.mediaDevices.enumerateDevices()).filter(
      (d) => d.kind === 'videoinput' && d.deviceId,
    )
    if (version !== cameraListVersion) return
    const selected = source.value
    source.replaceChildren(
      new Option('Browser default', ''),
      ...inputs.map((d, i) => new Option(d.label || 'Camera ' + (i + 1), d.deviceId)),
    )
    if (inputs.some((d) => d.deviceId === selected)) source.value = selected
    get('source-label').hidden = inputs.length < 2 && !source.value
  } catch {
    // Enumeration is optional. The default camera can still work.
  }
}
void listCameras()
navigator.mediaDevices?.addEventListener?.('devicechange', listCameras)
source.onchange = () => {
  if (stream || button.textContent === 'Cancel') stop('camera changed')
  status.textContent = 'Camera selected. Click Start camera.'
}
const keys = get('keys')
const keyHeight = get<HTMLInputElement>('key-height')
const posture = get<HTMLSelectElement>('posture')
const height = get<HTMLInputElement>('height')
const travel = get<HTMLInputElement>('travel')
const status = get('status')
type LabInstrumentId = PlayableInstrumentId
const horizontal = get<HTMLInputElement>('horizontal')
const tipsOnly = get<HTMLInputElement>('tips-only')
const widthControl = get<HTMLInputElement>('width')
const originalKeys = resolveInstrumentLayout('keys', DEFAULT_KEY, DEFAULT_SCALE, false)
let keysLayout = originalKeys
let instrument: LabInstrumentId = 'keys'
let layout = keysLayout
const settings = {
  pianoMotion: true,
  tabletop: false,
  tipsOnly: false,
  halfHeight: BAND_HALF_HEIGHT,
  center: keysLayout.lines[0].y,
  travel: Number(travel.value) / 1000,
}
height.value = String(settings.center * 100)
const buttons = new Map<number, HTMLButtonElement>()
const voices = new Map<string, { tone: OscillatorNode; gain: GainNode; note: number }>()
const strikeVoices = new Map<
  string,
  { tone: OscillatorNode; gain: GainNode; note: number; cleanup?: () => void }
>()
const sustainedVoices = new Map<
  string,
  { tone: OscillatorNode; gain: GainNode; note: number; instrument: 'sitar' | 'theremin' }
>()
let thereminVolume = 0.8
const nameOf = (n: number) =>
  ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'][n % 12] +
  (Math.floor(n / 12) - 1)
let audio: AudioContext | undefined
let stream: MediaStream | undefined
let engine: ReturnType<typeof createVisionEngine> | undefined
let playable: ReturnType<typeof createPlayable> | undefined
let taps: ReturnType<typeof flatTaps> | undefined
let contact: ReturnType<typeof contactKeys> | undefined
const curl = get<HTMLInputElement>('curl')
const isAir = () => instrument === 'keys' && posture.value === 'air'
let air: ReturnType<typeof airKeys> | undefined
const panel = airPanel(get, buttons, () => audioNow(), nameOf, video)
const isPalm = () => instrument === 'keys' && posture.value === 'palm'
let palm: ReturnType<typeof palmKeys> | undefined
const isRest = () => instrument === 'keys' && posture.value === 'desk'
const isFlat = () => instrument === 'keys' && posture.value === 'flat'
function clearTaps() {
  panel.reset()
  palm?.reset(audioNow())
  get('ready').textContent = '—'
  contact?.reset(audioNow())
  taps?.reset(audioNow())
  for (const key of buttons.values()) key.classList.remove('raised')
}
const resetGestures = () => {
  clearTaps()
  engine?.reset()
  playable?.reset(audioNow())
}
let tracking: ReturnType<typeof monitorSession> | undefined
const restartTracking = get<HTMLButtonElement>('restart-tracking')
restartTracking.onclick = () => tracking?.restart()

let count = 0
let next = 0
let session = 0

const sound = get<HTMLSelectElement>('sound')
const sticks = get<HTMLSelectElement>('sticks')
const markers = stickCamera(video)
const realSticks = () => instrument === 'drumkit' && sticks.value === 'color'
let missedColor = false
const instrumentPicker = get<HTMLSelectElement>('instrument')
const fit = get<HTMLButtonElement>('fit')
const trial = get<HTMLButtonElement>('trial')
const quick = get<HTMLButtonElement>('quick')
const advanced = get<HTMLDetailsElement>('advanced')
const guide = get('guide')
const skip = get('skip')
const confirmStep = get('confirm')
let check: ReturnType<typeof quickCheck> | undefined
let hint = ''
function renderQuick() {
  const view = check?.view()
  if (view?.done) check = undefined
  const active = !!check
  advanced.hidden = active
  get('tips-label').hidden =
    active ||
    instrument !== 'keys' ||
    !settings.tabletop ||
    isFlat() ||
    isRest() ||
    isPalm() ||
    isAir()
  panel.lock(active || trial.disabled)
  posture.hidden = active || instrument !== 'keys'
  fit.hidden = active || instrument !== 'keys'
  if (active || instrument !== 'keys') feedback.hidden = true
  skip.hidden = !active
  confirmStep.hidden = !active || !view?.manual
  quick.textContent = active ? 'Stop check' : 'Quick check'
  const message = isPalm()
    ? (view?.message.replace('Lift your finger', 'Straighten your finger') ?? hint)
    : (view?.message ?? hint)
  if (guide.textContent !== message) guide.textContent = message
  for (const [note, key] of buttons)
    key.classList.toggle('next', instrument === 'keys' && note === view?.target)
}
function cancelQuick() {
  check = undefined
  renderQuick()
}
quick.onclick = () => {
  if (check) return cancelQuick()
  advanced.open = false
  check = quickCheck(
    instrument,
    Array.from(target.options, (o) => ({ value: Number(o.value), label: o.text })),
  )
  renderQuick()
}
skip.onclick = () => {
  check?.skip()
  renderQuick()
}
confirmStep.onclick = () => {
  check?.confirm()
  renderQuick()
}
const target = get<HTMLSelectElement>('target')
const targetKind = get('target-kind')
const targetLabel = get('target-label')
const instrumentState = get('instrument-state')
const calibration = get('calibration')
const reportButton = get<HTMLButtonElement>('report')
const feedback = get('feedback')
let measuring: ReturnType<typeof measureRest> | undefined
const labChecks = createLabChecks()
const trackingReadout = createTrackingReadout()
// Counts come from the gesture events below, never from the CSV log.
const tapTrial = createTrialMachine(
  () => ({ center: settings.center, travel: settings.travel }),
  () => instrument,
  () => labChecks.counts(),
)
const audioNow = () => audio?.currentTime ?? 0

function targetName(note: number, selected: PlayableInstrumentId = instrument) {
  if (selected === 'keys') return nameOf(note)
  if (selected === 'guitar') {
    const guitar = playableLayout(selected)
    return 'Chord ' + (guitar.rects.find((rect) => rect.degree === note)?.label ?? String(note))
  }
  if (selected === 'sitar') {
    if (note === fretNote(-1)) return 'Open · ' + nameOf(note)
    for (let position = 0; position < FRET_COUNT; position++)
      if (fretNote(position) === note) return `Fret ${position + 1} · ${nameOf(note)}`
  }
  if (selected === 'theremin') return 'hold'
  const selectedLayout =
    selected === instrument
      ? layout
      : resolveInstrumentLayout(selected, DEFAULT_KEY, DEFAULT_SCALE, false)
  return selectedLayout.lines.find((line) => line.resolvedNote === note)?.label ?? String(note)
}

function playingName(note: number) {
  if (instrument === 'guitar' || instrument === 'sitar' || instrument === 'theremin')
    return nameOf(note)
  return targetName(note)
}

function renderInstrumentState() {
  const line = labChecks.stateLine()
  instrumentState.hidden = !line
  instrumentState.textContent = line
}

function formatCounts(selected: PlayableInstrumentId, counts: TrialCounts = labChecks.counts()) {
  if (selected === 'guitar') {
    const strings = counts.stringsPerStrum?.length ? counts.stringsPerStrum.join('/') : '—'
    return `${counts.strums ?? 0} strums, ${counts.chordSets ?? 0} six-string chord sets, strings ${strings}`
  }
  if (selected === 'sitar') return `${counts.plucks ?? 0} plucks, ${counts.bends ?? 0} bends`
  if (selected === 'theremin')
    return `${counts.noteOns ?? 0} on, ${counts.noteOffs ?? 0} off, ${counts.pitchChanges ?? 0} pitch changes, ${counts.volumeChanges ?? 0} volume changes`
  return ''
}

function renderTrial(note?: string) {
  const view = tapTrial.view()
  const pending = view.phase === 'preparing' || view.phase === 'ready'
  const running = view.phase === 'running'
  const startLabel =
    instrument === 'guitar'
      ? 'Start strum check'
      : instrument === 'sitar'
        ? 'Start pluck check'
        : instrument === 'theremin'
          ? 'Start hold check'
          : 'Start tap test'
  trial.textContent = running ? 'Finish test' : pending ? 'Cancel test' : startLabel
  quick.disabled = trial.disabled || pending || running
  fit.disabled = (!measuring && trial.disabled) || pending || running || instrument !== 'keys'
  advanced.querySelector('summary')!.textContent =
    pending || running
      ? 'Advanced tools · Test active'
      : measuring
        ? 'Advanced tools · Fitting'
        : 'Advanced tools'
  panel.lock(trial.disabled || pending || running || !!check)
  tipsOnly.disabled = pending || running
  posture.disabled = pending || running || !!measuring
  target.disabled = pending || running
  instrumentPicker.disabled = pending || running || measuring !== undefined
  sticks.disabled = instrumentPicker.disabled
  reportButton.disabled = !tapTrial.report()
  if (note !== undefined) {
    get('result').textContent = note
    return
  }
  if (view.target === undefined) {
    if (view.phase === 'idle' && view.interrupted)
      get('result').textContent = 'Test cancelled before recording. Any saved report is unchanged.'
    return
  }
  const report = tapTrial.report()
  const selected = report && !pending && !running ? report.instrument : instrument
  const targetLabelText = targetName(view.target, selected)
  if (selected === 'guitar') {
    if (pending)
      get('result').textContent =
        (view.phase === 'ready' ? 'Ready. ' : 'Preparing. ') +
        `Rest both hands, then play ${targetLabelText} ${INTENDED_TAPS} times.`
    else if (running) get('result').textContent = 'Recording. ' + formatCounts(selected) + '.'
    else if (view.phase === 'finished')
      get('result').textContent =
        formatCounts(selected, report?.counts) + '. Six strings expected per strum.'
    else if (view.phase === 'interrupted')
      get('result').textContent =
        'Test interrupted: ' +
        view.interrupted +
        '. ' +
        formatCounts(selected, report?.counts) +
        '.'
    return
  }
  if (selected === 'sitar') {
    if (pending)
      get('result').textContent =
        (view.phase === 'ready' ? 'Ready. ' : 'Preparing. ') +
        `Rest both hands, then pluck ${targetLabelText} ${INTENDED_TAPS} times and move the fret hand.`
    else if (running)
      get('result').textContent =
        'Recording ' + targetLabelText + '. ' + formatCounts(selected) + '.'
    else if (view.phase === 'finished')
      get('result').textContent =
        formatCounts(selected, report?.counts) +
        '. Target ' +
        targetLabelText +
        ' · ' +
        tapTrial.summary() +
        '.'
    else if (view.phase === 'interrupted')
      get('result').textContent =
        'Test interrupted: ' +
        view.interrupted +
        '. ' +
        formatCounts(selected, report?.counts) +
        '.'
    return
  }
  if (selected === 'theremin') {
    if (pending)
      get('result').textContent =
        (view.phase === 'ready' ? 'Ready. ' : 'Preparing. ') +
        'Keep the pitch hand outside, then enter, move both hands vertically and leave.'
    else if (running)
      get('result').textContent = 'Hold check recording. ' + formatCounts(selected) + '.'
    else if (view.phase === 'finished')
      get('result').textContent = formatCounts(selected, report?.counts) + '.'
    else if (view.phase === 'interrupted')
      get('result').textContent =
        'Test interrupted: ' +
        view.interrupted +
        '. ' +
        formatCounts(selected, report?.counts) +
        '.'
    return
  }
  if (pending)
    get('result').textContent =
      (view.phase === 'ready' ? 'Ready. ' : 'Preparing. ') +
      (selected === 'keys'
        ? 'Rest your hands, then tap '
        : 'Hold still above a pad until recording starts, then tap ') +
      targetLabelText +
      ' ' +
      INTENDED_TAPS +
      ' times and click Finish test.'
  else if (running)
    get('result').textContent = 'Recording ' + targetLabelText + '. ' + tapTrial.summary() + '.'
  else if (view.phase === 'finished')
    get('result').textContent =
      tapTrial.summary() + ' on ' + targetLabelText + '. Counts only, not accuracy or latency.'
  else if (view.phase === 'interrupted')
    get('result').textContent =
      'Test interrupted: ' + view.interrupted + '. ' + tapTrial.summary() + '. Not a finished run.'
}
trial.onclick = () => {
  const phase = tapTrial.phase()
  if (phase === 'running') {
    labChecks.end()
    tapTrial.finish(audioNow())
    renderTrial()
    return
  }
  if (phase === 'preparing' || phase === 'ready') {
    tapTrial.interrupt('cancelled', audioNow())
    renderTrial('Test cancelled. Any saved report is unchanged.')
    return
  }
  resetGestures()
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
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}
const save = get<HTMLButtonElement>('save')
const log: string[] = []
function logEvent(event: 'on' | 'off', id: string, time: number, note: number | undefined) {
  if (isAir()) panel.logNote(event, id, time, note)
  log.push([time.toFixed(6), event, id, note, settings.center, settings.travel].join(','))
  save.disabled = false
}
save.onclick = () => {
  const csv = ['audio_seconds,event,id,midi,center,travel', ...log].join('\n')
  const link = document.createElement('a')
  link.download = 'airchestra-keys.csv'
  link.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }))
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}

function refresh() {
  const notes = new Set([
    ...[...voices.values()].map((voice) => voice.note),
    ...[...strikeVoices.values()].map((voice) => voice.note),
    ...[...sustainedVoices.values()].map((voice) => voice.note),
  ])
  for (const [note, key] of buttons) key.classList.toggle('pressed', notes.has(note))
  get('notes').textContent =
    [...notes]
      .sort((a, b) => a - b)
      .map((note) => playingName(note))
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
const pianoWaves = new WeakMap<AudioContext, PeriodicWave>()
function play(
  id: string,
  note: number,
  velocity: number,
  crossed: readonly number[] = [],
  frameGap = 0.1,
) {
  release(id)
  const ctx = audio!
  const tone = ctx.createOscillator(),
    gain = ctx.createGain()
  let filter: BiquadFilterNode | undefined
  const piano = sound.value === 'piano'
  if (piano) {
    // One oscillator per voice. A velocity-dependent attack loses high harmonics as it decays.
    const wave =
      pianoWaves.get(ctx) ??
      ctx.createPeriodicWave(
        new Float32Array(9),
        new Float32Array([0, 1, 0.5, 0.24, 0.14, 0.09, 0.055, 0.04, 0.02]),
      )
    pianoWaves.set(ctx, wave)
    tone.setPeriodicWave(wave)
  } else tone.type = 'triangle'
  tone.frequency.value = 440 * 2 ** ((note - 69) / 12)
  // Sequence skipped keys on the audio clock, with a short attack at each crossing.
  const start = ctx.currentTime
  const spacing = Math.min(
    0.028,
    Math.max(0.01, Math.min(0.14, frameGap * 0.8) / Math.max(1, crossed.length)),
  )
  for (const [i, key] of crossed.entries()) {
    const at = start + i * spacing
    tone.frequency.setValueAtTime(440 * 2 ** ((key - 69) / 12), at)
    gain.gain.setValueAtTime(0, at)
    gain.gain.linearRampToValueAtTime(0.05 * velocity, at + spacing * 0.2)
    gain.gain.linearRampToValueAtTime(0, at + spacing)
    buttons.get(key)?.animate([{ backgroundColor: '#ffbe65' }, { backgroundColor: '#e7f7f0ba' }], {
      duration: 120,
      delay: i * spacing * 1000,
    })
  }
  const t = start + spacing * crossed.length
  tone.frequency.setValueAtTime(440 * 2 ** ((note - 69) / 12), t)
  gain.gain.setValueAtTime(0, t)
  gain.gain.linearRampToValueAtTime(0.065 * velocity, t + (piano ? 0.003 : 0.008))
  if (piano) {
    filter = ctx.createBiquadFilter()
    filter.type = 'lowpass'
    filter.frequency.setValueAtTime(2600 + velocity * 5600, t)
    filter.frequency.exponentialRampToValueAtTime(1350, t + 0.38)
    gain.gain.exponentialRampToValueAtTime(0.018 * velocity, t + 0.28)
    gain.gain.exponentialRampToValueAtTime(0.012 * velocity, t + 1.2)
    tone.connect(filter).connect(gain)
  } else tone.connect(gain)
  gain.connect(ctx.destination)
  tone.onended = () => {
    tone.disconnect()
    filter?.disconnect()
    gain.disconnect()
  }
  tone.start(start)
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
function finishStrike(id: string, time: number, fading = false) {
  const voice = strikeVoices.get(id)
  if (!voice) return
  strikeVoices.delete(id)
  const disconnect = () => {
    voice.tone.onended = null
    voice.cleanup?.()
    voice.tone.disconnect()
    voice.gain.disconnect()
  }
  if (fading) voice.tone.onended = disconnect
  else disconnect()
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
  const metal = selected === 'drumkit' && [42, 46, 49].includes(note)
  const snare = selected === 'drumkit' && note === 38
  const bass = selected === 'tabla' && [63, 64].includes(note)
  const duration = metal
    ? note === 42
      ? 0.09
      : note === 46
        ? 0.28
        : 0.48
    : snare
      ? 0.16
      : selected === 'tabla'
        ? note === 63
          ? 0.48
          : note === 61
            ? 0.44
            : note === 60
              ? 0.22
              : 0.105
        : 0.23
  const end = start + duration
  // Open strokes ring. Closed strokes have a short, brighter attack.
  if (selected === 'tabla') {
    const partials = bass ? [0, 1, 0.47, 0.24, 0.06] : [0, 0.72, 1, 0.34, 0.29, 0.14]
    tone.setPeriodicWave(
      ctx.createPeriodicWave(new Float32Array(partials.length), new Float32Array(partials)),
    )
  } else tone.type = 'sine'
  const freq =
    selected === 'tabla'
      ? bass
        ? 100 + (note - 63) * 43
        : 390 + (note - 60) * 75
      : note === 36
        ? 55
        : note === 38
          ? 170
          : 100 + (note - 43) * 15
  tone.frequency.setValueAtTime(
    freq * (note === 36 ? 2.4 : bass ? 1.45 : selected === 'tabla' ? 1.04 : 1.25),
    start,
  )
  tone.frequency.exponentialRampToValueAtTime(freq, start + 0.055)
  gain.gain.setValueAtTime(0.0001, start)
  gain.gain.linearRampToValueAtTime(
    (metal ? 0.002 : snare ? 0.045 : 0.12) * velocity,
    start + 0.003,
  )
  gain.gain.exponentialRampToValueAtTime(0.0001, end)
  tone.connect(gain).connect(ctx.destination)
  // A brief band-limited noise component makes cymbals and snare distinct.
  let cleanup: (() => void) | undefined
  if (metal || snare) {
    const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * duration), ctx.sampleRate)
    const data = buffer.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
    const noise = ctx.createBufferSource(),
      filter = ctx.createBiquadFilter(),
      envelope = ctx.createGain()
    noise.buffer = buffer
    filter.type = metal ? 'highpass' : 'bandpass'
    filter.frequency.value = metal ? 5200 : 1700
    envelope.gain.setValueAtTime(0.11 * velocity, start)
    envelope.gain.exponentialRampToValueAtTime(0.0001, end)
    noise.connect(filter).connect(envelope).connect(ctx.destination)
    noise.start(start)
    noise.stop(end)
    cleanup = () => {
      noise.disconnect()
      filter.disconnect()
      envelope.disconnect()
    }
  }
  strikeVoices.set(id, { tone, gain, note, cleanup })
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
  finishStrike(id, time, true)
}
// Adjacent strings crossed within a single camera frame still sound in order.
let strumIndex = 0
function playGuitar(id: string, note: number, velocity: number) {
  const ctx = audio!
  const tone = ctx.createOscillator()
  const gain = ctx.createGain()
  const start = ctx.currentTime + 0.006 * strumIndex++
  const end = start + 0.72
  tone.setPeriodicWave(
    ctx.createPeriodicWave(
      new Float32Array(7),
      new Float32Array([0, 1, 0.48, 0.25, 0.14, 0.09, 0.045]),
    ),
  )
  tone.frequency.value = 440 * 2 ** ((note - 69) / 12)
  gain.gain.setValueAtTime(0.0001, start)
  gain.gain.linearRampToValueAtTime(0.065 * velocity, start + 0.003)
  gain.gain.exponentialRampToValueAtTime(0.0001, end)
  tone.connect(gain).connect(ctx.destination)
  strikeVoices.set(id, { tone, gain, note })
  tone.onended = () => finishStrike(id, end)
  tone.start(start)
  tone.stop(end)
  refresh()
}
function playSustained(id: string, selected: 'sitar' | 'theremin', note: number, velocity: number) {
  const ctx = audio!
  const tone = ctx.createOscillator()
  const gain = ctx.createGain()
  const start = ctx.currentTime
  if (selected === 'sitar')
    tone.setPeriodicWave(
      ctx.createPeriodicWave(
        new Float32Array(9),
        new Float32Array([0, 1, 0.69, 0.55, 0.34, 0.21, 0.15, 0.09, 0.05]),
      ),
    )
  else tone.type = 'sine'
  tone.frequency.value = 440 * 2 ** ((note - 69) / 12)
  const level = selected === 'theremin' ? 0.07 * thereminVolume : 0.065 * velocity
  gain.gain.setValueAtTime(0.0001, start)
  gain.gain.linearRampToValueAtTime(Math.max(0.0001, level), start + 0.008)
  if (selected === 'sitar') {
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0001, level * 0.18), start + 0.22)
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 3)
  }
  tone.connect(gain).connect(ctx.destination)
  tone.start(start)
  sustainedVoices.set(id, { tone, gain, note, instrument: selected })
  refresh()
}
function stopSustained(id: string, time: number) {
  const voice = sustainedVoices.get(id)
  if (!voice) return
  sustainedVoices.delete(id)
  const start = Math.max(time, voice.tone.context.currentTime)
  voice.gain.gain.cancelAndHoldAtTime(start)
  voice.gain.gain.linearRampToValueAtTime(0, start + 0.04)
  voice.tone.stop(start + 0.045)
  voice.tone.onended = () => {
    voice.tone.disconnect()
    voice.gain.disconnect()
  }
  refresh()
}
function bendSustained(event: PitchBend) {
  if (!event.noteId) return
  const voice = sustainedVoices.get(event.noteId)
  if (!voice) return
  const time = Math.max(event.time, voice.tone.context.currentTime)
  const frequency = 440 * 2 ** ((voice.note + event.semitones - 69) / 12)
  voice.tone.frequency.setTargetAtTime(frequency, time, 0.01)
}
function setThereminVolume(event: ControlChange) {
  if (event.instrument !== 'theremin' || event.param !== 'volume') return
  thereminVolume = event.value
  for (const voice of sustainedVoices.values()) {
    if (voice.instrument !== 'theremin') continue
    const time = Math.max(event.time, voice.tone.context.currentTime)
    voice.gain.gain.setTargetAtTime(0.07 * event.value, time, 0.02)
  }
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
  target.hidden = instrument === 'theremin'
  targetLabel.hidden = instrument === 'theremin'
  if (instrument === 'guitar') {
    for (const rect of layout.rects) {
      if (rect.degree === undefined) continue
      const option = document.createElement('option')
      option.value = String(rect.degree)
      option.textContent = 'Chord ' + rect.label
      target.append(option)
    }
    targetKind.textContent = 'Target chord'
  } else if (instrument === 'sitar') {
    const open = document.createElement('option')
    open.value = String(fretNote(-1))
    open.textContent = targetName(fretNote(-1))
    target.append(open)
    for (let position = 0; position < FRET_COUNT; position++) {
      const note = fretNote(position)
      const option = document.createElement('option')
      option.value = String(note)
      option.textContent = `Fret ${position + 1} · ${nameOf(note)}`
      target.append(option)
    }
    targetKind.textContent = 'Target fret'
  } else if (instrument === 'theremin') {
    const option = document.createElement('option')
    option.value = String(degreeToMidi(DEFAULT_KEY, DEFAULT_SCALE, 0))
    option.textContent = 'Hold'
    target.append(option)
    targetKind.textContent = 'Hold check'
  } else {
    for (const line of layout.lines) {
      if (line.resolvedNote === undefined) continue
      const option = document.createElement('option')
      option.value = String(line.resolvedNote)
      option.textContent = instrument === 'keys' ? nameOf(line.resolvedNote) : line.label
      target.append(option)
    }
    targetKind.textContent = instrument === 'keys' ? 'Target key' : 'Target pad'
  }
  target.selectedIndex =
    instrument === 'guitar' || instrument === 'theremin' ? 0 : Math.floor(target.options.length / 2)
}
function drawIdle() {
  if (instrument === 'keys') drawHands(g, [])
  else drawBand(g, layout, labChecks.state(), [], new Set())
}
function applyInstrument(selected: LabInstrumentId) {
  resetGestures()
  for (const id of [...voices.keys()]) release(id)
  for (const id of [...strikeVoices.keys()]) stopStrike(id, audioNow())
  for (const id of [...sustainedVoices.keys()]) stopSustained(id, audioNow())
  instrument = selected
  markers.clear()
  missedColor = false
  sticks.hidden = selected !== 'drumkit'
  get('hands-label').textContent = realSticks() ? 'Tips' : 'Hands'
  get('stage').classList.toggle('sample', realSticks())
  get('intro').classList.toggle('band', selected !== 'keys')
  thereminVolume = 0.8
  layout = selected === 'keys' ? keysLayout : playableLayout(selected)
  labChecks.select(selected, selected === 'guitar' ? layout.rects[0].label : undefined)
  instrumentPicker.value = selected
  const guideText = {
    keys: settings.tabletop
      ? [
          'Auto-fit · Hover for two seconds with all fingertips visible. Tap down to play and lift to release.',
          'Only fingertips visible? Enable Fingertips only, hover with all five tips in view, then tap one finger at a time. Use Fit to hands after moving.',
        ]
      : [
          'Rest over the keys, then bend to play. Slide a bent finger to change notes. Lift to release.',
          'Play a chord with both hands. Lift one finger at a time, then tap one key twice.',
        ],
    tabla: [
      'Strike either drum with your fingers or palm. Lift your hand to repeat.',
      'Try Ge on the left and Na on the right together for Dha. Strike faster for a louder sound.',
    ],
    drumkit: realSticks()
      ? [
          'Click a bright stick tip in the video to choose its color. Strike down and rebound.',
          'Mark one or two pen or stick tips with the same bright tape. Choose a color missing from your background. Click again to resample.',
        ]
      : [
          'Hold an imaginary stick in each hand. Flick your wrists down, then rebound.',
          'Aim the mint tip at a drum or cymbal. For real sticks or pens, switch to Colored tips.',
        ],
    guitar: [
      'Choose a chord with your hand on the left. Strum up and down with your other hand.',
      'Hold an imaginary pick between thumb and finger. Cross just a few strings for a lighter strum. The last chord stays selected.',
    ],
    sitar: [
      'Hold a fret with your left index finger. Pluck across the string with your right index finger.',
      'Pull down on a held fret to bend the note. Pluck without fretting for an open string. Move your right hand away to stop.',
    ],
    theremin: [
      'Move toward the right antenna for higher pitch. Lift your left hand for more volume.',
      'Keep the right hand steady and lower the left hand toward the loop. Leave the pitch area to stop.',
    ],
  }[selected]
  hint = guideText[0]
  get('extra').textContent = guideText[1]
  if (isFlat()) {
    hint =
      'Rest flat over the keys. Lift one finger until the key turns mint, then tap back down to sound it.'
    get('extra').textContent =
      'Keep your fingertips visible over the keys. This mode detects movement without a skeleton and plays short notes.'
  }
  if (isRest()) {
    hint = 'Rest flat. Lift one finger until its key turns mint, then lower it to play.'
    get('extra').textContent =
      'One finger per hand. Rest for a moment after moving to another key. For sustained notes and slides choose Tabletop · hover.'
  }
  if (isPalm()) {
    hint = 'Rest with open fingers. Curl toward your palm to play. Straighten to release.'
    get('extra').textContent =
      'Mint rings mark your targets. Hold a curl to sustain, or move your whole hand sideways to slide.'
  }
  if (isAir()) {
    hint = 'Rest your forearms. Hover with palms down, tap one finger down and let it rise.'
    get('extra').textContent =
      'Keep your wrists relaxed. Move sideways to change notes. If the camera looks down at your hands, try Learn my tap with one slow index tap.'
  }
  panel.showMotion(isAir())
  get('air-tools').hidden = !isAir()
  keys.classList.toggle('air', isAir())
  fit.textContent = isAir() ? 'Recenter' : 'Fit to hands'
  get('curl-tools').hidden = !isPalm()
  get('travel-label').hidden = travel.hidden = isPalm()
  cancelQuick()
  keys.classList.toggle('flat', isFlat() || isPalm())
  get('rates').hidden = true
  get('sound-label').hidden = sound.hidden = selected !== 'keys'
  keys.hidden = selected !== 'keys'
  calibration.hidden = selected !== 'keys' || isAir()
  sound.disabled = selected !== 'keys'
  fit.disabled = !engine || selected !== 'keys'
  populateTargets()
  const intro = get('intro')
  const title = intro.querySelector('h1')
  if (title)
    title.textContent =
      selected === 'keys'
        ? 'Play with both hands'
        : selected === 'guitar'
          ? 'Choose a chord and strum'
          : selected === 'sitar'
            ? 'Hold a fret and pluck'
            : selected === 'theremin'
              ? 'Shape pitch and volume'
              : selected === 'tabla'
                ? 'Play with both hands'
                : 'Strike and rebound'
  if (!tapTrial.report() && tapTrial.phase() === 'idle')
    get('result').textContent =
      selected === 'keys'
        ? 'For a detailed check, tap one key ten times, then finish the test.'
        : selected === 'guitar'
          ? 'For a detailed check, play ten complete six-string strums.'
          : selected === 'sitar'
            ? 'For a detailed check, choose one fret, pluck ten times and move the fret hand.'
            : selected === 'theremin'
              ? 'For a detailed check, enter, change pitch and volume, then leave.'
              : 'For a detailed check, strike one target pad ten times, then finish the test.'
  if (engine)
    status.textContent =
      selected === 'keys'
        ? isPalm() || isAir()
          ? hint
          : settings.tabletop
            ? 'Tap down toward the desk. Lift to release.'
            : 'Bend a finger inside the keyboard. Lift to release.'
        : hint
  else if (!stream)
    status.textContent =
      selected === 'keys'
        ? 'Camera off. Click a key to check your sound.'
        : 'Start the camera to play.'
  drawIdle()
  refresh()
  renderInstrumentState()
  renderTrial()
}
sticks.onchange = () => {
  if (instrument === 'drumkit') applyInstrument('drumkit')
}
get('stage').onclick = (event) => {
  if (!engine || !realSticks() || video.readyState < 2) return
  const rect = video.getBoundingClientRect()
  playable?.reset(audioNow())
  missedColor = !markers.choose({
    x: (event.clientX - rect.left) / rect.width,
    y: (event.clientY - rect.top) / rect.height,
  })
}
instrumentPicker.onchange = () => applyInstrument(instrumentPicker.value as LabInstrumentId)
applyInstrument('keys')
tipsOnly.onchange = () => {
  settings.tipsOnly = tipsOnly.checked
  if (engine && (!trial.disabled || measuring)) beginFit()
}
posture.onchange = () => {
  horizontal.value = '50'
  settings.tabletop = posture.value !== 'upright'
  if (isAir()) widthControl.value = '100'
  if (isFlat() || isRest() || isPalm()) {
    keyHeight.value = '42'
    height.value = '79'
    widthControl.value = '100'
  }
  travel.value = settings.tabletop ? '18' : travel.defaultValue
  calibrate()
  applyInstrument('keys')
  if (isAir()) {
    feedback.hidden = true
    return
  }
  if (settings.tabletop && engine && !trial.disabled) beginFit()
  else {
    feedback.hidden = false
    feedback.textContent = settings.tabletop
      ? 'Auto-fit starts with the camera.'
      : 'Use Fit to hands again in this position.'
  }
}
curl.oninput = () => {
  get('curl-level').textContent = ['Very light', 'Light', 'Medium', 'Firm', 'Deep'][
    Number(curl.value) - 1
  ]
  palm?.reset(audioNow())
}
function finishFit(message: string) {
  if (isFlat()) drawHands(g, [])
  measuring = undefined
  fit.textContent = 'Fit to hands'
  fit.disabled = !engine || instrument !== 'keys'
  trial.disabled = !engine
  feedback.hidden = false
  feedback.textContent = message
  renderTrial()
}
fit.onclick = () => {
  if (measuring) {
    finishFit('Fit cancelled. Your settings are unchanged.')
    return
  }
  beginFit()
}
function beginFit() {
  cancelQuick()
  tapTrial.interrupt('fit started', audioNow())
  resetGestures()
  if (isAir()) {
    feedback.hidden = true
    return
  }
  measuring = isPalm()
    ? measurePalm(originalKeys)
    : measureRest(
        settings.tabletop,
        isRest() ? false : settings.tipsOnly || isFlat(),
        isFlat() || isRest(),
      )
  trial.disabled = true
  fit.textContent = 'Cancel fit'
  feedback.hidden = false
  feedback.textContent = isPalm()
    ? 'Rest your open fingers in playing position.'
    : isFlat() || isRest()
      ? 'Rest flat for a moment. You can cancel to use the current keys.'
      : settings.tabletop
        ? 'Hover your fingertips above the desk for two seconds.'
        : 'Hold one or both hands comfortably open for two seconds.'
  renderTrial()
}
get('restore').onclick = () => {
  height.value = String(keysLayout.lines[0].y * 100)
  keyHeight.value = keyHeight.defaultValue
  horizontal.value = '50'
  widthControl.value = '100'
  travel.value = settings.tabletop ? '18' : travel.defaultValue
  calibrate()
  finishFit('Original keyboard size and sensitivity restored.')
}
function calibrate() {
  tapTrial.interrupt('calibration changed', audioNow())
  renderTrial()
  if (measuring) finishFit('Using manual settings.')
  const size = Number(keyHeight.value)
  settings.halfHeight = size / 200
  height.value = String(clampCenter(Number(height.value), size))
  get('key-height-value').textContent = keyHeight.value + '%'
  get('level').textContent = height.value + '%'
  resetGestures()
  const width = Number(widthControl.value)
  horizontal.value = String(clampHorizontal(originalKeys, width, Number(horizontal.value)))
  get('horizontal-value').textContent = horizontal.value + '%'
  keysLayout = resizeKeys(originalKeys, width, Number(horizontal.value))
  if (instrument === 'keys') layout = keysLayout
  get('width-value').textContent = widthControl.value + '%'
  for (const line of keysLayout.lines) {
    const key = buttons.get(line.resolvedNote!)!
    key.style.left = line.x0 * 100 + '%'
    key.style.width = (line.x1 - line.x0) * 100 + '%'
  }
  settings.center = Number(height.value) / 100
  settings.travel = Number(travel.value) / 1000
  get('distance').textContent = (settings.travel * 100).toFixed(1) + '%'
  keys.style.top = (settings.center - settings.halfHeight) * 100 + '%'
  keys.style.height = 2 * settings.halfHeight * 100 + '%'
}
horizontal.oninput =
  keyHeight.oninput =
  widthControl.oninput =
  height.oninput =
  travel.oninput =
    calibrate
calibrate()

function observeTrial(frame: VisionFrame, pressed: boolean, hands = frame.hands.length) {
  const phase = tapTrial.phase()
  if (phase !== 'preparing' && phase !== 'ready') return
  if (tapTrial.observe(frame.time, { hands, pressed }) === 'ready') {
    labChecks.begin(instrument)
    if (!tapTrial.start(frame.time, instrument === 'keys' ? voices.keys() : [])) labChecks.end()
  }
  renderTrial()
}
function instrumentEngaged(frame: VisionFrame) {
  if (layout.id === 'theremin') return sustainedVoices.size > 0
  if (layout.id === 'tabla' || layout.id === 'drumkit') return strikeVoices.size > 0
  if (layout.id === 'sitar') return sustainedVoices.size > 0
  return (
    (frame.tracks ?? []).some((t) => {
      const p = playingPoint(t, instrument)
      return (
        p.x >= 0.5 &&
        layout.lines.some((l) => p.x >= l.x0 && p.x < l.x1 && Math.abs(p.y - l.y) < 0.018)
      )
    }) || strikeVoices.size > 0
  )
}
function drawPalm(frame: VisionFrame, view: Aim[]) {
  drawHands(g, frame.tracks ?? [], view)
  const ready = view.filter((v) => v.state !== 'outside')
  const label = String(ready.length) + ' / ' + frame.hands.length * 5
  if (get('ready').textContent !== label) get('ready').textContent = label
  const message = !frame.hands.length
    ? 'Show your hands with fingertips and knuckles in view.'
    : !view.length
      ? 'Keep fingers extended to set the resting position.'
      : !ready.length
        ? 'Move onto the keys or choose Fit to hands.'
        : 'Curl a finger on a mint target. Straighten it to stop.'
  if (status.textContent !== message) status.textContent = message
  for (const finger of ready) {
    const x = finger.x * g.canvas.width,
      y = finger.y * g.canvas.height
    g.beginPath()
    g.arc(x, y, 17, 0, 2 * Math.PI)
    g.strokeStyle = '#08261a'
    g.lineWidth = 6
    g.stroke()
    g.strokeStyle = '#80efc0'
    g.lineWidth = 3
    g.stroke()
    if (finger.amount > 0) {
      g.beginPath()
      g.arc(x, y, 17, -Math.PI / 2, 2 * Math.PI * finger.amount - Math.PI / 2)
      g.strokeStyle = '#ffbe65'
      g.lineWidth = 5
      g.stroke()
    }
  }
  observeTrial(
    frame,
    ready.some((v) => v.state === 'down'),
  )
}
function drawKeys(frame: VisionFrame, view: FingerView[]) {
  const partial =
    settings.tabletop && (settings.tipsOnly || frame.hands.some((h) => croppedHand(h.landmarks)))
  const message = !frame.hands.length
    ? 'Show one or both hands.'
    : isRest()
      ? view.length
        ? 'Rest flat · Lift until mint, then tap down.'
        : 'Hold your hands still with fingers visible.'
      : partial
        ? 'Fingertip tracking · Keep three or more tips visible. Tap one finger at a time.'
        : 'Tracking your hands'
  if (status.textContent !== message) status.textContent = message
  observeTrial(
    frame,
    view.some((finger) => finger.state === 'down'),
  )
  drawHands(g, frame.tracks ?? [], view)
}
function drawInstrument(
  frame: VisionFrame,
  contacts: Contact[] = (frame.tracks ?? []).map((t) => playingPoint(t, instrument)),
) {
  const message = realSticks()
    ? !markers.ready()
      ? missedColor
        ? 'Choose a brighter, more saturated part of the tip.'
        : 'Click a colored tip in the video.'
      : contacts.length
        ? 'Following the colored tips.'
        : 'Color selected. Bring the tips into view or click to resample.'
    : contacts.length
      ? 'The mint rings show where you play.'
      : 'Bring your hands into view.'
  if (status.textContent !== message) status.textContent = message
  observeTrial(frame, instrumentEngaged(frame), contacts.length)
  renderInstrumentState()
  drawBand(
    g,
    layout,
    labChecks.state(),
    contacts,
    new Set([...strikeVoices.values()].map((v) => v.note)),
    check?.view().target,
  )
}
function renderTracking(readout: TrackingReadout) {
  const hands = get('hands')
  const label = readout.hands + ' / 2'
  if (hands.textContent !== label) hands.textContent = label
  if (!advanced.open) return
  get('track-ids').textContent = readout.ids.length
    ? readout.ids.map((id) => '#' + id).join(' · ')
    : '—'
  get('track-left').textContent =
    (readout.left.id === undefined ? '—' : '#' + readout.left.id) +
    ' · ' +
    readout.left.droppedFrames +
    ' / ' +
    readout.left.resets
  get('track-right').textContent =
    (readout.right.id === undefined ? '—' : '#' + readout.right.id) +
    ' · ' +
    readout.right.droppedFrames +
    ' / ' +
    readout.right.resets
}
let startupTimer: number | undefined
function stop(reason = 'camera stopped') {
  markers.clear()
  missedColor = false
  clearTimeout(startupTimer)
  cancelQuick()
  if (tapTrial.phase() === 'running') labChecks.end()
  tapTrial.interrupt(reason, audioNow())
  renderTrial()
  session++
  tracking?.stop()
  tracking = undefined
  restartTracking.hidden = true
  playable?.reset(audioNow())
  playable = undefined
  engine?.stop()
  clearTaps()
  air = undefined
  panel.configure(undefined)
  palm = undefined
  contact = undefined
  taps = undefined
  engine = undefined
  if (measuring) finishFit('Fit interrupted. Your settings are unchanged.')
  quick.disabled = trial.disabled = fit.disabled = true
  get('timing').textContent = '—'
  stream?.getTracks().forEach((t) => {
    t.onended = null
    t.stop()
  })
  stream = undefined
  video.srcObject = null
  for (const id of [...voices.keys()]) release(id)
  for (const id of [...strikeVoices.keys()]) stopStrike(id, audioNow())
  for (const id of [...sustainedVoices.keys()]) stopSustained(id, audioNow())
  trackingReadout.reset()
  drawIdle()
  get('intro').hidden = false
  get('slow').hidden = true
  get('rates').hidden = true
  button.textContent = 'Start camera'
  status.textContent =
    instrument === 'keys'
      ? 'Camera off. Click a key to check your sound.'
      : instrument === 'guitar' || instrument === 'sitar' || instrument === 'theremin'
        ? 'Camera off. Start it to use this instrument.'
        : 'Camera off. Start it to strike the visible pads.'
  get('hands').textContent = '0 / 2'
  get('track-ids').textContent = '—'
  get('track-left').textContent = '— · 0 / 0'
  get('track-right').textContent = '— · 0 / 0'
  get('fps').textContent = '—'
}
button.onclick = async () => {
  if (stream || button.textContent === 'Cancel') {
    stop()
    return
  }
  const token = ++session
  let stage = 'camera access'
  button.textContent = 'Cancel'
  status.textContent = 'Waiting for camera access…'
  startupTimer = window.setTimeout(() => {
    if (token !== session) return
    stop('camera startup timed out')
    status.textContent =
      'Timed out during ' + stage + '. Close other camera tabs and click Start camera.'
  }, 30000)
  try {
    const ctx = unlock()
    if (!navigator.mediaDevices?.getUserMedia) {
      stop()
      status.textContent =
        'Camera access is unavailable. Open the lab on localhost or 127.0.0.1 in your browser.'
      return
    }
    const camera = await openCamera(navigator.mediaDevices, () => token === session, source.value)
    if (token !== session) {
      camera.getTracks().forEach((t) => t.stop())
      return
    }
    stream = camera
    void listCameras()
    const track = camera.getVideoTracks()[0]
    track.onended = () => {
      if (token !== session) return
      get('interruption').textContent = 'camera disconnected'
      stop('camera lost')
      status.textContent = 'Camera disconnected. Reconnect it and click Start camera.'
    }
    stage = 'camera playback'
    status.textContent = 'Starting camera preview…'
    video.srcObject = camera
    await video.play()
    if (token !== session) return
    get('intro').hidden = true
    stage = 'hand tracking'
    status.textContent = 'Camera on. Loading hand tracking…'
    const params = new URLSearchParams(location.search)
    const compatibility = params.get('compat') === '1'
    const cpuOnly = compatibility || params.get('cpu') === '1'
    const loader = cpuLoader(
      () => cpuDetector(isAir),
      () => directDetector(true, isAir),
      () => token === session,
      compatibility,
    )
    const model = await (cpuOnly ? loader.load() : directDetector(false, isAir))
    if (token !== session) {
      model.close()
      return
    }
    let previousFrame = 0,
      frameGap = 0.1
    const callbacks: VisionEngineOptions = {
      predict: false,
      experimentalKeys: settings,
      layoutResolver: {
        current: (chordDegree = 0) =>
          instrument === 'keys'
            ? keysLayout
            : resolveInstrumentLayout(instrument, DEFAULT_KEY, DEFAULT_SCALE, false, chordDegree),
        stop: () => {},
      },
      now: () => ctx.currentTime,
      id: () => String(++next),
      emitNote: (e, crossed) => {
        if (check) {
          check.press(e.id, e.note)
          renderQuick()
        }
        logEvent('on', e.id, e.time, e.note)
        count++
        labChecks.noteOn(e, layout)
        if (e.instrument === 'tabla' || e.instrument === 'drumkit')
          playStrike(e.id, e.instrument, e.note, e.velocity)
        else if (e.instrument === 'guitar') playGuitar(e.id, e.note, e.velocity)
        else if (e.instrument === 'sitar' || e.instrument === 'theremin')
          playSustained(e.id, e.instrument, e.note, e.velocity)
        else play(e.id, e.note, e.velocity, crossed, frameGap)
        const usesNoteTarget =
          e.instrument === 'keys' ||
          e.instrument === 'tabla' ||
          e.instrument === 'drumkit' ||
          e.instrument === 'sitar'
        if (usesNoteTarget) tapTrial.noteOn({ id: e.id, note: e.note, time: e.time })
        renderInstrumentState()
        if (tapTrial.phase() === 'running') renderTrial()
      },
      emitOff: (e) => {
        if (check) {
          check.release(e.id)
          renderQuick()
        }
        const note = voices.get(e.id)?.note ?? sustainedVoices.get(e.id)?.note
        logEvent('off', e.id, e.time, note)
        release(e.id)
        stopSustained(e.id, e.time)
        labChecks.noteOff(e)
        const matched = tapTrial.noteOff({ id: e.id, time: e.time })
        renderInstrumentState()
        if (matched || tapTrial.phase() === 'running') renderTrial()
      },
      emitCancel: (e) => {
        if (check) {
          check.release(e.id, true)
          renderQuick()
        }
        release(e.id)
        stopStrike(e.id, e.time)
        stopSustained(e.id, e.time)
      },
      emitControl: (e) => {
        labChecks.control(e)
        setThereminVolume(e)
        renderInstrumentState()
        if (tapTrial.phase() === 'running') renderTrial()
      },
      emitBend: (e) => {
        labChecks.bend(e)
        bendSustained(e)
        renderInstrumentState()
        if (tapTrial.phase() === 'running') renderTrial()
      },
      emitLog: () => {},
      onKeysFrame: drawKeys,
    }
    air = airKeys(callbacks)
    panel.configure(air)
    palm = palmKeys(callbacks)
    contact = contactKeys(callbacks)
    taps = flatTaps(callbacks)
    const capture = flatCamera()
    const current = createVisionEngine(callbacks)
    playable = createPlayable(callbacks)
    engine = current
    quick.disabled = trial.disabled = false
    fit.disabled = instrument !== 'keys'
    count = 0
    log.length = 0
    save.disabled = true
    refresh()
    clearTimeout(startupTimer)
    button.textContent = 'Stop camera'
    if (instrument === 'keys' && settings.tabletop) beginFit()
    let lastSeen = performance.now()
    let slowReadings = 0
    const videoCount = () => video.getVideoPlaybackQuality?.().totalVideoFrames ?? 0
    let sampleTime = performance.now(),
      sampleFrames = videoCount()
    let motionMs = 0,
      motionCount = 0
    tracking = monitorSession({
      track,
      model,
      motionOnly: () => realSticks() || (isFlat() && !measuring),
      fallback: loader.load,
      continuousGapMs: KEY_FRAME_GAP_MS,
      onRecordedFrame: panel.record,
      yieldAfterDetection: loader.direct(),
      pause(reason) {
        if (reason !== 'manual tracking restart') get('interruption').textContent = reason
        cancelQuick()
        restartTracking.disabled = true
        restartTracking.hidden = true
        labChecks.end()
        tapTrial.interrupt(reason, audioNow())
        resetGestures()
        for (const id of [...voices.keys()]) release(id)
        for (const id of [...strikeVoices.keys()]) stopStrike(id, audioNow())
        if (measuring) finishFit('Fit interrupted. Your settings are unchanged.')
        quick.disabled = trial.disabled = fit.disabled = true
        renderTrial()
        trackingReadout.reset()
        get('hands').textContent = '0 / 2'
        get('track-ids').textContent = '—'
        get('fps').textContent = '—'
        drawIdle()
        status.textContent = 'Tracking paused · ' + reason + '.'
        if (reason === 'camera muted')
          status.textContent = 'Camera muted. Unmute it or stop and start the camera.'
      },
      resume(cpu) {
        lastSeen = performance.now()
        sampleTime = performance.now()
        sampleFrames = videoCount()
        motionMs = motionCount = 0
        get('rates').hidden = true
        slowReadings = 0
        get('slow').hidden = true
        restartTracking.hidden = false
        restartTracking.disabled = false
        restartTracking.textContent = loader.direct()
          ? 'Restart tracking · CPU compatibility'
          : cpu || cpuOnly
            ? 'Restart tracking · CPU active'
            : 'Restart tracking on CPU'
        quick.disabled = trial.disabled = false
        fit.disabled = instrument !== 'keys'
        panel.lock(false)
        status.textContent = 'Resuming hand tracking…'
      },
      failed(message) {
        if (token !== session) return
        if (get('interruption').textContent === 'None')
          get('interruption').textContent = 'tracking unavailable'
        stop('tracking unavailable')
        status.textContent = message
      },
      video,
      ctx,
      predict: false,
      emitHandFrame: (frame, tracks) => {
        if (track.muted || document.hidden) return
        if (tracks.length) lastSeen = performance.now()
        frameGap = frame.time - previousFrame
        previousFrame = frame.time
        const trackedFrame = { ...frame, tracks }
        if (realSticks()) {
          const processing = performance.now()
          const points = markers.read()
          motionMs += performance.now() - processing
          motionCount++
          const label = points.length + ' / 2'
          if (get('hands').textContent !== label) get('hands').textContent = label
          playable?.sticks(frame.time, points, layout)
          drawInstrument(trackedFrame, points)
          return
        }
        if (isFlat() && !measuring) {
          const processing = performance.now()
          const raised = taps!.push(
            frame.time,
            capture(video),
            keysLayout,
            settings.center,
            settings.halfHeight,
            settings.travel,
          )
          motionMs += performance.now() - processing
          motionCount++
          keysLayout.lines.forEach((line, i) =>
            buttons.get(line.resolvedNote!)!.classList.toggle('raised', !!raised?.[i]),
          )
          if (get('hands').textContent !== 'Motion') get('hands').textContent = 'Motion'
          const prompt = raised?.some(Boolean)
            ? 'Finger lifted · Tap back down.'
            : 'Flat taps active · Lift one finger, then tap.'
          if (status.textContent !== prompt) status.textContent = prompt
          observeTrial(trackedFrame, voices.size > 0)
          return
        }
        renderTracking(trackingReadout.push(frame, tracks))
        if (!measuring) {
          if (isAir()) {
            const result = air!.push(frame.time, tracks, keysLayout, panel.effort())
            panel.draw(g, trackedFrame, result)
            observeTrial(
              trackedFrame,
              result.view.some((v) => v.state === 'down'),
            )
          } else if (isPalm()) {
            const view = palm!.push(
              frame.time,
              tracks,
              keysLayout,
              settings.center,
              settings.halfHeight,
              0.1 + 0.04 * Number(curl.value),
            )
            drawPalm(trackedFrame, view)
          } else if (isRest()) {
            const { view, raised } = contact!.push(
              frame.time,
              tracks,
              keysLayout,
              settings.center,
              settings.halfHeight,
              settings.travel,
            )
            for (const [note, key] of buttons) key.classList.toggle('raised', raised.has(note))
            drawKeys(trackedFrame, view)
          } else if (instrument === 'keys') current.push(trackedFrame)
          else {
            labChecks.frame(spatialFrame(trackedFrame, instrument), layout)
            if (instrument === 'guitar')
              layout = playableLayout(instrument, labChecks.state().guitarChordDegree)
            strumIndex = 0
            playable?.push(trackedFrame, layout)
            drawInstrument(trackedFrame)
          }
          if (instrument === 'keys' && performance.now() - lastSeen > 3000)
            status.textContent =
              isRest() || isPalm() || isAir()
                ? 'Tracking lost. Show your knuckles and fingertips, then rest again.'
                : 'No hands detected. Show an open palm in good light. If it is already visible, restart tracking.'
          return
        }
        drawHands(g, tracks)
        status.textContent = settings.tabletop
          ? 'Keep your forearms supported and hover just above the desk.'
          : 'Hold your hands comfortably open.'
        const reading = measuring(frame.time, tracks)
        if (isRest() && !reading.done && !tracks.length)
          reading.message =
            'Keep your fingertips and knuckles in view. Rest flat once the markers appear.'
        else if (isRest() && reading.done && reading.center === undefined)
          reading.message =
            'Fit incomplete. Using the current layout. Keep your hands visible and choose Fit to hands to retry.'
        else if (isFlat() && !reading.done)
          reading.message =
            'Rest flat for fitting. If no hand is found, the current keyboard will activate automatically.'
        if (settings.tabletop) status.textContent = reading.message
        if (feedback.textContent !== reading.message) feedback.textContent = reading.message
        if (!reading.done) return
        finishFit(reading.message)
        if (reading.center !== undefined && reading.travel !== undefined) {
          if (reading.span !== undefined)
            widthControl.value = String(
              reading.width ?? fittedWidth(originalKeys, reading.span, reading.extent),
            )
          horizontal.value = String(reading.horizontal ?? 50)
          if (reading.keyHeight !== undefined) keyHeight.value = String(reading.keyHeight)
          height.value = String(reading.center)
          travel.value = String(reading.travel)
          calibrate()
        }
      },
      emitVisionStats: (stats) => {
        const ms = motionCount ? motionMs / motionCount : stats.trackMs
        const now = performance.now(),
          frames = videoCount()
        const incoming = Math.round(
          ((frames - sampleFrames) * 1000) / Math.max(1, now - sampleTime),
        )
        const rates = get('rates')
        rates.hidden =
          !(realSticks() || isFlat() || isRest() || isPalm() || isAir()) ||
          !!measuring ||
          (isFlat() && !motionCount)
        if (!rates.hidden)
          rates.textContent =
            'Video ' +
            (incoming > 0 ? incoming : '—') +
            ' FPS · Processed ' +
            Math.round(stats.fps) +
            ' FPS · ' +
            ms.toFixed(1) +
            ' ms/frame'
        sampleFrames = frames
        sampleTime = now
        motionMs = motionCount = 0
        get('timing').textContent = ms.toFixed(1) + ' ms'
        slowReadings = stats.fps <= 1000 / TRACK_RESET_MS ? slowReadings + 1 : 0
        const slow = get('slow')
        slow.hidden = slowReadings < 3
        if (!slow.hidden && !rates.hidden)
          slow.textContent =
            incoming > 0 && incoming <= Math.round(stats.fps) + 2
              ? 'Video is arriving slowly. Try more light on your hands and check the video FPS again.'
              : isAir()
                ? 'Tracking is slow. Hold a dip for a moment.'
                : isPalm()
                  ? 'Tracking is slow. Keep each curl visible until the key turns amber.'
                  : 'Fast taps may be missed. Lift until the key turns mint.'
        else if (!slow.hidden)
          slow.textContent =
            'Tracking at ' +
            Math.round(stats.fps) +
            ' FPS · ' +
            Math.round(ms) +
            ' ms per frame. Fast gestures may be missed.'
        get('fps').textContent = Math.round(stats.fps) + ' fps'
      },
    })
  } catch (error) {
    if (token !== session) return
    if (stage === 'hand tracking' && stream && !engine) {
      clearTimeout(startupTimer)
      button.textContent = 'Stop camera'
      status.textContent =
        'Camera on. Hand tracking failed to load. Stop the camera, check the local model files and try again.'
      console.error(error)
      return
    }
    stop()
    status.textContent =
      stage === 'camera playback'
        ? 'Camera opened but video playback failed. Click Start camera to retry.'
        : error instanceof DOMException && error.name === 'NotAllowedError'
          ? 'Camera access denied. Allow it in your browser to try again.'
          : error instanceof DOMException && error.name === 'NotReadableError'
            ? 'Camera is busy. Close other camera apps or tabs and click Start camera.'
            : error instanceof DOMException && error.name === 'NotFoundError'
              ? 'No camera found. Reconnect it and click Start camera.'
              : source.value &&
                  error instanceof DOMException &&
                  error.name === 'OverconstrainedError'
                ? 'Selected camera unavailable. Choose another camera and retry.'
                : 'Failed during ' +
                  stage +
                  ' (' +
                  (error instanceof Error ? error.name : 'unknown error') +
                  '). Click Start camera to retry.'
    console.error(error)
  }
}
// Only restore UI choices on a true reload. Camera consent always requires a click.
const restoreKey = 'airchestra.lab.reload.v1'
window.addEventListener('pagehide', () => {
  try {
    if (stream)
      sessionStorage.setItem(
        restoreKey,
        JSON.stringify([
          instrument,
          sound.value,
          height.value,
          travel.value,
          target.value,
          widthControl.value,
          keyHeight.value,
          posture.value,
          horizontal.value,
          tipsOnly.checked,
          curl.value,
        ]),
      )
    else sessionStorage.removeItem(restoreKey)
  } catch {
    /* storage may be disabled */
  }
  stop('page hidden')
})
function restoreAfterReload() {
  try {
    const raw = sessionStorage.getItem(restoreKey)
    sessionStorage.removeItem(restoreKey)
    const navigation = performance.getEntriesByType('navigation')[0] as
      PerformanceNavigationTiming | undefined
    if (!raw || navigation?.type !== 'reload') return
    const [
      selected,
      voice,
      center,
      distance,
      goal,
      savedWidth,
      savedHeight,
      savedPosture,
      savedHorizontal,
      savedTips,
      savedCurl,
    ] = JSON.parse(raw)
    if (!Array.from(instrumentPicker.options).some((o) => o.value === selected)) return
    keyHeight.value = savedHeight ?? keyHeight.defaultValue
    settings.tabletop =
      savedPosture === 'air' ||
      savedPosture === 'palm' ||
      savedPosture === 'desk' ||
      savedPosture === 'flat' ||
      savedPosture === 'hover'
    posture.value = settings.tabletop ? savedPosture : 'upright'
    horizontal.value = savedHorizontal ?? '50'
    settings.tipsOnly = tipsOnly.checked = savedTips === true
    curl.value = savedCurl ?? curl.defaultValue
    curl.dispatchEvent(new Event('input'))
    widthControl.value = savedWidth ?? '100'
    height.value = center
    travel.value = distance
    calibrate()
    sound.value = voice === 'piano' ? 'piano' : 'tone'
    applyInstrument(selected)
    if (Array.from(target.options).some((o) => o.value === goal)) target.value = goal
    get('interruption').textContent = 'page reloaded'
    button.textContent = 'Resume camera'
    status.textContent =
      'Page reloaded. Click Resume camera to restore tracking. Start a new trial if needed.'
  } catch {
    /* optional UI state, never required to play */
  }
}
if (new URLSearchParams(location.search).get('band') === '1') {
  applyInstrument('tabla')
} else if (new URLSearchParams(location.search).get('hover') === '1') {
  sound.value = 'piano'
  posture.value = 'air'
  posture.dispatchEvent(new Event('change'))
} else if (new URLSearchParams(location.search).get('piano') === '1') {
  posture.value = 'palm'
  posture.dispatchEvent(new Event('change'))
}
restoreAfterReload()
