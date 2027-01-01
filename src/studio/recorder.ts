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
  ghostable: boolean // a predicted gesture onset: vision may still ghost-cancel it (CONTRACTS)
}

export interface StudioRecorder {
  start(): void // begins a pass; a second call while recording does nothing
  finish(): void // ends the pass: each track's notes become one undoable take, and a late
  // note:cancel for one of this pass's predicted gesture notes is still honoured until the next
  // start() or until none of them is left
}

export function createRecorder(options: {
  tracks: Pick<StudioTracks, 'armed' | 'edit'>
  loop: () => { loopStart: Seconds; loopDuration: Seconds }
  undo: StudioUndo
}): StudioRecorder {
  const { tracks, loop, undo } = options
  let listening: VoidFunction[] = [] // note:on, note:off and note:bend: only while recording
  // note:cancel outlives the pass (see finish): unsubscribed once no owned id is left, or on the
  // next start.
  let cancelOff: VoidFunction | undefined
  let recorded = new Map<string, Recorded>() // by note id, for this pass only
  let take = new Map<string, string[]>() // track id -> ids this pass added, in order
  let pushed = new Map<string, string[]>() // track id -> the ids finish() handed to undo

  // After the pass, nothing is left to cancel once the owned set is empty.
  const releaseIfDone = () => {
    if (listening.length > 0 || recorded.size > 0) return
    cancelOff?.()
    cancelOff = undefined
  }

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
    if (!found) {
      recorded.delete(noteId) // the track was removed
      releaseIfDone()
    }
  }

  const onNoteOn = (e: NoteEvent) => {
    if (!RECORDED_SOURCES.includes(e.source)) return
    const track = tracks.armed()
    if (!track || track.instrument !== e.instrument || recorded.has(e.id)) return
    const { loopStart, loopDuration } = loop()
    // TASKS L3.3 literally: a note before loopStart (count-in, or beat one predicted early) wraps
    // to the loop end.
    const offset = toLoopTime(e.time, loopStart, loopDuration)
    const note: TrackNote = {
      id: e.id,
      note: e.note,
      velocity: e.velocity,
      offset,
      recordedOffset: offset,
    }
    if (!tracks.edit(track.id, (t) => ({ ...t, notes: [...t.notes, note] }))) return
    recorded.set(e.id, {
      trackId: track.id,
      onTime: e.time,
      ended: false,
      ghostable: e.source === 'gesture' && e.predicted === true,
    })
    take.set(track.id, [...(take.get(track.id) ?? []), e.id])
  }

  const onNoteOff = (e: { id: string; time: Seconds }) => {
    const entry = recorded.get(e.id)
    if (!entry || entry.ended) return
    entry.ended = true
    editNote(e.id, (note, { onTime }) => ({ ...note, duration: Math.max(0, e.time - onTime) }))
  }

  /** The take is already on the undo stack when a cancel arrives after the pass (see finish).
   *  Once its last note is gone the take would remove nothing, so take exactly that take out,
   *  wherever it is, rather than let it swallow a later undo. */
  const dropStaleTake = (trackId: string) => {
    const ours = pushed.get(trackId)
    if (!ours) return
    pushed.delete(trackId)
    undo.remove(trackId, ours)
  }

  const onNoteCancel = (e: { id: string }) => {
    const entry = recorded.get(e.id)
    if (!entry) return
    editNote(e.id, () => undefined)
    recorded.delete(e.id)
    const remaining = (take.get(entry.trackId) ?? []).filter((id) => id !== e.id)
    take.set(entry.trackId, remaining)
    if (remaining.length === 0) dropStaleTake(entry.trackId) // no-op during the pass: nothing pushed yet
    releaseIfDone()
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
      cancelOff?.() // ownership of the previous pass ends here, not on a clock
      recorded = new Map()
      take = new Map()
      pushed = new Map()
      cancelOff = bus.on('note:cancel', onNoteCancel)
      listening = [
        bus.on('note:on', onNoteOn),
        bus.on('note:off', onNoteOff),
        bus.on('note:bend', onBend),
      ]
    },

    finish() {
      if (listening.length === 0) return // a second finish (a transport stop after recording off)
      for (const off of listening) off()
      listening = []
      for (const [trackId, ids] of take) {
        undo.push(trackId, ids)
        if (ids.length > 0) pushed.set(trackId, [...ids])
      }
      // A predicted gesture note is ghost-suppressed shortly after its onset (CONTRACTS
      // note:cancel), which can land after the pass ended. Keep exactly those ids, so a cancelled
      // ghost is still dropped: one bounded set, each id released when it is cancelled, the
      // subscription when the set is empty, and all of it on the next start. New onsets are not
      // accepted: note:on is unsubscribed above.
      recorded = new Map([...recorded].filter(([, entry]) => entry.ghostable && !entry.ended))
      releaseIfDone()
    },
  }
}
