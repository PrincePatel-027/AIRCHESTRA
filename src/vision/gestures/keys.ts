import type { NoteEvent, NoteOff } from '../../contracts/types'
import { expired, type TrackedHand } from '../hands'
import type { ResolvedInstrument } from '../layouts'

// Issue #24 experiment. The shared instrument definition still controls pitches and key widths.
export const TIPS = [4, 8, 12, 16, 20] as const
export const BAND_HALF_HEIGHT = 0.14
export const KEY_FRAME_GAP_MS = 250
const PRESS_WINDOW = 0.16
export interface KeySettings {
  pianoMotion?: boolean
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
  rest?: Sample
  lifting?: boolean
  candidate?: number
  settling?: boolean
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
      const attacks = new Map<number, number>()
      const motion = settings.pianoMotion
      const first = layout.lines[0],
        last = layout.lines[layout.lines.length - 1]
      const center = settings.center ?? layout.lines[0].y
      const travel = settings.travel ?? 0.025
      for (const [key, f] of fingers) {
        if (
          expired(time, f.last) &&
          (time - f.last > KEY_FRAME_GAP_MS / 1000 ||
            !tracks.some((t) => key.startsWith(t.id + '/')))
        )
          fingers.delete(key)
      }
      releaseUnused(time)
      for (const { id, hand } of tracks) {
        const points = hand.landmarks
        const palmY = (points[0].y + points[5].y + points[9].y + points[13].y + points[17].y) / 5
        for (const point of TIPS) {
          const key = id + '/' + point
          const { x, y } = points[point]
          const relative = y - palmY
          const sample = { time, y, relative }
          let line = layout.lines.find((l) => x >= l.x0 && x < l.x1)
          // Extend only the outer edge, never the boundary shared with another key.
          if (motion && point === 20 && !line) {
            if (x >= first.x0 - 0.018 && x < first.x0) line = first
            if (x >= last.x1 && x < last.x1 + 0.018) line = last
          }
          const edgePinky = motion && point === 20 && (line === first || line === last)
          const threshold = edgePinky ? travel * 0.75 : travel
          const inside =
            !!line && Math.abs(y - center) <= BAND_HALF_HEIGHT + (edgePinky ? 0.025 : 0)
          const finger: Finger = fingers.get(key) ?? { last: time, history: [] }
          fingers.set(key, finger)
          finger.last = time
          if (finger.note !== undefined) {
            // Return towards the pre-press pose, not the noisiest deep sample.
            const rest = finger.rest!
            const lift = relative <= rest.relative + travel * 0.45 && y <= rest.y + travel * 0.5
            const clearLift = relative <= rest.relative + travel * 0.1 && y <= rest.y + travel * 0.1
            const release = clearLift || (lift && finger.lifting)
            finger.lifting = lift
            if (!inside || release) {
              finger.note = undefined
              finger.settling = motion && !inside
              finger.history = []
              finger.candidate = undefined
            } else if (
              motion &&
              !lift &&
              line?.resolvedNote !== undefined &&
              line.resolvedNote !== finger.note
            ) {
              // Confirm the new key on two consecutive samples away from the seam.
              const margin = (line.x1 - line.x0) * 0.14
              const next =
                (line === first || x >= line.x0 + margin) && (line === last || x < line.x1 - margin)
                  ? line.resolvedNote
                  : undefined
              if (next !== undefined && next === finger.candidate) {
                finger.note = next
                attacks.set(next, 0.65)
                finger.candidate = undefined
              } else finger.candidate = next
            } else finger.candidate = undefined
          } else {
            const history = finger.history
            while (history.length && time - history[0].time > PRESS_WINDOW) history.shift()
            // Crossing into the band or dropping the whole palm establishes a new rest pose.
            const prior = history.at(-1)
            if (motion) {
              if (!inside || (prior && Math.abs(palmY - (prior.y - prior.relative)) > 0.04))
                finger.settling = true
              if (finger.settling) {
                // Let the hand finish entering before using the tip as a press baseline.
                finger.settling = !(
                  inside &&
                  prior &&
                  Math.abs(relative - prior.relative) < threshold * 0.55 &&
                  Math.abs(y - prior.y) < threshold
                )
                history.length = 0
              }
            }
            // Require both screen travel and movement relative to the palm.
            // This rejects translating the whole hand and lifting the palm under a stationary tip.
            const start = history.find(
              (p) => relative - p.relative >= threshold && y - p.y >= threshold * 0.6,
            )
            if (inside && line?.resolvedNote !== undefined && start && time > start.time) {
              const note = line.resolvedNote
              finger.note = note
              finger.rest = start
              finger.lifting = false
              finger.history = []
              const speed = (relative - start.relative) / (time - start.time)
              attacks.set(note, Math.min(1, 0.28 + 0.42 * speed))
            }
          }
          if (finger.note === undefined && (!motion || inside)) finger.history.push(sample)
          view.push({
            handId: id,
            point,
            note: finger.note ?? line?.resolvedNote,
            state:
              finger.note !== undefined ? 'down' : inside && !finger.settling ? 'ready' : 'outside',
          })
        }
      }
      // Two fingers on one key share its voice until the last one releases.
      releaseUnused(time)
      // Resolve ownership across both hands before changing voices, even on simultaneous slides.
      for (const [note, velocity] of attacks) {
        if (sounding.has(note)) continue
        const id = events.id()
        sounding.set(note, id)
        events.emitNote({ id, instrument: 'keys', note, source: 'gesture', time, velocity })
      }
      return view
    },
  }
}
