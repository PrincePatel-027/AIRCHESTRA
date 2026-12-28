import type { NoteEvent, NoteOff } from '../../contracts/types'
import { expired, type TrackedHand } from '../hands'
import type { ResolvedInstrument } from '../layouts'

// Issue #24 experiment. The shared instrument definition still controls pitches and key widths.
export const TIPS = [4, 8, 12, 16, 20] as const
export const BAND_HALF_HEIGHT = 0.14
export const KEY_FRAME_GAP_MS = 250
const SWEEP_GRACE = 0.22
const PRESS_WINDOW = 0.16
export interface KeySettings {
  tabletop?: boolean
  tipsOnly?: boolean
  halfHeight?: number
  pianoMotion?: boolean
  center?: number
  travel?: number
}
interface Sample {
  time: number
  y: number
  relative: number
  stable?: boolean
  reach: number
}
interface Finger {
  visible?: string
  pending?: Sample
  last: number
  history: Sample[]
  note?: number
  rest?: Sample
  lifting?: boolean
  candidate?: number
  settling?: boolean
  strength?: number
  struck?: number
  direction?: number
  sweepX?: number
  palmX?: number
  palmY?: number
  side?: TrackedHand['hand']['handedness']
  swept?: number
  uncertain?: boolean
}
interface KeyCallbacks {
  id(): string
  emitNote(event: NoteEvent, crossed?: readonly number[]): void
  emitOff(event: NoteOff): void
}
export interface FingerView {
  handId: number
  point: number
  note?: number
  state: 'outside' | 'ready' | 'down'
}

type Points = TrackedHand['hand']['landmarks']
export function inFrame(p: Points[number]) {
  return p.x > 0.005 && p.x < 0.995 && p.y > 0.005 && p.y < 0.995
}
// Handedness confidence does not indicate whether the knuckles are visible.
export function croppedHand(points: Points) {
  return [5, 9, 13, 17].filter((i) => !inFrame(points[i])).length >= 2
}
// The median of the other visible fingertips moves with a resting hand.
// Exclude the playing finger so its own tap cannot shift its reference.
export function tipReference(points: Points, point: number) {
  const others = TIPS.filter((i) => i !== point && inFrame(points[i]))
    .map((i) => points[i].y)
    .sort((a, b) => a - b)
  return others.length >= 2 ? others[Math.floor((others.length - 1) / 2)] : undefined
}

