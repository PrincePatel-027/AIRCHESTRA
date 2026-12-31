// The L2 dev page (TASKS L2 done-when): plays every instrument from the keyboard on the live rack, and renders
// two bars plus the cancel check through createInstruments on an OfflineAudioContext. Not part of the app build.
import * as Tone from 'tone'
import { bus } from '../contracts/bus'
import { DEFAULT_BPM, SAMPLE_RATE } from '../contracts/constants'
import { INSTRUMENTS } from '../contracts/instruments'
import type { InstrumentRack } from '../contracts/api'
import type { PlayableInstrumentId, SoundStatus } from '../contracts/types'
import {
  CANCEL_CHECK,
  DEV_INSTRUMENTS,
  LETTERS,
  VOCAL_KEY,
  analyseCancel,
  devNotes,
  renderWhenLoaded,
  twoBarScore,
  vocalTestClip,
  type ScoreNote,
} from './dev-score'
import { createInstruments, startSound } from './index'
import { noteGain } from './schedule'
import { pickSample, velocityCutoff, velocityLayer } from './voices'

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const logEl = $<HTMLDivElement>('log')
function log(line: string) {
  logEl.textContent += `${line}\n`
  logEl.scrollTop = logEl.scrollHeight
}

const status = new Map<PlayableInstrumentId, SoundStatus>()
let current: PlayableInstrumentId = 'tabla'
let ctx: AudioContext | null = null
let liveRack: InstrumentRack | null = null
let vocalClip: AudioBuffer | null = null
let counter = 0
const held = new Map<string, { id: string; instrument: PlayableInstrumentId }>()
let bendSemitones = 0

const noteName = (m: number) =>
  ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'][m % 12] +
  (Math.floor(m / 12) - 1)

function render() {
  const rows = DEV_INSTRUMENTS.map((id, i) => {
    const s = status.get(id)
    const text = s ? s.state + (s.state === 'error' ? `: ${s.error}` : '') : 'not loaded'
    const keys = devNotes(id)
      .map((m, k) => `${LETTERS[k]}=${id === 'tabla' || id === 'drumkit' ? m : noteName(m)}`)
      .join(' ')
    return `<tr class="${id === current ? 'current' : ''}"><td>${i + 1}</td><td>${id}</td><td>${text}</td><td>${keys}</td></tr>`
  })
  $<HTMLTableSectionElement>('instruments').innerHTML = rows.join('')
  $<HTMLButtonElement>('retry').disabled = ![...status.values()].some((s) => s.state === 'error')
}

/** What the rack will do for this note: file, layer, cutoff, gain (T-L2-02 asks the log to show them). */
function describe(instrument: PlayableInstrumentId, note: number, velocity: number) {
  const def = INSTRUMENTS[instrument]
  const pick = pickSample(def, note, velocity)
  const file = pick ? `${pick.file} ${pick.cents >= 0 ? '+' : ''}${pick.cents} ct` : 'synth'
  const layer = velocityLayer(velocity, def.velocityLayers)
  return `${instrument} ${note} v=${velocity.toFixed(2)} layer ${layer} ${file} lp ${Math.round(velocityCutoff(velocity))} Hz gain ${noteGain(velocity).toFixed(3)}`
}

async function start() {
  if (ctx) return
  // A standalone dev page may create its own context (AGENTS rule 4); Tone runs on it, as main.ts wires it.
  ctx = new AudioContext({ sampleRate: SAMPLE_RATE, latencyHint: 'interactive' })
  Tone.setContext(ctx)
  await ctx.resume()
  bus.on('sound:status', (s) => {
    if (s.instrument === 'vocal') return
    status.set(s.instrument, s)
    log(`sound:status ${s.instrument} ${s.state}${s.error ? ` (${s.error})` : ''}`)
    render()
  })
  liveRack = await startSound(ctx)
  for (const instrument of DEV_INSTRUMENTS) bus.emit('instrument:select', { instrument })
  $<HTMLButtonElement>('offline').disabled = false
  $<HTMLButtonElement>('vocal').disabled = false
  $<HTMLButtonElement>('start').disabled = true
  log(`live context ${ctx.sampleRate} Hz, base latency ${(ctx.baseLatency * 1000).toFixed(1)} ms`)
}

function noteOn(key: string, soft: boolean) {
  if (!ctx) return
  const index = LETTERS.indexOf(key)
  const note = devNotes(current)[index]
  if (note === undefined || held.has(key)) return
  const velocity = soft ? 0.25 : Number($<HTMLInputElement>('velocity').value)
  const id = `dev-${++counter}`
  held.set(key, { id, instrument: current })
  bendSemitones = 0
  bus.emit('note:on', {
    id,
    instrument: current,
    note,
    velocity,
    time: ctx.currentTime,
    source: 'keyboard',
  })
  log(describe(current, note, velocity))
}

function noteOff(key: string) {
  const h = held.get(key)
  if (!h || !ctx) return
  held.delete(key)
  bus.emit('note:off', { id: h.id, time: ctx.currentTime })
}

/** Vocal has no notes: play the synthesised test clip through rack.playAudio, as L3 plays a vocal track. */
function playVocal() {
  if (!ctx || !liveRack) return
  if (!vocalClip) {
    const samples = vocalTestClip(ctx.sampleRate)
    vocalClip = ctx.createBuffer(1, samples.length, ctx.sampleRate)
    vocalClip.copyToChannel(samples, 0)
  }
  const gain = Number($<HTMLInputElement>('velocity').value)
  liveRack.playAudio(vocalClip, ctx.currentTime, gain)
  log(`vocal clip ${vocalClip.duration.toFixed(2)} s via rack.playAudio gain ${gain.toFixed(2)}`)
}

