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
  /** The voice ended on its own (source onended), or was replaced: forget it, active or fading. */
  remove(id: string): void
  clear(): void
  /** Voices counted toward MAX_VOICES: active ones plus those fading until their stop. */
  readonly size: number
}

/** A voice whose source may still sound. `ending` is set once its stop is scheduled (note:off, cancel): the gain
 *  ramps from `level` (the voice's level when absent) at `from` to 0 at `to`, and the source stops at `to`. */
interface Entry {
  voice: ScheduledVoice
  ending?: { from: Seconds; to: Seconds; level?: number }
}

/** The value a fading entry's gain has reached at `t`: its starting level until the ramp begins, then linear. */
function levelAt(voice: ScheduledVoice, ending: NonNullable<Entry['ending']>, t: Seconds): number {
  const level = ending.level ?? voice.level
  return t <= ending.from ? level : (level * (ending.to - t)) / (ending.to - ending.from)
}

export function createVoiceTable(now: () => Seconds): VoiceTable {
  // Every voice whose source may still sound, oldest first (a Set keeps insertion order): active voices, and voices
  // fading after note:off or cancel until onended (remove) or their scheduled stop. MAX_VOICES counts all of them.
  const alive = new Set<Entry>()
  // Active voices by id: the only ones release and bend reach, and the first place cancel looks.
  const voices = new Map<string, Entry>()
  // Voices fading after note:off, by id. Only cancel reads it (a cancel after note:off, #72, 8288421469 item 1), so
  // bend, add's replace-in-place and release still see active voices only.
  const releasing = new Map<string, Entry>()

  function forgetReleasing(entry: Entry) {
    if (releasing.get(entry.voice.id) === entry) releasing.delete(entry.voice.id)
  }

  // A fading voice whose scheduled stop has passed is gone, even if no onended reaches us (the theremin has none).
  function prune() {
    const t = now()
    for (const entry of alive)
      if (entry.ending && entry.ending.to <= t) {
        alive.delete(entry)
        forgetReleasing(entry)
      }
  }

  function bendOne(voice: ScheduledVoice, e: PitchBend) {
    const at = startAt(e.time, now())
    if (voice.bendTo) return voice.bendTo(e.semitones, at)
    voice.detune?.setTargetAtTime((voice.cents ?? 0) + 100 * e.semitones, at, BEND_SMOOTH_S)
  }

  // Hold the level first, so the ramp starts where the voice is (no click), then ramp to 0 and stop after it.
  function fadeOut(voice: ScheduledVoice, from: Seconds, to: Seconds, level = voice.level) {
    voice.gain.cancelScheduledValues(from)
    voice.gain.setValueAtTime(level, from)
    voice.gain.linearRampToValueAtTime(0, to)
    voice.stop(to)
  }

  // Take the voice out of the active ones (it stays counted while it fades), then stop it at its start if it has
  // not begun, else fade it over GHOST_FADE_MS.
  function cut(entry: Entry, time: Seconds) {
    const { voice } = entry
    voices.delete(voice.id)
    const plan = planCancel(voice.start, time, now())
    if (plan.kind === 'silent') {
      voice.stop(plan.stopAt)
      entry.ending = { from: plan.stopAt, to: plan.stopAt }
      return
    }
    fadeOut(voice, plan.from, plan.to)
    entry.ending = { from: plan.from, to: plan.to }
  }

  // MAX_VOICES (TECH_SPEC 9.2, 12.6): the oldest voice, active or fading, leaves the count and is faded over
  // GHOST_FADE_MS from now. A fading voice keeps its own fade when that ends sooner: a steal only shortens a fade.
  function steal(entry: Entry) {
    alive.delete(entry)
    forgetReleasing(entry)
    const { voice, ending } = entry
    const t = now()
    if (!ending) return cut(entry, t)
    const to = t + GHOST_FADE_MS / 1000
    if (ending.to <= to) return
    if (t <= voice.start) return voice.stop(voice.start) // not begun: it never sounds
    // Hold the value the running ramp has reached (level before it starts), so the shorter ramp starts there.
    fadeOut(voice, t, to, levelAt(voice, ending, t))
  }

  // A cancel after note:off (the voice is fading in `releasing`). At or before its start it never sounds: stop the
  // source at its start. After it, the same rule as steal: only shorten the fade to GHOST_FADE_MS from the cancel,
  // never lengthen it, and ramp from the value the release has reached, so there is no click.
  function cutReleasing(entry: Entry, time: Seconds) {
    forgetReleasing(entry)
    const { voice, ending } = entry
    if (!ending) return
    const at = startAt(time, now())
    if (at <= voice.start) {
      voice.stop(voice.start)
      entry.ending = { from: voice.start, to: voice.start }
      return
    }
    const to = at + GHOST_FADE_MS / 1000
    if (ending.to <= to) return
    const level = levelAt(voice, ending, at)
    // A cancel inside the release ramp but still ahead of now: cancelling the ramp at `at` would hold the old level
    // until then and step down. Cut the ramp where it is (now, or its own start) and follow it to `at` instead.
    const t0 = Math.min(at, Math.max(now(), ending.from))
    voice.gain.cancelScheduledValues(t0)
    voice.gain.setValueAtTime(levelAt(voice, ending, t0), t0)
    if (at > t0) voice.gain.linearRampToValueAtTime(level, at)
    voice.gain.linearRampToValueAtTime(0, to)
    voice.stop(to)
    // shortcut: before `at` this records `level`, a little below the ramp; only a steal inside that window reads it.
    entry.ending = { from: at, to, level }
  }

  return {
    add(voice) {
      // Re-adding an active id replaces it in place and steals nothing.
      const held = voices.get(voice.id)
      if (held) {
        held.voice = voice
        return
      }
      prune()
      if (alive.size >= MAX_VOICES) {
        const oldest = alive.values().next().value
        if (oldest) steal(oldest)
      }
      const entry: Entry = { voice }
      alive.add(entry)
      voices.set(voice.id, entry)
      // The id now names the new note: a later cancel must not reach the old one still fading under it.
      releasing.delete(voice.id)
    },
    cancel(e) {
      const entry = voices.get(e.id)
      if (entry) return cut(entry, e.time)
      const fading = releasing.get(e.id)
      if (fading) return cutReleasing(fading, e.time)
      // unknown, already cancelled or finished: no-op
    },
    release(e) {
      const entry = voices.get(e.id)
      if (!entry) return
      voices.delete(e.id)
      const { voice } = entry
      const from = Math.max(startAt(e.time, now()), voice.start)
      const to = from + voice.releaseS
      fadeOut(voice, from, to)
      entry.ending = { from, to }
      releasing.set(e.id, entry)
    },
    bend(e) {
      if (e.noteId !== undefined) {
        const voice = voices.get(e.noteId)?.voice
        if (voice && voice.instrument === e.instrument) bendOne(voice, e)
        return
      }
      for (const { voice } of voices.values())
        if (voice.instrument === e.instrument) bendOne(voice, e)
    },
    remove(id) {
      // shortcut: NoteEvent ids are not promised unique; if an id is reused while its old voice still fades, the
      // old voice's onended also forgets the new one. Key by voice if ids are ever reused.
      voices.delete(id)
      releasing.delete(id)
      for (const entry of alive) if (entry.voice.id === id) alive.delete(entry)
    },
    clear() {
      voices.clear()
      releasing.clear()
      alive.clear()
    },
    get size() {
      prune()
      return alive.size
    },
  }
}
