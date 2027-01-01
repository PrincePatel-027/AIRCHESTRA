import { bus } from '../contracts/bus'
import type { InstrumentRack } from '../contracts/api'
import type { Project, Seconds, Track, TrackNote } from '../contracts/types'
import type { StudioClips } from './clips'

export interface StudioPlayback {
  /** Emits what falls in the context-time window [from, to): every unmuted note as a loop
   *  note:on with its bends, the note:off events due in it, and vocal clips through the rack. */
  window(from: Seconds, to: Seconds): void
  /** A track was muted or removed: its loop notes stop now (TASKS L3 done-when). */
  silence(trackId: string): void
  /** The transport stopped or restarted: every loop note stops now and the record is cleared. */
  stopAll(): void
  /** The loop was re-anchored on a BPM change: old-grid notes that have not sounded are
   *  cancelled, sounding ones end normally, and the new grid's notes in [from, to) are emitted. */
  reanchor(from: Seconds, to: Seconds): void
  /** How many emitted loop ids are still tracked (pending, or sounding with a note:off due). */
  readonly size: number
}

/** An emitted loop note. `offTime` is its note:off, held back until the window it falls in so
 *  the rack still knows the voice until then. A one-shot has none, and `forgetAt` instead. */
interface Emitted {
  trackId: string
  onTime: Seconds
  offTime?: Seconds
  forgetAt?: Seconds
}

/** TASKS L3.4 / TECH_SPEC 9.3: apart from the export, the only place loop time becomes context
 *  time (`cycleStart + offset`). The other direction is recorder.ts. */
export function createPlayback(options: {
  project: { current: Project }
  loop: () => { loopStart: Seconds; loopDuration: Seconds }
  clips: Pick<StudioClips, 'peek' | 'prefetch'>
  rack: Pick<InstrumentRack, 'playAudio'>
  now: () => Seconds // ctx.currentTime
}): StudioPlayback {
  const { project, loop, clips, rack, now } = options
  const emitted = new Map<string, Emitted>() // by loop note id
  // Bumped on each re-anchor, so a new-grid note never reuses the id of an old-grid one that
  // may still be sounding (the rack keys its voices by id).
  let grid = 0

  const playNote = (track: Track, note: TrackNote, cycle: number, time: Seconds) => {
    const id = `loop:${track.id}:${note.id}:${cycle}${grid > 0 ? `:${grid}` : ''}`
    bus.emit('note:on', {
      id,
      instrument: track.instrument,
      note: note.note,
      velocity: note.velocity,
      time,
      gain: track.volume, // volume is applied after the velocity curve, not as a softer velocity
      source: 'loop',
    })
    for (const bend of note.bends ?? []) {
      bus.emit('note:bend', {
        instrument: track.instrument,
        noteId: id,
        semitones: bend.semitones,
        time: time + bend.at,
      })
    }
    const entry: Emitted = { trackId: track.id, onTime: time }
    if (note.duration !== undefined) entry.offTime = time + note.duration
    // shortcut: a one-shot's voice rings until its sample ends (L2 keeps it in its table until
    // then) and the rack gives no completion signal, so its id is kept for one loop cycle after
    // the onset, for mute, removeTrack and stop to send it note:off. A sample longer than the
    // loop rings on past that; keep it longer if a real sample does. At most two cycles of each
    // one-shot are kept at once, so the record stays bounded.
    else entry.forgetAt = time + loop().loopDuration
    emitted.set(id, entry)
  }

  const playClip = (track: Track, time: Seconds) => {
    const clip = track.clip
    if (!clip) return
    const buffer = clips.peek(clip.audio)
    if (!buffer) {
      void clips.prefetch(clip.audio) // not decoded yet: this cycle is skipped, the next one plays
      return
    }
    rack.playAudio(buffer, time, track.volume)
  }

  // Onsets in [from, to). Clips are left out on a re-anchor: a clip handed to the rack cannot be
  // withdrawn, so the old-grid one stands and replaying it would double it.
  const emit = (from: Seconds, to: Seconds, withClips: boolean) => {
    const { loopStart, loopDuration } = loop()
    // Cycle -1 is the count-in bar: nothing plays before loopStart.
    const first = Math.max(0, Math.floor((from - loopStart) / loopDuration))
    const last = Math.floor((to - loopStart) / loopDuration)
    for (let cycle = first; cycle <= last; cycle++) {
      const cycleStart = loopStart + cycle * loopDuration
      for (const track of project.current.tracks) {
        if (track.muted) continue
        for (const note of track.notes) {
          if (note.offset >= loopDuration) continue // past a shortened loop: kept, not played
          const time = cycleStart + note.offset
          if (time >= from && time < to) playNote(track, note, cycle, time)
        }
        if (withClips && track.clip) {
          const time = cycleStart + track.clip.offset
          if (time >= from && time < to) playClip(track, time)
        }
      }
    }
  }

  // Sends each note:off due before `to` and forgets one-shots one loop cycle after their onset,
  // so the record holds only notes pending, sounding, or one-shots that may still ring.
  const settle = (to: Seconds) => {
    const t = now()
    for (const [id, entry] of emitted) {
      if (entry.offTime === undefined) {
        if (entry.forgetAt !== undefined && entry.forgetAt <= t) emitted.delete(id)
      } else if (entry.offTime < to) {
        bus.emit('note:off', { id, time: entry.offTime })
        emitted.delete(id)
      }
    }
  }

  // Not sounded yet (onTime >= now): note:cancel, which the rack turns into silence (CONTRACTS
  // bus table). Sounded, with or without a duration: note:off now; for a hit whose sample has
  // already ended the rack has dropped the voice and ignores it.
  const stop = (keep: (id: string, entry: Emitted) => boolean) => {
    const t = now()
    for (const [id, entry] of emitted) {
      if (keep(id, entry)) continue
      bus.emit(entry.onTime >= t ? 'note:cancel' : 'note:off', { id, time: t })
      emitted.delete(id)
    }
  }

  return {
    window(from, to) {
      if (!(to > from)) return
      emit(from, to, true)
      settle(to)
    },

    silence(trackId) {
      stop((_, entry) => entry.trackId !== trackId)
    },

    stopAll() {
      stop(() => false)
    },

    reanchor(from, to) {
      const t = now()
      stop((_, entry) => entry.onTime < t) // cancels exactly the pending, old-grid onsets
      grid++
      if (!(to > from)) return
      emit(from, to, false)
      settle(to)
    },

    get size() {
      return emitted.size
    },
  }
}
