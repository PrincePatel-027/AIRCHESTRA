import { bus } from '../contracts/bus'
import type { Midi } from '../contracts/types'

// One connection per input session. L1 can reuse IDs when the camera restarts.
export function connectPractice(grade: (note: Midi) => void, tracking: (visible: boolean) => void) {
  const pending = new Map<string, Midi>()
  const seen = new Set<string>()
  let visible = false
  const reset = () => pending.clear()
  function pause() {
    reset()
    if (visible) {
      visible = false
      tracking(false)
    }
  }
  function submit(note: Midi) {
    reset()
    grade(note)
  }
  const off = [
    bus.on('hand:frame', (frame) => {
      if (!frame.hands.length) pause()
      else if (!visible) {
        visible = true
        tracking(true)
      }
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
      if (!e.predicted) submit(e.note)
      else if (e.source === 'gesture') pending.set(e.id, e.note)
    }),
    bus.on('note:cancel', (e) => pending.delete(e.id)),
    bus.on('hit:log', (e) => {
      if (!e.noteId || e.instrument !== 'keys' || pending.get(e.noteId) !== e.note) return
      pending.delete(e.noteId)
      if (e.outcome === 'hit' && e.predict && visible) submit(e.note)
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
