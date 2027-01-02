import type { LoopSeconds, Seconds, Track } from '../contracts/types'

/** TECH_SPEC 9.3: offset = (recordedOffset + strength x (round(recordedOffset / g) x g - recordedOffset))
 *  mod loopDuration, with g = 60 / bpm / 4 (a sixteenth, QUANTIZE_GRID). Computed from the bpm
 *  in `bpm`, never from Tone's Transport. */
export function quantizeOffset(
  recordedOffset: LoopSeconds,
  strength: number,
  bpm: number,
  loopDuration: Seconds,
): LoopSeconds {
  if (strength === 0) return recordedOffset // exactly the recorded value, with no rounding error
  const grid = 60 / bpm / 4
  const snapped = Math.round(recordedOffset / grid) * grid
  const offset = strength === 1 ? snapped : recordedOffset + strength * (snapped - recordedOffset)
  return ((offset % loopDuration) + loopDuration) % loopDuration
}

export function quantizeNotes(
  track: Track,
  strength: number,
  bpm: number,
  loopDuration: Seconds,
): Track {
  if (!Number.isFinite(strength) || strength < 0 || strength > 1) {
    throw new RangeError(`studio: quantize strength must be 0-1, got ${strength}`)
  }
  return {
    ...track,
    quantize: strength,
    notes: track.notes.map((note) => ({
      ...note,
      offset: quantizeOffset(note.recordedOffset, strength, bpm, loopDuration),
    })),
  }
}
