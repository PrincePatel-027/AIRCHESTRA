import {
  DEFAULT_BPM,
  DEFAULT_LOOP_BARS,
  DEFAULT_TIME_SIG,
  QUANTIZE_GRID,
} from '../../../contracts/constants'
import type { Marker, Take } from './tape'

export const beatsPerBar = (DEFAULT_TIME_SIG[0] * 4) / DEFAULT_TIME_SIG[1]
export const barOptions = [1, 2, DEFAULT_LOOP_BARS]
export const lengths = barOptions.map((bars) => (bars * beatsPerBar * 60) / DEFAULT_BPM)
export const minBpm = 60,
  maxBpm = 180
const stepsPerBeat = parseInt(QUANTIZE_GRID, 10) / 4

export type Rhythm = { sync: boolean; bpm: number; bars: number; click: boolean; strength: number }
export const defaults: Rhythm = {
  sync: false,
  bpm: DEFAULT_BPM,
  bars: DEFAULT_LOOP_BARS,
  click: true,
  strength: 0,
}
export const validRhythm = (r: Rhythm) =>
  !!r &&
  typeof r.sync === 'boolean' &&
  typeof r.click === 'boolean' &&
  barOptions.includes(r.bars) &&
  Number.isInteger(r.bpm) &&
  r.bpm >= minBpm &&
  r.bpm <= maxBpm &&
  Number.isFinite(r.strength) &&
  r.strength >= 0 &&
  r.strength <= 1

export function period(rate: number, r: Rhythm) {
  return Math.round((rate * 60 * r.bars * beatsPerBar) / r.bpm)
}
// Derive every boundary from the whole period. Adding rounded beat lengths
// would put the last downbeat out of phase at tempos such as 113 BPM.
export function beatAt(frame: number, length: number, bars: number) {
  // Math.round moves an exact half-sample boundary to the following frame.
  return Math.ceil(((frame + 0.5) * bars * beatsPerBar) / length) - 1
}
export function leadIn(cursor: number, length: number, bars: number, first: boolean) {
  const bar = length / bars
  if (first) return length - Math.round((bars - 1) * bar)
  // Leave at least one beat to prepare for the downstroke.
  const next = Math.ceil((cursor + bar / beatsPerBar) / bar)
  return Math.round(next * bar) - cursor
}
export function clicks(rate: number) {
  const n = Math.max(2, Math.round(rate * 0.005))
  const tone = (hz: number) =>
    Float32Array.from(
      { length: n },
      (_, i) => 0.2 * Math.sin((2 * Math.PI * i * hz) / rate) * Math.sin((Math.PI * i) / n) ** 2,
    )
  const down = tone(2500),
    beat = tone(1500)
  return (cursor: number, length: number, bars: number) => {
    const b = beatAt(cursor, length, bars)
    const i = cursor - Math.round((b * length) / (bars * beatsPerBar))
    return i >= 0 && i < n ? (b % beatsPerBar ? beat : down)[i] : 0
  }
}

export function snap(
  frame: number,
  source: number,
  length: number,
  bars: number,
  strength: number,
) {
  const cells = bars * beatsPerBar * stepsPerBeat
  const phase = frame / source
  const grid = Math.round(phase * cells) / cells
  return Math.round((phase + (grid - phase) * strength) * length) % length
}

type Slice = { from: number; to: number; source: number; attack: number; release: number }
export type Playback = { markers: Take['markers']; read: (frame: number) => number }

// A take is immutable PCM, not a MIDI score. Move the actual attack regions
// with their visual cues. Read at native speed so tempo never changes pitch.
// Index overlapping regions by block, without allocating in the sample loop.
export function arrange(take: Take, length: number, r: Rhythm, rate: number): Playback {
  const { samples, markers } = take
  if (!r.sync || (length === samples.length && !r.strength))
    return { markers, read: (i) => samples[i] }
  const events = new Map<number, Marker[]>()
  const positions = [...markers.keys()].sort((a, b) => a - b)
  const block = 1024
  const bins: Slice[][] = []
  const edge = Math.max(1, Math.round(rate * 0.002))
  function place(source: number, to: number, size: number) {
    const slice = {
      from: to,
      to: to + size,
      source,
      attack: Math.min(edge, size >> 2),
      release: Math.min(edge, size >> 2),
    }
    for (let b = Math.floor(to / block); b * block < slice.to; b++) (bins[b] ??= []).push(slice)
  }
  // Keep any lead-in audio. A take with no cues still plays at native pitch.
  if (positions[0] !== 0) positions.unshift(0)
  for (let i = 0; i < positions.length; i++) {
    const start = positions[i]
    const dest = snap(start, samples.length, length, r.bars, r.strength)
    const hits = markers.get(start)
    if (hits) {
      const group = events.get(dest)
      if (group) group.push(...hits)
      else events.set(dest, [...hits])
    }
    const size = Math.min((positions[i + 1] ?? samples.length) - start, length)
    const first = Math.min(size, length - dest)
    place(start, dest, first)
    if (first < size) place(start + first, 0, size - first)
  }
  return {
    markers: events,
    read(frame) {
      const slices = bins[Math.floor(frame / block)]
      let value = 0
      if (slices)
        for (let j = 0; j < slices.length; j++) {
          const s = slices[j]
          if (frame < s.from || frame >= s.to) continue
          const k = frame - s.from
          const fade =
            k < s.attack
              ? (k + 1) / s.attack
              : s.to - frame < s.release
                ? (s.to - frame) / s.release
                : 1
          value += samples[s.source + k] * fade
        }
      return value
    },
  }
}
