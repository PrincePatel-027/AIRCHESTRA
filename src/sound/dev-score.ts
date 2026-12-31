// Pure parts of the L2 dev page (src/sound/dev.html): key map, the two-bar offline score, the cancel check.
import { DEFAULT_KEY, DEFAULT_SCALE, GHOST_FADE_MS } from '../contracts/constants'
import type { InstrumentRack } from '../contracts/api'
import { INSTRUMENTS, degreeToMidi } from '../contracts/instruments'
import type { Midi, PlayableInstrumentId, Seconds, Velocity } from '../contracts/types'

/** Digit keys 1-6 pick these, in TASKS L2.4 order. */
export const DEV_INSTRUMENTS: readonly PlayableInstrumentId[] = [
  'tabla',
  'drumkit',
  'keys',
  'guitar',
  'sitar',
  'theremin',
]

/** Letter keys, in the order they play an instrument's notes. */
export const LETTERS = 'asdfghjkl;qwertyuio'

const degrees = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) =>
    degreeToMidi(DEFAULT_KEY, DEFAULT_SCALE, from + i),
  )

/** The notes the letter keys play for an instrument (default key and scale). */
export function devNotes(id: PlayableInstrumentId): Midi[] {
  const def = INSTRUMENTS[id]
  switch (id) {
    case 'tabla':
    case 'drumkit':
      // Every fixed note: the pads in INSTRUMENTS order, then tabla's dha.
      return [...def.lines, ...(def.extraNotes ?? [])].flatMap((p) =>
        p.note === undefined ? [] : [p.note],
      )
    case 'keys':
      return degrees(0, 14) // the 15 pads (INSTRUMENTS.md 4.3)
    case 'guitar':
    case 'sitar':
      return degrees(-7, 7) // tonic of octave 3 to tonic of octave 5
    case 'theremin':
      return degrees(0, 0) // the base note; arrows bend it
  }
}

/** Key that plays the vocal test clip (vocal has no notes: L4 records real takes, so the page synthesises one). */
export const VOCAL_KEY = 'v'
export const VOCAL_CLIP = { seconds: 1, hz: 220, peak: 0.5, fadeS: 0.02 } as const

/** A one-second sung "aah" stand-in: 220 Hz with three harmonics and a 5 Hz vibrato, peak VOCAL_CLIP.peak,
 *  20 ms linear fades so it starts and ends at zero. */
export function vocalTestClip(sampleRate: number): Float32Array<ArrayBuffer> {
  const { seconds, hz, peak, fadeS } = VOCAL_CLIP
  const n = Math.round(seconds * sampleRate)
  const out = new Float32Array(n)
  let phase = 0
  for (let i = 0; i < n; i++) {
    const t = i / sampleRate
    phase += (2 * Math.PI * hz * 2 ** ((0.3 * Math.sin(2 * Math.PI * 5 * t)) / 12)) / sampleRate
    const fade = Math.min(1, i / (fadeS * sampleRate), (n - 1 - i) / (fadeS * sampleRate))
    // Harmonic weights 1 + 0.5 + 0.25 sum to 1.75, so peak / 1.75 keeps |x| <= peak.
    const x = Math.sin(phase) + 0.5 * Math.sin(2 * phase) + 0.25 * Math.sin(3 * phase)
    out[i] = (peak / 1.75) * x * fade
  }
  return out
}

export interface ScoreNote {
  instrument: PlayableInstrumentId
  note: Midi
  velocity: Velocity
  time: Seconds
  duration: Seconds
  /** note:bend events, `at` seconds after the note starts. */
  bends?: { at: Seconds; semitones: number }[]
}

/** Two 4/4 bars at `bpm` with every instrument, starting at `lead` seconds: bar 1 drumkit, tabla and keys,
 *  bar 2 guitar strum, a sitar meend and a theremin glide, soft and hard hits mixed. */
