import { bus } from '../contracts/bus'
import type { Midi } from '../contracts/types'

// One connection per input session. L1 can reuse IDs when the camera restarts.
export function connectPractice(
  grade: (note: Midi, time?: number) => void,
  tracking: (visible: boolean) => void,
  expired: (time: number, last: number) => boolean,
) {
  const pending = new Map<string, Midi>()
  const seen = new Set<string>()
  let visible = false
  let lastSeen: number | undefined
  const reset = () => pending.clear()
  function pause() {
    reset()
    visible = false
    if (lastSeen !== undefined) tracking(false)
    lastSeen = undefined
  }
  function submit(note: Midi, time?: number) {
    reset()
    grade(note, time)
  }
  const off = [
    bus.on('hand:frame', (frame) => {
      // Check on return too. A stalled camera may send no intervening empty frames.
      if (lastSeen !== undefined && expired(frame.time, lastSeen)) pause()
      visible = frame.hands.length > 0
      if (!visible) return
      if (lastSeen === undefined) tracking(true)
      lastSeen = frame.time
    }),
    bus.on('note:on', (e) => {
      if (
        e.instrument !== 'keys' ||
        (e.source !== 'gesture' && e.source !== 'keyboard') ||
        seen.has(e.id)
      )
        return
      seen.add(e.id)
      if (e.source === 'gesture' && !visible) return
      if (!e.predicted) submit(e.note, e.time)
      else if (e.source === 'gesture') pending.set(e.id, e.note)
    }),
    bus.on('note:cancel', (e) => pending.delete(e.id)),
    bus.on('hit:log', (e) => {
      if (!e.noteId || e.instrument !== 'keys' || pending.get(e.noteId) !== e.note) return
      pending.delete(e.noteId)
      if (e.outcome === 'hit' && e.predict && visible) submit(e.note, e.confirmedTime)
    }),
  ]
  return {
    reset,
    pause,
    dispose() {
      off.forEach((stop) => stop())
      reset()
      seen.clear()
    },
  }
}