function bend(delta: number) {
  if (!ctx) return
  const h = [...held.values()].find((n) => n.instrument === 'sitar' || n.instrument === 'theremin')
  if (!h) return
  bendSemitones += delta
  bus.emit('note:bend', {
    instrument: h.instrument,
    noteId: h.id,
    semitones: bendSemitones,
    time: ctx.currentTime,
  })
  log(`note:bend ${h.instrument} ${bendSemitones.toFixed(2)} st`)
}

window.addEventListener('keydown', (e) => {
  if (e.repeat || e.target instanceof HTMLInputElement) return
  const digit = Number(e.key)
  if (digit >= 1 && digit <= DEV_INSTRUMENTS.length) {
    current = DEV_INSTRUMENTS[digit - 1]
    render()
    return
  }
  if (e.key.toLowerCase() === VOCAL_KEY) {
    playVocal()
    return
  }
  if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
    e.preventDefault()
    bend(e.key === 'ArrowUp' ? 0.5 : -0.5)
    return
  }
  noteOn(e.key.toLowerCase(), e.shiftKey)
})
window.addEventListener('keyup', (e) => noteOff(e.key.toLowerCase()))

$<HTMLInputElement>('volume').addEventListener('input', (e) => {
  if (!ctx) return
  const value = Number((e.target as HTMLInputElement).value)
  bus.emit('control', { instrument: current, param: 'volume', value, time: ctx.currentTime })
})

$<HTMLButtonElement>('vocal').addEventListener('click', playVocal)

$<HTMLButtonElement>('retry').addEventListener('click', () => {
  for (const [instrument, s] of status)
    if (s.state === 'error') bus.emit('instrument:select', { instrument })
})

function schedule(r: InstrumentRack, n: ScoreNote, id: string) {
  r.noteOn({
    id,
    instrument: n.instrument,
    note: n.note,
    velocity: n.velocity,
    time: n.time,
    source: 'loop',
  })
  for (const b of n.bends ?? [])
    r.bend({ instrument: n.instrument, noteId: id, semitones: b.semitones, time: n.time + b.at })
  r.noteOff({ id, time: n.time + n.duration })
}

/** Builds a rack on a fresh OfflineAudioContext, loads every wanted instrument, schedules, renders. A load failure
 *  rejects (renderWhenLoaded), so nothing partial is rendered or played. */
async function renderOffline(
  seconds: number,
  build: (r: InstrumentRack) => void,
  want: PlayableInstrumentId[],
) {
  const offline = new OfflineAudioContext(2, Math.ceil(seconds * SAMPLE_RATE), SAMPLE_RATE)
  const r = await createInstruments(offline)
  const t0 = performance.now()
  const buffer = await renderWhenLoaded(offline, r, want, build)
  log(
    `offline: loaded and rendered ${seconds.toFixed(2)} s in ${(performance.now() - t0).toFixed(0)} ms (plain OfflineAudioContext.startRendering)`,
  )
  return buffer
}

async function runOffline(live: AudioContext) {
  const score = twoBarScore(DEFAULT_BPM)
  const mix = await renderOffline(
    score.end + 1,
    (r) => score.notes.forEach((n, i) => schedule(r, n, `s${i}`)),
    [...DEV_INSTRUMENTS],
  )

  const check = await renderOffline(
    CANCEL_CHECK.length,
    (r) => {
      const { silent, faded } = CANCEL_CHECK
      const on = (id: string, time: number) =>
        r.noteOn({ id, instrument: 'keys', note: 60, velocity: 0.9, time, source: 'loop' })
      on('silent', silent.time)
      r.cancel({ id: 'silent', time: silent.cancel })
      on('faded', faded.time)
      r.cancel({ id: 'faded', time: faded.cancel })
    },
    ['keys'],
  )
  const c = analyseCancel(check.getChannelData(0), check.sampleRate)
  if (!c.sounded)
    log('cancel check NOT VALID: the later-cancelled keys note never sounded (keys not loaded?)')
  log(
    `cancel check (output lag ${(c.delay * 1000).toFixed(2)} ms): at-start peak ${c.silentPeak.toExponential(2)} (0 = never sounded); faded note sounded ${c.sounded}; ` +
      `after-fade peak ${c.afterFadePeak.toExponential(2)} (0 = silent); fade step ${c.fadeStep.toExponential(2)} vs note step ${c.noteStep.toExponential(2)} (click ${c.click})`,
  )

  const left = mix.getChannelData(0)
  let peak = 0
  for (const x of left) peak = Math.max(peak, Math.abs(x))
  log(`offline: two-bar render peak ${peak.toFixed(3)} (0 = silent: no instrument rendered)`)

  const source = live.createBufferSource()
  source.buffer = mix
  source.connect(live.destination)
  source.start()
  log('offline: playing the two-bar render')
}

$<HTMLButtonElement>('offline').addEventListener('click', () => {
  if (!ctx) return
  runOffline(ctx).catch((error: unknown) =>
    log(`offline: ${error instanceof Error ? error.message : String(error)}; nothing played`),
  )
})

$<HTMLButtonElement>('start').addEventListener('click', () => {
  start().catch((error: unknown) => log(`start failed: ${String(error)}`))
})
render()
