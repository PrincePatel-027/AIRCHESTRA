import type { NoteEvent, NoteOff } from '../../contracts/types'
import { expired, type TrackedHand } from '../hands'
import type { ResolvedInstrument } from '../layouts'

// Issue #24 experiment. The shared instrument definition still controls pitches and key widths.
export const TIPS = [4, 8, 12, 16, 20] as const
export const BAND_HALF_HEIGHT = 0.14
const PRESS_WINDOW = 0.16
export interface KeySettings {
  center?: number
  travel?: number
}
interface Sample {
  time: number
  y: number
  relative: number
}
interface Finger {
  last: number
  history: Sample[]
  note?: number
  deepest: number
}
interface KeyCallbacks {
  id(): string
  emitNote(event: NoteEvent): void
  emitOff(event: NoteOff): void
}
export interface FingerView {
  handId: number
  point: number
  note?: number
  state: 'outside' | 'ready' | 'down'
}

export function createKeysGesture(events: KeyCallbacks, settings: KeySettings) {
  const fingers = new Map<string, Finger>()
  const sounding = new Map<number, string>()
  function releaseUnused(time: number) {
    const held = new Set([...fingers.values()].map((f) => f.note))
    for (const [note, id] of sounding)
      if (!held.has(note)) {
        sounding.delete(note)
        events.emitOff({ id, time })
      }
  }
  return {
    reset(time: number) {
      fingers.clear()
      releaseUnused(time)
    },
    push(time: number, tracks: TrackedHand[], layout: ResolvedInstrument) {
      const view: FingerView[] = []
      const center = settings.center ?? layout.lines[0].y
      const travel = settings.travel ?? 0.025
      for (const [key, f] of fingers) if (expired(time, f.last)) fingers.delete(key)
      releaseUnused(time)
      for (const { id, hand } of tracks) {
        const points = hand.landmarks
        const palmY = (points[0].y + points[5].y + points[9].y + points[13].y + points[17].y) / 5
        for (const point of TIPS) {
          const key = id + '/' + point
          const { x, y } = points[point]
          const relative = y - palmY
          const sample = { time, y, relative }
          const line = layout.lines.find((l) => x >= l.x0 && x < l.x1)
          const inside = !!line && Math.abs(y - center) <= BAND_HALF_HEIGHT
          const finger: Finger = fingers.get(key) ?? { last: time, history: [], deepest: relative }
          fingers.set(key, finger)
          finger.last = time
          if (finger.note !== undefined) {
            // Latch to the pressed key. Sideways drift must not play a glissando.
            finger.deepest = Math.max(finger.deepest, relative)
            if (!inside || finger.deepest - relative >= travel * 0.65) {
              finger.note = undefined
              finger.history = []
            }
          } else {
            const history = finger.history
            while (history.length && time - history[0].time > PRESS_WINDOW) history.shift()
            // Require both screen travel and movement relative to the palm.
            // This rejects translating the whole hand and lifting the palm under a stationary tip.
            const start = history.find(
              (p) => relative - p.relative >= travel && y - p.y >= travel * 0.6,
            )
            if (inside && line?.resolvedNote !== undefined && start && time > start.time) {
              const note = line.resolvedNote
              finger.note = note
              finger.deepest = relative
              finger.history = []
              if (!sounding.has(note)) {
                const noteId = events.id()
                sounding.set(note, noteId)
                const speed = (relative - start.relative) / (time - start.time)
                events.emitNote({
                  id: noteId,
                  instrument: 'keys',
                  note,
                  source: 'gesture',
                  time,
                  velocity: Math.min(1, 0.28 + 0.42 * speed),
                })
              }
            }
          }
          if (finger.note === undefined) finger.history.push(sample)
          view.push({
            handId: id,
            point,
            note: finger.note ?? line?.resolvedNote,
            state: finger.note !== undefined ? 'down' : inside ? 'ready' : 'outside',
          })
        }
      }
      // Two fingers on one key share its voice until the last one releases.
      releaseUnused(time)
      return view
    },
  }
}
