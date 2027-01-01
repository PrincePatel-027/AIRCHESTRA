import { bus } from '../contracts/bus'
import type { InstrumentRack } from '../contracts/api'
import type { Project, Seconds, Track, TrackNote } from '../contracts/types'
import type { StudioClips } from './clips'

export interface StudioPlayback {
  /** Emits what falls in the context-time window [from, to): every unmuted note as a loop
   *  note:on, its note:off and bends, and vocal clips through the rack. */
  window(from: Seconds, to: Seconds): void
}

/** TASKS L3.4 / TECH_SPEC 9.3: apart from the export, the only place loop time becomes context
 *  time (`cycleStart + offset`). The other direction is recorder.ts. */
export function createPlayback(options: {
  project: { current: Pick<Project, 'tracks'> }
  loop: () => { loopStart: Seconds; loopDuration: Seconds }
  clips: Pick<StudioClips, 'peek' | 'prefetch'>
  // Export uses a separate rack. Only live playback publishes onto the shared bus.
  notes?: Pick<InstrumentRack, 'noteOn' | 'noteOff' | 'bend'>
  rack: Pick<InstrumentRack, 'playAudio'>
}): StudioPlayback {
  const { project, loop, clips, rack } = options

  const notes: Pick<InstrumentRack, 'noteOn' | 'noteOff' | 'bend'> = options.notes ?? {
    noteOn: (e) => bus.emit('note:on', e),
    noteOff: (e) => bus.emit('note:off', e),
    bend: (e) => bus.emit('note:bend', e),
  }

  const playNote = (track: Track, note: TrackNote, cycle: number, time: Seconds) => {
    const id = `loop:${track.id}:${note.id}:${cycle}`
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
    if (note.duration !== undefined) notes.noteOff({ id, time: time + note.duration })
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

  return {
    window(from, to) {
      if (!(to > from)) return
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
          if (track.clip && track.clip.offset < loopDuration) {
            const time = cycleStart + track.clip.offset
            if (time >= from && time < to) playClip(track, time)
          }
        }
      }
    },
  }
}
