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
  /** The offline export stops onset windows at the loop end. Schedule every finite release still
   *  held by playback, including releases that fall in the export tail, through the selected
   *  note sink. One-shots have no note:off to flush. */
  flushNoteOffs(): void
  /** How many emitted loop ids are still tracked (pending, or sounding with a note:off due). */
  readonly size: number
}

/** How long a sounded one-shot may still ring, independent of the loop length. L2 keeps its voice
 *  until the sample ends and reports no completion, so playback keeps the id this long, for mute,
 *  removeTrack and stop to send it note:off (a note:off after the sample ended is a no-op in L2).
 *  - Longest sample: TECH_SPEC 12.6 SAMPLE_MAX_S, sitar 4.0 s (crash, hat_open, guitar 3.0 s).
 *  - Pads (tabla, drumkit) play at their own pitch (TECH_SPEC 9.2 voices.ts): at most 3.0 s.
 *  - Sampler voices play the nearest file, one every 3 semitones, the lower one on a tie
 *    (INSTRUMENTS 4.3-4.5), and every documented note lies inside the sampled range, so a note is
 *    pitched down by at most 1 semitone: 3.0 s guitar strums last at most 3.0 x 2^(1/12) = 3.18 s.
 *  - A recorded sitar note can carry meend bends (CONTRACTS TrackNote.bends) down across the
 *    whole fretboard: 15 positions, degrees -7 to 7, two octaves = 24 semitones. 1 + 24 = 25
 *    semitones down plays 2^(25/12) = 4.24 times slower: 4.0 x 4.24 = 16.95 s.
 *  Rounded up to 17 s. The theremin has no sample: see playNote. */
export const ONE_SHOT_HOLD_S = 17

/** An emitted loop note. `offTime` is its note:off, held back until the window it falls in so
 *  the rack still knows the voice until then. A one-shot has none, and `forgetAt` instead. */
interface Emitted {
  trackId: string
  theremin: boolean
  onTime: Seconds
  offTime?: Seconds
  releaseSent?: boolean
  forgetAt?: Seconds
}

/** TASKS L3.4 / TECH_SPEC 9.3: apart from the export, the only place loop time becomes context
 *  time (`cycleStart + offset`). The other direction is recorder.ts. */
export function createPlayback(options: {
  project: { current: Pick<Project, 'tracks'> }
  loop: () => { loopStart: Seconds; loopDuration: Seconds }
  clips: Pick<StudioClips, 'peek' | 'prefetch'>
  // Export injects its offline rack. Live playback publishes onto the shared bus by default.
  notes?: Pick<InstrumentRack, 'noteOn' | 'noteOff' | 'bend'>
  rack: Pick<InstrumentRack, 'playAudio'>
  now: () => Seconds // ctx.currentTime
}): StudioPlayback {
  const { project, loop, clips, rack, now } = options
  const emitted = new Map<string, Emitted>() // by loop note id
  // Bumped on each re-anchor, so a new-grid note never reuses the id of an old-grid one that
  // may still be sounding (the rack keys its voices by id).
  let grid = 0

  const notes: Pick<InstrumentRack, 'noteOn' | 'noteOff' | 'bend'> = options.notes ?? {
    noteOn: (e) => bus.emit('note:on', e),
    noteOff: (e) => bus.emit('note:off', e),
    bend: (e) => bus.emit('note:bend', e),
  }

  const playNote = (track: Track, note: TrackNote, cycle: number, time: Seconds) => {
    const id = `loop:${track.id}:${note.id}:${cycle}${grid > 0 ? `:${grid}` : ''}`
    notes.noteOn({
      id,
      instrument: track.instrument,
      note: note.note,
      velocity: note.velocity,
      time,
      gain: track.volume, // volume is applied after the velocity curve, not as a softer velocity
      source: 'loop',
    })
    for (const bend of note.bends ?? []) {
      notes.bend({
        instrument: track.instrument,
        noteId: id,
        semitones: bend.semitones,
        time: time + bend.at,
      })
    }
    const theremin = track.instrument === 'theremin'
    if (theremin) {
      // L2's theremin is monophonic: this note:on takes the synth over and L2 drops the earlier
      // id, so an earlier theremin one-shot has nothing left to release.
      for (const [old, e] of emitted) if (e.theremin && e.offTime === undefined) emitted.delete(old)
    }
    const entry: Emitted = { trackId: track.id, theremin, onTime: time }
    if (note.duration !== undefined) entry.offTime = time + note.duration
    // A theremin one-shot holds the synth until released or taken over, so it has no time bound;
    // at most one is kept. Any other one-shot: ONE_SHOT_HOLD_S, so per one-shot note at most
    // ceil(ONE_SHOT_HOLD_S / loopDuration) + 1 cycles are kept and the record stays bounded.
    else if (!theremin) entry.forgetAt = time + ONE_SHOT_HOLD_S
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

  // Sends each note:off due before `to` and forgets one-shots ONE_SHOT_HOLD_S after their onset,
  // so the record holds only notes pending, sounding, or one-shots that may still ring.
  const settle = (to: Seconds) => {
    const t = now()
    for (const [id, entry] of emitted) {
      if (entry.releaseSent) {
        if (entry.onTime < t) emitted.delete(id)
      } else if (entry.offTime === undefined) {
        if (entry.forgetAt !== undefined && entry.forgetAt <= t) emitted.delete(id)
      } else if (entry.offTime < to) {
        // Look-ahead can schedule both edges before the attack. Preserve the
        // live id for cancellation until onset. Offline never needs a cancel.
        if (!options.notes && entry.onTime >= t) entry.releaseSent = true
        else emitted.delete(id)
        notes.noteOff({ id, time: entry.offTime })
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
      emitted.delete(id)
      if (entry.onTime >= t) bus.emit('note:cancel', { id, time: t })
      else if (!entry.releaseSent) bus.emit('note:off', { id, time: t })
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

    flushNoteOffs() {
      for (const [id, entry] of emitted) {
        if (entry.offTime === undefined || entry.releaseSent) continue
        notes.noteOff({ id, time: entry.offTime })
        emitted.delete(id)
      }
    },

    get size() {
      return emitted.size
    },
  }
}
