// Sample voices on native Web Audio nodes, velocity layers and curves (TASKS L2.4-L2.5, TECH_SPEC 9.2 voices.ts).
import type { InstrumentDef } from '../contracts/instruments'
import type {
  InstrumentId,
  Midi,
  PlayableInstrumentId,
  Seconds,
  Velocity,
} from '../contracts/types'
import type { ScheduledVoice } from './schedule'

// Lane parameters, TECH_SPEC 12.6 (start values, not shared constants).
export const VEL_LP_MIN_HZ = 800
export const VEL_LP_MAX_HZ = 20000
export const RELEASE_MS: Readonly<Record<PlayableInstrumentId, number>> = {
  keys: 150,
  guitar: 120,
  sitar: 250,
  tabla: 30,
  drumkit: 30,
  theremin: 80,
}

/** How each instrument sounds (TASKS L2.4, TECH_SPEC 9.2): `pad` plays the pad's own file at its own pitch
 *  (tabla, drumkit; never repitched, never bent), `sampler` plays the nearest sampled note detuned to the note
 *  (keys, guitar, sitar), `synth` is the theremin's Tone Synth and has no files. vocal has no notes: its clips go
 *  through rack.playAudio. */
export type VoiceKind = 'pad' | 'sampler' | 'synth'
export const VOICE_KIND: Readonly<Record<PlayableInstrumentId, VoiceKind>> = {
  tabla: 'pad',
  drumkit: 'pad',
  keys: 'sampler',
  guitar: 'sampler',
  sitar: 'sampler',
  theremin: 'synth',
}

const clamp01 = (x: number) => Math.min(1, Math.max(0, x))

/** INSTRUMENTS.md section 2: layer = 1 + number of thresholds <= velocity; [] = one layer. Layer 1 is the softest. */
export function velocityLayer(velocity: Velocity, thresholds: readonly number[]): number {
  return 1 + thresholds.filter((t) => t <= velocity).length
}

/** Lowpass cutoff: VEL_LP_MIN_HZ at velocity 0 up to VEL_LP_MAX_HZ at 1, exponential, so soft hits sound darker. */
export function velocityCutoff(velocity: Velocity): number {
  return VEL_LP_MIN_HZ * (VEL_LP_MAX_HZ / VEL_LP_MIN_HZ) ** clamp01(velocity)
}

export interface SamplePick {
  /** File name under public/samples/<instrument>/. */
  file: string
  /** Detune to reach the note: 100 * (note - root) for a pitched set, 0 for a pad. */
  cents: number
  /** Pads play at their own pitch and ignore note:bend (no repitching). */
  bendable: boolean
}

const PITCHED = /^(\d{3})_v(\d+)\.wav$/

/** Which file plays `note` at `velocity` (INSTRUMENTS.md sections 4 and 6). Pad sets (tabla, drumkit) name files
 *  by the pad whose note matches, and a note with no pad is silent; sampler sets (keys, guitar, sitar) by
 *  zero-padded MIDI number, and the nearest sampled note of the layer plays (the lower one on a tie). null when
 *  the set has no file for the note, and always for the theremin, which has no files. */
export function pickSample(def: InstrumentDef, note: Midi, velocity: Velocity): SamplePick | null {
  const kind = VOICE_KIND[def.id]
  if (kind === 'synth') return null
  const layer = velocityLayer(velocity, def.velocityLayers)
  if (kind === 'pad') {
    const pad = [...def.lines, ...(def.extraNotes ?? [])].find((p) => p.note === note)
    const file = pad && `${pad.id}_v${layer}.wav`
    return file && def.samples.includes(file) ? { file, cents: 0, bendable: false } : null
  }
  let best: { file: string; root: number } | null = null
  for (const file of def.samples) {
    const m = PITCHED.exec(file)
    if (!m || Number(m[2]) !== layer) continue
    const root = Number(m[1])
    if (!best || Math.abs(note - root) < Math.abs(note - best.root)) best = { file, root }
  }
  return best && { file: best.file, cents: 100 * (note - best.root), bendable: true }
}

export interface VoiceSpec {
  id: string
  instrument: InstrumentId
  buffer: AudioBuffer
  /** Clamped start (schedule.startAt). */
  start: Seconds
  /** Linear gain (schedule.noteGain). */
  level: number
  cutoffHz: number
  cents: number
  bendable: boolean
  releaseS: Seconds
  /** The instrument channel. */
  destination: AudioNode
  /** Called once the source has ended, after the voice's nodes are disconnected. */
  onEnded: () => void
}

/** One voice: AudioBufferSourceNode -> BiquadFilterNode (lowpass) -> GainNode -> channel, all on ctx. The gain sits
 *  last so a cancel or release fade is the final stage; the order of a linear chain does not change the sound. */
export function createSampleVoice(ctx: BaseAudioContext, spec: VoiceSpec): ScheduledVoice {
  const source = ctx.createBufferSource()
  source.buffer = spec.buffer
  source.detune.value = spec.cents
  const filter = ctx.createBiquadFilter()
  filter.type = 'lowpass'
  filter.frequency.value = spec.cutoffHz
  const gain = ctx.createGain()
  gain.gain.value = spec.level
  source.connect(filter)
  filter.connect(gain)
  gain.connect(spec.destination)
  source.onended = () => {
    source.disconnect()
    filter.disconnect()
    gain.disconnect()
    spec.onEnded()
  }
  source.start(spec.start)
  return {
    id: spec.id,
    instrument: spec.instrument,
    start: spec.start,
    level: spec.level,
    gain: gain.gain,
    detune: spec.bendable ? source.detune : undefined,
    cents: spec.cents,
    releaseS: spec.releaseS,
    stop: (when) => source.stop(when),
  }
}
