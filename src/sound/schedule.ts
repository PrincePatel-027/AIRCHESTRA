// Scheduling, cancel and bend for sounding voices (TASKS L2.3, TECH_SPEC 9.2). Pure planning plus a voice table.
import { GHOST_FADE_MS } from '../contracts/constants'
import type { InstrumentId, NoteCancel, PitchBend, Seconds } from '../contracts/types'

// Lane parameters, TECH_SPEC 12.6 (start values, not shared constants).
export const VEL_GAIN_FLOOR = 0.1
export const BEND_SMOOTH_S = 0.01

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

/** What the table needs from a voice; L2.4 builds these on native nodes. */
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
  stop(when: Seconds): void
}

export interface VoiceTable {
  add(voice: ScheduledVoice): void
  cancel(e: NoteCancel): void
  bend(e: PitchBend): void
  clear(): void
  readonly size: number
}

export function createVoiceTable(now: () => Seconds): VoiceTable {
  const voices = new Map<string, ScheduledVoice>()

  function bendOne(voice: ScheduledVoice, e: PitchBend) {
    voice.detune?.setTargetAtTime(100 * e.semitones, startAt(e.time, now()), BEND_SMOOTH_S)
  }

  return {
    add(voice) {
      voices.set(voice.id, voice)
    },
    cancel(e) {
      const voice = voices.get(e.id)
      if (!voice) return // unknown or already finished: no-op
      voices.delete(e.id)
      const plan = planCancel(voice.start, e.time, now())
      if (plan.kind === 'silent') {
        voice.stop(plan.stopAt)
        return
      }
      voice.gain.cancelScheduledValues(plan.from)
      voice.gain.setValueAtTime(voice.level, plan.from)
      voice.gain.linearRampToValueAtTime(0, plan.to)
      voice.stop(plan.to)
    },
    bend(e) {
      if (e.noteId !== undefined) {
        const voice = voices.get(e.noteId)
        if (voice && voice.instrument === e.instrument) bendOne(voice, e)
        return
      }
      for (const voice of voices.values()) if (voice.instrument === e.instrument) bendOne(voice, e)
    },
    clear() {
      voices.clear()
    },
    get size() {
      return voices.size
    },
  }
}
