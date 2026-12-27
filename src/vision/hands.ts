import type { HandFrame } from '../contracts/types'

type Hand = HandFrame['hands'][number]
export const TRACK_RESET_MS = 100
export const expired = (time: number, last: number) => time - last > TRACK_RESET_MS / 1000 + 1e-9

export interface TrackedHand {
  id: number
  hand: Hand
}

// IDs travel inside L1 only. Public frames and recorded takes retain their original schema.
export interface VisionFrame extends HandFrame {
  tracks?: TrackedHand[]
}

interface Track extends TrackedHand {
  // Relabel only if the initial reading is contradicted consistently at acquisition.
  samples: number
  disagreements: number
  time: number
  x: number
  y: number
  vx: number
  vy: number
}
export interface HandIdentityTracker {
  update(hands: Hand[], time?: number): TrackedHand[]
  reset(): void
}

// Require near-coincidence across the entire pose, including independent fingertips.
// Two nearby palms by themselves are insufficient evidence for suppression.
const DUPLICATE_LANDMARK_DISTANCE = 0.008
function duplicate(a: Hand, b: Hand) {
  return a.landmarks.every(
    (p, i) =>
      Math.hypot(p.x - b.landmarks[i].x, p.y - b.landmarks[i].y) <= DUPLICATE_LANDMARK_DISTANCE,
  )
}

function palm(hand: Hand) {
  let x = 0,
    y = 0
  for (const i of [0, 5, 9, 13, 17]) {
    x += hand.landmarks[i].x
    y += hand.landmarks[i].y
  }
  return { hand, x: x / 5, y: y / 5 }
}

type Detection = ReturnType<typeof palm>
function cost(track: Track, point: Detection, time: number) {
  const dt = Math.min(0.05, Math.max(0, time - track.time))
  const dx = point.x - track.x,
    dy = point.y - track.y
  const distance = Math.hypot(dx, dy)
  const forecast = Math.hypot(dx - track.vx * dt, dy - track.vy * dt)
  const same = point.hand.handedness === track.hand.handedness
  // Labels can flip. Prefer motion continuity and use handedness only as a soft cue.
  if (distance > (same ? 0.42 : 0.28) && forecast > 0.18) return Infinity
  return 0.35 * distance + 0.65 * forecast + (same ? 0 : 0.035 * point.hand.score)
}

export function createHandIdentityTracker(continuousGapMs = TRACK_RESET_MS): HandIdentityTracker {
  let nextId = 1
  let tracks: Track[] = []
  let clock = 0
  return {
    update(hands, time = clock + 1 / 30) {
      // Only extend identity across adjacent slow frames. A missing hand still expires normally.
      tracks = tracks.filter(
        (t) =>
          !expired(time, t.time) || (t.time === clock && time - clock <= continuousGapMs / 1000),
      )
      clock = time
      const valid = hands
        .filter(
          (h) =>
            h.landmarks.length === 21 &&
            h.landmarks.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y)),
        )
        .slice(0, 2)
      if (valid.length === 2 && duplicate(valid[0], valid[1])) {
        valid.splice(valid[0].score >= valid[1].score ? 1 : 0, 1)
      }
      const points = valid.map(palm)
      // Evaluate the complete two-by-two assignment, including unmatched detections.
      // Greedy nearest-neighbour association depends on MediaPipe's output order.
      const choices = [...tracks, undefined]
      const costs = points.map((p) => choices.map((t) => (t ? cost(t, p, time) : 0.45)))
      let best = Infinity
      let match: (Track | undefined)[] = []
      for (let i = 0; i < choices.length; i++) {
        for (let j = 0; j < choices.length; j++) {
          if (points.length === 2 && i === j && choices[i]) continue
          const total = (costs[0]?.[i] ?? 0) + (costs[1]?.[j] ?? 0)
          if (total < best) {
            best = total
            match = [choices[i], choices[j]]
          }
        }
      }
      const seen = points.map(({ hand, x, y }, i): Track => {
        const old = match[i]
        const dt = old ? time - old.time : 0
        const velocity = (delta: number) => Math.max(-6, Math.min(6, delta / dt))
        const samples = (old?.samples ?? 0) + 1
        const disagreements =
          old && old.hand.handedness !== hand.handedness ? old.disagreements + 1 : 0
        const correctInitial = samples === 4 && disagreements === 3
        return {
          samples,
          disagreements,
          id: old?.id ?? nextId++,
          hand: old && !correctInitial ? { ...hand, handedness: old.hand.handedness } : hand,
          time,
          x,
          y,
          vx: old && dt > 0 ? velocity(x - old.x) : 0,
          vy: old && dt > 0 ? velocity(y - old.y) : 0,
        }
      })
      tracks = [...seen, ...tracks.filter((t) => !seen.some((s) => s.id === t.id))].slice(0, 2)
      return seen.map(({ id, hand }) => ({ id, hand }))
    },
    reset() {
      tracks = []
    },
  }
}
