// Scheduling, cancel and bend for sounding voices (TASKS L2.3, TECH_SPEC 9.2). Pure planning plus a voice table.
import { GHOST_FADE_MS } from '../contracts/constants'
import type { InstrumentId, NoteCancel, NoteOff, PitchBend, Seconds } from '../contracts/types'

// Lane parameters, TECH_SPEC 12.6 (start values, not shared constants).
export const VEL_GAIN_FLOOR = 0.1
export const BEND_SMOOTH_S = 0.01
export const MAX_VOICES = 32 // per rack; the oldest voice is stolen with a GHOST_FADE_MS fade

const clamp01 = (x: number) => Math.min(1, Math.max(0, x))

/** When a note or change scheduled for `time` really starts: `event.time`, or now when that is already past. */
export const startAt = (time: Seconds, now: Seconds): Seconds => Math.max(time, now)

/** Linear voice gain: the velocity curve first, then `NoteEvent.gain` (track volume, absent = 1). */
export function noteGain(velocity: number, gain = 1): number {
  const v = clamp01(velocity)
  return (VEL_GAIN_FLOOR + (1 - VEL_GAIN_FLOOR) * v * v) * clamp01(gain)
}

export type CancelPlan =
  /** The cancel lands at or before the voice starts: stop it at its start, so it never sounds. */
  | { kind: 'silent'; stopAt: Seconds }
  /** The voice is already sounding at the (clamped) cancel time: ramp to 0 over GHOST_FADE_MS, then stop. */
  | { kind: 'fade'; from: Seconds; to: Seconds }

/** `start` is the voice's own clamped start. A cancel that arrives after its time has passed is clamped to now,
 *  so a voice that already began is faded instead of cut (no click; its attack was heard). */
export function planCancel(start: Seconds, cancelTime: Seconds, now: Seconds): CancelPlan {
  const at = startAt(cancelTime, now)
  if (at <= start) return { kind: 'silent', stopAt: start }
  return { kind: 'fade', from: at, to: at + GHOST_FADE_MS / 1000 }
}

/** What the table needs from a voice; voices.ts builds these on native nodes. */
export interface ScheduledVoice {
  readonly id: string
  readonly instrument: InstrumentId
  /** Clamped start, from startAt. */
  readonly start: Seconds
  /** Peak linear gain, from noteGain. */
  readonly level: number
  readonly gain: AudioParam
  /** Cents; absent for a voice that cannot bend (one-shot pads). */
  readonly detune?: AudioParam
  /** Cents the voice is already detuned by to reach its note (sampler voices); a bend adds to it. Absent = 0. */
  readonly cents?: number
  /** A voice that bends by its own means (the theremin's portamento glide) instead of `detune`. */
  readonly bendTo?: (semitones: number, time: Seconds) => void
  /** Fade length on note:off (RELEASE_MS of the instrument), in seconds. */
  readonly releaseS: Seconds
  stop(when: Seconds): void
}

export interface VoiceTable {
  add(voice: ScheduledVoice): void
  cancel(e: NoteCancel): void
  /** note:off: fade over the voice's releaseS from e.time (clamped, never before its start), then stop. */
  release(e: NoteOff): void
  bend(e: PitchBend): void
  /** The voice ended on its own (source onended): forget it. */
  remove(id: string): void
  clear(): void
  readonly size: number
}

export function createVoiceTable(now: () => Seconds): VoiceTable {
  const voices = new Map<string, ScheduledVoice>()

  function bendOne(voice: ScheduledVoice, e: PitchBend) {
    const at = startAt(e.time, now())
    if (voice.bendTo) return voice.bendTo(e.semitones, at)
    voice.detune?.setTargetAtTime((voice.cents ?? 0) + 100 * e.semitones, at, BEND_SMOOTH_S)
  }

  // Hold the level first, so the ramp starts where the voice is (no click), then ramp to 0 and stop after it.
  function fadeOut(voice: ScheduledVoice, from: Seconds, to: Seconds) {
    voice.gain.cancelScheduledValues(from)
    voice.gain.setValueAtTime(voice.level, from)
    voice.gain.linearRampToValueAtTime(0, to)
    voice.stop(to)
  }

  // Forget the voice, then stop it at its start if it has not begun, else fade it over GHOST_FADE_MS.
  function cut(voice: ScheduledVoice, time: Seconds) {
    voices.delete(voice.id)
    const plan = planCancel(voice.start, time, now())
    if (plan.kind === 'silent') {
      voice.stop(plan.stopAt)
      return
    }
    fadeOut(voice, plan.from, plan.to)
  }

  return {
    add(voice) {
      // MAX_VOICES: the Map keeps insertion order, so its first entry is the oldest voice; steal it now.
      // shortcut: a voice already fading after note:off or cancel has left the table and is not counted; it stops
      // by itself within RELEASE_MS (at most 250 ms). Count those too if the bench shows graph growth.
      if (!voices.has(voice.id) && voices.size >= MAX_VOICES) {
        const oldest = voices.values().next().value
        if (oldest) cut(oldest, now())
      }
      voices.set(voice.id, voice)
    },
    cancel(e) {
      const voice = voices.get(e.id)
      if (!voice) return // unknown or already finished: no-op
      cut(voice, e.time)
    },
    release(e) {
      const voice = voices.get(e.id)
      if (!voice) return
      voices.delete(e.id)
      const from = Math.max(startAt(e.time, now()), voice.start)
      fadeOut(voice, from, from + voice.releaseS)
    },
    bend(e) {
      if (e.noteId !== undefined) {
        const voice = voices.get(e.noteId)
        if (voice && voice.instrument === e.instrument) bendOne(voice, e)
        return
      }
      for (const voice of voices.values()) if (voice.instrument === e.instrument) bendOne(voice, e)
    },
    remove(id) {
      voices.delete(id)
    },
    clear() {
      voices.clear()
    },
    get size() {
      return voices.size
    },
  }
}