function handCenter(points: TrackedHand['hand']['landmarks']) {
  return {
    x: (points[0].x + points[5].x + points[9].x + points[13].x + points[17].x) / 5,
    y: (points[0].y + points[5].y + points[9].y + points[13].y + points[17].y) / 5,
  }
}
export function createKeysGesture(events: KeyCallbacks, settings: KeySettings) {
  const fingers = new Map<string, Finger>()
  // A single missing frame at 10 FPS can give a returning hand a new tracker ID.
  // Recover only an already moving finger on an unambiguous, matching hand.
  function reconnect(time: number, tracks: TrackedHand[]) {
    for (const [key, f] of fingers) {
      if (
        f.swept === undefined ||
        time - f.swept > SWEEP_GRACE ||
        f.note === undefined ||
        !f.direction
      )
        continue
      const [id, tip] = key.split('/').map(Number)
      if (tracks.some((t) => t.id === id)) continue
      const candidates = tracks.filter((t) => t.hand.handedness === f.side)
      if (candidates.length !== 1) continue
      const next = candidates[0]
      const dest = next.id + '/' + tip
      if (fingers.has(dest)) continue
      const points = next.hand.landmarks
      if (settings.tabletop && (f.visible || settings.tipsOnly || croppedHand(points))) continue
      const palm = handCenter(points)
      const dx = palm.x - f.palmX!
      if (Math.abs(dx) > 0.32 || dx * f.direction < -0.025 || Math.abs(palm.y - f.palmY!) > 0.09)
        continue
      const relative = points[tip].y - (settings.tabletop ? points[tip - 3].y : palm.y)
      const tipShift = points[tip].x - f.sweepX!
      if (tipShift * f.direction < -0.015 || Math.abs(tipShift - dx) > 0.12) continue
      if (relative <= f.rest!.relative + (settings.travel ?? 0.025) * 0.45) continue
      fingers.delete(key)
      fingers.set(dest, f)
    }
  }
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
      const sweeps = new Map<number, number[]>()
      const motion = settings.pianoMotion
      const first = layout.lines[0],
        last = layout.lines[layout.lines.length - 1]
      const center = settings.center ?? layout.lines[0].y
      const travel = settings.travel ?? 0.025
      if (motion) reconnect(time, tracks)
      for (const [key, f] of fingers) {
        if (
          motion &&
          f.note !== undefined &&
          f.swept !== undefined &&
          time - f.swept <= SWEEP_GRACE
        )
          continue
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
        const { x: palmX, y: palmY } = handCenter(points)
        const partial = !!settings.tabletop && (!!settings.tipsOnly || croppedHand(points))
        const visible = partial ? TIPS.filter((i) => inFrame(points[i])).join('/') : undefined
        const reference = (tip: number) =>
          partial ? tipReference(points, tip) : settings.tabletop ? points[tip - 3].y : palmY
        // Compare neighbouring bends on the same hand before committing any note.
        const bends = TIPS.map((tip) => {
          const f = fingers.get(id + '/' + tip)
          const ref = reference(tip)
          if (ref === undefined || !f || f.visible !== visible) return 0
          const dy = points[tip].y - ref
          if (f.struck !== undefined && time - f.struck <= 0.12) return f.strength ?? 0
          let peak = 0
          for (const p of f.history)
            if (time - p.time <= Math.max(PRESS_WINDOW, time - f.last))
              peak = Math.max(peak, dy - p.relative)
          return peak
        })
        for (const [index, point] of TIPS.entries()) {
          const key = id + '/' + point
          const { x, y } = points[point]
          const ref = reference(point)
          if (
            ref === undefined ||
            (settings.tabletop &&
              (!inFrame(points[point]) || (!partial && !inFrame(points[point - 3]))))
          ) {
            fingers.delete(key)
            view.push({ handId: id, point, state: 'outside' })
            continue
          }
          const relative = y - ref
          // A rigid palm rotation moves tips vertically without shortening the finger.
          const base = points[point - 3]
          const reach = Math.hypot(((x - base.x) * 4) / 3, y - base.y)
          const sample: Sample = { time, y, relative, reach }
          let line = layout.lines.find((l) => x >= l.x0 && x < l.x1)
          // Extend only the outer edge, never the boundary shared with another key.
          if (motion && point === 20 && !line) {
            if (x >= first.x0 - 0.018 && x < first.x0) line = first
            if (x >= last.x1 && x < last.x1 + 0.018) line = last
          }
          const edgePinky = motion && point === 20 && (line === first || line === last)
          const threshold = edgePinky ? travel * 0.75 : travel
          const inside =
            !!line &&
            Math.abs(y - center) <=
              (settings.halfHeight ?? BAND_HALF_HEIGHT) + (edgePinky ? 0.025 : 0)
          const previous = fingers.get(key)
          // Never interpret a reference change or a gap as a finger stroke.
          const finger: Finger =
            previous && previous.visible === visible
              ? previous
              : { last: time, history: [], visible, settling: partial }
          fingers.set(key, finger)
          const lateral = partial ? x : palmX
          const palmShift = lateral - (finger.palmX ?? lateral)
          finger.palmX = lateral
          finger.palmY = palmY
          finger.side = hand.handedness
          const gap = time - finger.last
          finger.last = time
          if (finger.note !== undefined) {
            // Return towards the pre-press pose, not the noisiest deep sample.
            const rest = finger.rest!
            const lift =
              relative <= rest.relative + travel * 0.45 &&
              (settings.tabletop || y <= rest.y + travel * 0.5)
            const clearLift =
              relative <= rest.relative + travel * 0.1 &&
              (settings.tabletop || y <= rest.y + travel * 0.1)
            const release = clearLift || (lift && finger.lifting)
            finger.lifting = lift
            // A blurred fingertip can appear straight for one sample during a fast sweep.
            // Never advance into a new note from that sample or extrapolate an unseen pose.
            const uncertain =
              motion &&
              !finger.uncertain &&
              finger.swept !== undefined &&
              time - finger.swept <= 0.14 &&
              !!line &&
              Math.abs(palmShift) > 0.012 &&
              (release || !inside)
            finger.uncertain = uncertain
            if (uncertain) {
              finger.lifting = false
            } else if (!inside || release) {
              finger.swept = undefined
              finger.note = undefined
              finger.struck = undefined
              finger.settling = motion && !inside
              finger.history = []
              finger.candidate = undefined
              finger.direction = undefined
            } else if (
              motion &&
              !lift &&
              line?.resolvedNote !== undefined &&
              line.resolvedNote !== finger.note
            ) {
              // Confirm a stationary destination OR continued movement in the same direction.
              // The camera need not have observed every individual key in between.
              const from = layout.lines.findIndex((l) => l.resolvedNote === finger.note)
              const to = layout.lines.indexOf(line)
              const direction = Math.sign(to - from)
              const margin = (line.x1 - line.x0) * 0.14
              const deep =
                (line === first || x >= line.x0 + margin) && (line === last || x < line.x1 - margin)
              const continuing =
                finger.candidate !== undefined &&
                Math.sign(finger.candidate - from) === direction &&
                (to - finger.candidate) * direction >= 0
              // A large jump corroborated by the palm need not wait for another frame.
              const wholeSweep =
                Math.abs(to - from) > 1 && palmShift * direction > (line.x1 - line.x0) * 0.7
              if (
                from >= 0 &&
                deep &&
                (continuing || wholeSweep || finger.direction === direction)
              ) {
                const passed: number[] = []
                for (let i = from + direction; i !== to; i += direction) {
                  const note = layout.lines[i].resolvedNote
                  if (note !== undefined && !sounding.has(note)) passed.push(note)
                }
                finger.note = line.resolvedNote
                finger.direction = direction
                finger.sweepX = x
                finger.swept = time
                attacks.set(finger.note, 0.65)
                if (passed.length) sweeps.set(finger.note, passed)
                finger.candidate = undefined
              } else finger.candidate = deep ? to : undefined
            } else {
              finger.candidate = undefined
              finger.direction = undefined
              finger.swept = undefined
            }
          } else {
            const history = finger.history
            const window = motion
              ? Math.max(PRESS_WINDOW, Math.min(gap + 1e-6, KEY_FRAME_GAP_MS / 1000))
              : PRESS_WINDOW
            while (history.length && time - history[0].time > window) history.shift()
            // Crossing into the band or dropping the whole palm establishes a new rest pose.
            const prior = history.at(-1)
            // A one-frame upward glitch must not become the next rest baseline.
            if (partial && prior)
              sample.stable =
                Math.abs(relative - prior.relative) < threshold * 0.55 &&
                Math.abs(y - prior.y) < threshold
            if (motion) {
              if (!inside || (prior && Math.abs(ref - (prior.y - prior.relative)) > 0.04))
                finger.settling = true
              if (finger.settling) {
                finger.pending = undefined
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
            let start: Sample | undefined
            for (const p of history) {
              if (
                (!partial || p.stable) &&
                relative - p.relative >= threshold &&
                y - p.y >= threshold * 0.6 &&
                (!start || p.relative < start.relative)
              )
                start = p
            }
            // In a cropped view confirm the press on a second sample. A single
            // noisy landmark or a hand sliding into frame must remain silent.
            const pending = finger.pending
            finger.pending = undefined
            if (
              partial &&
              pending &&
              relative - pending.relative >= threshold * 0.8 &&
              y - pending.y >= threshold * 0.6
            )
              start = pending
            const bend = start ? relative - start.relative : 0
            const neighbour = Math.max(bends[index - 1] ?? 0, bends[index + 1] ?? 0)
            const coupled = bend < neighbour * 0.48 && bend < threshold * 1.7
            // Use projected knuckle-to-tip shortening when the chain has a usable shape.
            const straight =
              start &&
              !settings.tabletop &&
              point !== 4 &&
              Math.hypot(points[point - 2].x - base.x, points[point - 2].y - base.y) > 0.009 &&
              start.reach > 0.055 &&
              start.reach - reach < threshold * 0.3
            if (motion && start && (coupled || straight)) {
              history.length = 0
            } else if (inside && line?.resolvedNote !== undefined && start && time > start.time) {
              if (partial && start !== pending) {
                finger.pending = start
              } else {
                finger.strength = bend
                finger.struck = time
                const note = line.resolvedNote
                finger.note = note
                finger.rest = start
                finger.lifting = false
                finger.history = []
                const speed = (relative - start.relative) / (time - start.time)
                attacks.set(note, Math.min(1, 0.28 + 0.42 * speed))
              }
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
        events.emitNote(
          { id, instrument: 'keys', note, source: 'gesture', time, velocity },
          sweeps.get(note),
        )
      }
      return view
    },
  }
}