export function twoBarScore(
  bpm: number,
  lead: Seconds = 0.1,
): { notes: ScoreNote[]; end: Seconds } {
  const beat = 60 / bpm
  const t = (b: number) => lead + b * beat
  const notes: ScoreNote[] = []
  const add = (n: ScoreNote) => notes.push(n)
  for (let b = 0; b < 4; b++) {
    add({ instrument: 'drumkit', note: b % 2 ? 38 : 36, velocity: 0.9, time: t(b), duration: beat })
    add({ instrument: 'drumkit', note: 42, velocity: 0.3, time: t(b + 0.5), duration: beat / 2 })
    add({
      instrument: 'tabla',
      note: b % 2 ? 61 : 60,
      velocity: b === 0 ? 0.9 : 0.4,
      time: t(b),
      duration: beat,
    })
    add({
      instrument: 'keys',
      note: degreeToMidi(DEFAULT_KEY, DEFAULT_SCALE, b * 2),
      velocity: 0.2 + 0.2 * b,
      time: t(b),
      duration: beat * 0.9,
    })
  }
  ;[48, 52, 55, 60, 64, 67].forEach((note, i) =>
    add({ instrument: 'guitar', note, velocity: 0.8, time: t(4 + i * 0.03), duration: beat * 2 }),
  )
  add({
    instrument: 'sitar',
    note: 60,
    velocity: 0.9,
    time: t(6),
    duration: beat * 2,
    bends: [0.25, 0.5, 0.75].map((f, i) => ({ at: f * beat * 2, semitones: i + 1 })),
  })
  add({
    instrument: 'theremin',
    note: 60,
    velocity: 0.8,
    time: t(4),
    duration: beat * 4,
    bends: Array.from({ length: 16 }, (_, i) => ({
      at: (i * beat) / 4,
      semitones: 7 * Math.sin(i / 3),
    })),
  })
  return { notes, end: t(8) }
}

/** The cancel check of the TASKS L2 done-when: a keys note cancelled at its start, and one cancelled later. */
export const CANCEL_CHECK = {
  silent: { time: 0.5, cancel: 0.5 },
  faded: { time: 1.0, cancel: 1.3 },
  length: 2.0,
} as const

export interface CancelResult {
  /** Measured lag of the output behind the schedule, from the faded note's onset. */
  delay: Seconds
  /** Peak of the output from the silent note's start to the faded note's start: 0 if it never sounded. */
  silentPeak: number
  /** Peak from the end of the fade (+1 ms) to the end: 0 if it faded to silence. */
  afterFadePeak: number
  /** Largest sample-to-sample step inside the fade, and in the 20 ms before it. A click is a fade step much
   *  larger than the steps of the note itself. */
  fadeStep: number
  noteStep: number
  /** fadeStep more than twice noteStep. shortcut: a heuristic for the dev page; listening is still the check. */
  click: boolean
  /** The later-cancelled note was heard before its cancel (its attack is not hidden). */
  sounded: boolean
}

export function analyseCancel(samples: Float32Array, sampleRate: number): CancelResult {
  const at = (s: Seconds) => Math.min(samples.length, Math.max(0, Math.round(s * sampleRate)))
  const peak = (from: Seconds, to: Seconds) => {
    let p = 0
    for (let i = at(from); i < at(to); i++) p = Math.max(p, Math.abs(samples[i]))
    return p
  }
  const step = (from: Seconds, to: Seconds) => {
    let s = 0
    for (let i = Math.max(1, at(from)); i < at(to); i++)
      s = Math.max(s, Math.abs(samples[i] - samples[i - 1]))
    return s
  }
  const { silent, faded, length } = CANCEL_CHECK
  // The output lags the schedule by the limiter's look-ahead (Chromium's DynamicsCompressorNode delays by about
  // 6 ms), so every window is shifted by the measured onset delay of the faded note.
  let first = at(faded.time)
  while (first < samples.length && samples[first] === 0) first++
  const delay = first < samples.length ? first / sampleRate - faded.time : 0
  const cancel = faded.cancel + delay
  const fadeEnd = cancel + GHOST_FADE_MS / 1000
  const fadeStep = step(cancel, fadeEnd + 0.001)
  const noteStep = step(cancel - 0.02, cancel)
  return {
    delay,
    silentPeak: peak(silent.time, faded.time + delay),
    afterFadePeak: peak(fadeEnd + 0.001, length),
    fadeStep,
    noteStep,
    click: fadeStep > 2 * noteStep,
    sounded: peak(faded.time + delay, cancel) > 0,
  }
}

/** The offline render gate (review of PR #15): load every requested instrument, then schedule and render. Any load
 *  failure aborts the render, so a partial, theremin-only or silent mix is never scheduled, labelled or played as
 *  the two-bar or cancel check. The rack is disposed either way. */
export async function renderWhenLoaded<R extends Pick<InstrumentRack, 'load' | 'dispose'>>(
  ctx: Pick<OfflineAudioContext, 'startRendering'>,
  rack: R,
  want: readonly PlayableInstrumentId[],
  build: (r: R) => void,
): Promise<AudioBuffer> {
  try {
    const results = await Promise.allSettled(want.map((id) => rack.load([id])))
    const failed = want.flatMap((id, i) => {
      const result = results[i]
      return result.status === 'rejected' ? [`${id} (${String(result.reason)})`] : []
    })
    if (failed.length > 0) throw new Error(`render aborted, not loaded: ${failed.join(', ')}`)
    build(rack)
    return await ctx.startRendering()
  } finally {
    rack.dispose()
  }
}
