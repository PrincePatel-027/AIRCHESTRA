import { bus } from '../contracts/bus'
import type { LoopSeconds, NoteEvent, Seconds, TrackNote } from '../contracts/types'
import type { StudioTracks } from './tracks'
import type { StudioUndo } from './undo'

/** Context time to loop time, the one place that direction is computed (CONTRACTS "Time").
 *  The other direction is `cycleStart + offset` in playback.ts. */
export function toLoopTime(time: Seconds, loopStart: Seconds, loopDuration: Seconds): LoopSeconds {
  return (((time - loopStart) % loopDuration) + loopDuration) % loopDuration
}

const RECORDED_SOURCES: readonly NoteEvent['source'][] = ['gesture', 'keyboard']

interface Recorded {
  trackId: string
  onTime: Seconds // context time of the note:on, to turn later events into durations and bend times
  ended: boolean
}

export interface StudioRecorder {
  start(): void // begins a pass; a second call while recording does nothing
  finish(): void // ends the pass: each track's notes become one undoable take
}

export function createRecorder(options: {
  tracks: Pick<StudioTracks, 'armed' | 'edit'>
  loop: () => { loopStart: Seconds; loopDuration: Seconds }
  undo: StudioUndo
}): StudioRecorder {
  const { tracks, loop, undo } = options
  let listening: VoidFunction[] = []
  let recorded = new Map<string, Recorded>() // by note id, for this pass only
  let take = new Map<string, string[]>() // track id -> ids this pass added, in order

  const editNote = (
    noteId: string,
    change: (note: TrackNote, entry: Recorded) => TrackNote | undefined,
  ) => {
    const entry = recorded.get(noteId)
    if (!entry) return
    const found = tracks.edit(entry.trackId, (track) => ({
      ...track,
      notes: track.notes.flatMap((note) => {
        if (note.id !== noteId) return [note]
        const next = change(note, entry)
        return next ? [next] : []
      }),
    }))
    if (!found) recorded.delete(noteId) // the track was removed during the pass
  }

  const onNoteOn = (e: NoteEvent) => {
    if (!RECORDED_SOURCES.includes(e.source)) return
    const track = tracks.armed()
    if (!track || track.instrument !== e.instrument || recorded.has(e.id)) return
    const { loopStart, loopDuration } = loop()
    if (e.time < loopStart) return // the count-in bar is not part of the loop
    const offset = toLoopTime(e.time, loopStart, loopDuration)
    const note: TrackNote = {
      id: e.id,
      note: e.note,
      velocity: e.velocity,
      offset,
      recordedOffset: offset,
    }
    if (!tracks.edit(track.id, (t) => ({ ...t, notes: [...t.notes, note] }))) return
    recorded.set(e.id, { trackId: track.id, onTime: e.time, ended: false })
    take.set(track.id, [...(take.get(track.id) ?? []), e.id])
  }

  const onNoteOff = (e: { id: string; time: Seconds }) => {
    const entry = recorded.get(e.id)
    if (!entry || entry.ended) return
    entry.ended = true
    editNote(e.id, (note, { onTime }) => ({ ...note, duration: Math.max(0, e.time - onTime) }))
  }

  const onNoteCancel = (e: { id: string }) => {
    const entry = recorded.get(e.id)
    if (!entry) return
    editNote(e.id, () => undefined)
    recorded.delete(e.id)
    take.set(
      entry.trackId,
      (take.get(entry.trackId) ?? []).filter((id) => id !== e.id),
    )
  }

  const onBend = (e: { noteId?: string; semitones: number; time: Seconds }) => {
    if (e.noteId === undefined) return // a bend for "every sounding note" has no single owner
    const entry = recorded.get(e.noteId)
    if (!entry || e.time < entry.onTime) return
    editNote(e.noteId, (note, { onTime }) => {
      const at = e.time - onTime
      if (note.duration !== undefined && at > note.duration) return note // after the note ended
      return { ...note, bends: [...(note.bends ?? []), { at, semitones: e.semitones }] }
    })
  }

  return {
    start() {
      if (listening.length > 0) return
      recorded = new Map()
      take = new Map()
      listening = [
        bus.on('note:on', onNoteOn),
        bus.on('note:off', onNoteOff),
        bus.on('note:cancel', onNoteCancel),
        bus.on('note:bend', onBend),
      ]
    },

    finish() {
      for (const off of listening) off()
      listening = []
      for (const [trackId, ids] of take) undo.push(trackId, ids)
      recorded = new Map()
      take = new Map()
    },
  }
}
