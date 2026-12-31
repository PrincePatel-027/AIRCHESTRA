import { CAMERA_HEIGHT, CAMERA_WIDTH } from '../../contracts/constants'
import type { TrackedHand } from '../hands'
import type { VisionEngineOptions } from '../engine'
import type { ResolvedInstrument } from '../layouts'
import { TIPS, inFrame, type FingerView, KEY_FRAME_GAP_MS } from '../gestures/keys'

type Point = TrackedHand['hand']['landmarks'][number]
type Measure = { length: number; straight: number; alignment: number }
type Finger = {
  last: number
  samples: Measure[]
  open?: Measure
  aim?: { x: number; y: number; baseX: number; baseY: number }
  note?: number
  pending?: number
}
export type Aim = FingerView & { x: number; y: number; amount: number }
const aspect = CAMERA_WIDTH / CAMERA_HEIGHT
const dist = (a: Point, b: Point) => Math.hypot((a.x - b.x) * aspect, a.y - b.y)
const median = (a: number[]) => a.sort((x, y) => x - y)[Math.floor(a.length / 2)]

// Three independent observations: projected reach, 3D chord vs. joint chain,
// and direction of the distal joints relative to the first finger segment.
// Translation, in-plane rotation and uniform scale cancel out of all three.
function measure(p: Point[], tip: number, scale: number): Measure | undefined {
  const [a, b, c, d] = p.slice(tip - 3, tip + 1)
  if (![a, b, c, d].every(inFrame) || scale < 0.035) return
  const segment = (u: Point, v: Point) => Math.hypot(dist(u, v), ((u.z ?? 0) - (v.z ?? 0)) * aspect)
  const chain = segment(a, b) + segment(b, c) + segment(c, d)
  if (!Number.isFinite(chain) || chain < scale * 0.25 || chain > scale * 3.5 || dist(a, b) < 0.004)
    return
  // Use the depth component here too. A nearly straight finger aimed at
  // the lens can appear to reverse direction in the image.
  const alignment =
    (((b.x - a.x) * (d.x - b.x) + ((b.z ?? 0) - (a.z ?? 0)) * ((d.z ?? 0) - (b.z ?? 0))) *
      aspect ** 2 +
      (b.y - a.y) * (d.y - b.y)) /
    (segment(a, b) * Math.max(0.003, segment(b, d)))
  return { length: dist(a, d) / scale, straight: segment(a, d) / chain, alignment }
}

function bend(f: Finger, m: Measure) {
  if (!f.open) {
    if (m.straight < 0.92 || m.alignment < 0.68 || m.length < 0.24) {
      f.samples = []
      return 0
    }
    f.samples.push(m)
    if (f.samples.length < 4) return 0
    const lengths = f.samples.map((v) => v.length)
    const length = median(lengths)
    if (Math.max(...lengths) - Math.min(...lengths) > length * 0.16) {
      f.samples.shift()
      return 0
    }
    f.open = {
      length,
      straight: median(f.samples.map((v) => v.straight)),
      alignment: median(f.samples.map((v) => v.alignment)),
    }
    f.samples = []
  }
  const shrink = 1 - m.length / f.open.length
  const curve = f.open.straight - m.straight
  const angle = f.open.alignment - m.alignment
  // A shortened silhouette alone can be a wrist tilt. Require joint evidence.
  return Math.max(0, Math.min(Math.max(shrink, curve * 1.6), Math.max(curve * 2, angle * 0.75)))
}

export function palmKeys(events: Pick<VisionEngineOptions, 'emitNote' | 'emitOff' | 'id'>) {
  const fingers = new Map<string, Finger>()
  const voices = new Map<number, string>()
  type Anchor = { x: number; y: number; time: number; side: TrackedHand['hand']['handedness'] }
  const palms = new Map<number, Anchor>()
  // At 9 Hz a single empty frame can cause a new ID. Carry a held note
  // through that gap only for a unique match in both directions.
  function reconnect(time: number, tracks: TrackedHand[]) {
    const current = tracks.map(({ id, hand }) => {
      const bases = [5, 9, 13, 17].map((i) => hand.landmarks[i])
      const x = bases.reduce((sum, p) => sum + p.x, 0) / bases.length
      const y = bases.reduce((sum, p) => sum + p.y, 0) / bases.length
      return { id, x, y, side: hand.handedness, time }
    })
    for (const [id, p] of palms)
      if (time - p.time > KEY_FRAME_GAP_MS / 1000 + 1e-9) palms.delete(id)
    const absent = [...palms].filter(([id]) => !current.some((v) => v.id === id))
    const near = (a: Anchor, b: Anchor) =>
      a.side === b.side && Math.hypot(a.x - b.x, a.y - b.y) < 0.065
    for (const p of current) {
      if (!palms.has(p.id)) {
        const matches = absent.filter(([, old]) => near(old, p))
        if (matches.length === 1 && current.filter((v) => near(matches[0][1], v)).length === 1) {
          const old = matches[0][0]
          for (const tip of TIPS) {
            const key = old + '/' + tip
            const f = fingers.get(key)
            if (f?.open) {
              // A returning open finger must aim again before it can sound.
              if (f.note === undefined) {
                f.aim = undefined
                f.pending = undefined
              }
              fingers.set(p.id + '/' + tip, f)
            }
            fingers.delete(key)
          }
          palms.delete(old)
        }
      }
      palms.set(p.id, p)
    }
  }
  function reset(time: number) {
    fingers.clear()
    palms.clear()
    for (const id of voices.values()) events.emitOff({ time, id })
    voices.clear()
  }
  function push(
    time: number,
    tracks: TrackedHand[],
    layout: ResolvedInstrument,
    center: number,
    halfHeight: number,
    threshold: number,
  ) {
    const view: Aim[] = []
    const lines = layout.lines
    const pitch = lines[0].x1 - lines[0].x0
    const desired = new Map<number, number[]>()
    const seen = new Set<string>()
    reconnect(time, tracks)
    for (const { id, hand } of tracks) {
      const p = hand.landmarks
      const scale = (dist(p[5], p[17]) + dist(p[0], p[9])) / 2
      const inputs = TIPS.map((point) => {
        const key = id + '/' + point
        const m = measure(p, point, scale)
        if (!m) return
        const previous = fingers.get(key)
        const f: Finger =
          previous && time - previous.last <= KEY_FRAME_GAP_MS / 1000 + 1e-9
            ? previous
            : { last: time, samples: [] }
        f.last = time
        fingers.set(key, f)
        seen.add(key)
        const amount = bend(f, m)
        return { point, amount, f }
      })
      for (const [i, input] of inputs.entries()) {
        if (!input) continue
        const { point, amount, f } = input
        const tip = p[point],
          base = palms.get(id)!
        const down = f.note !== undefined
        // Aim with the extended fingertip. Freeze its offset during a curl,
        // and move the target with the knuckle row for a deliberate slide.
        if (f.open && !down && amount < threshold * 0.42) {
          const old = f.aim
          const smooth = old && Math.abs(tip.x - old.x) < pitch * 0.3
          f.aim = {
            x: smooth ? old.x * 0.55 + tip.x * 0.45 : tip.x,
            y: tip.y,
            baseX: base.x,
            baseY: base.y,
          }
        }
        const aim = f.aim
        if (!aim) continue
        const dx = base.x - aim.baseX
        const x = aim.x + (Math.abs(dx) < pitch * 0.2 ? 0 : dx),
          y = aim.y + base.y - aim.baseY
        const index = lines.findIndex((l) => x >= l.x0 && x < l.x1)
        const inside = index >= 0 && Math.abs(y - center) <= halfHeight
        const neighbour = Math.max(inputs[i - 1]?.amount ?? 0, inputs[i + 1]?.amount ?? 0)
        const crossed: number[] = []
        if (!inside || amount < threshold * 0.42) {
          f.note = undefined
          f.pending = undefined
          if (!inside) f.aim = undefined
        } else if (!down) {
          if (amount >= threshold && (amount >= neighbour * 0.42 || amount >= threshold * 1.6)) {
            // Strong curls fire immediately, borderline ones need confirmation.
            if (amount >= threshold * 1.45 || f.pending === index)
              f.note = lines[index].resolvedNote
            f.pending = index
          } else f.pending = undefined
        } else if (f.note !== lines[index].resolvedNote) {
          const from = lines.findIndex((l) => l.resolvedNote === f.note)
          const dir = Math.sign(index - from)
          const over = dir > 0 ? x - lines[index].x0 : lines[index].x1 - x
          if (from >= 0 && over > pitch * 0.18) {
            for (let j = from + dir; j !== index; j += dir) crossed.push(lines[j].resolvedNote!)
            f.note = lines[index].resolvedNote
          }
        }
        if (f.note !== undefined) desired.set(f.note, crossed)
        view.push({
          handId: id,
          point,
          x,
          y,
          amount: Math.min(1, amount / threshold),
          note: f.note ?? lines[index]?.resolvedNote,
          state: f.note !== undefined ? 'down' : inside ? 'ready' : 'outside',
        })
      }
    }
    for (const [key, f] of fingers) {
      if (seen.has(key)) continue
      if (time - f.last > 0.15) fingers.delete(key)
      else if (f.note !== undefined) desired.set(f.note, [])
      else {
        f.pending = undefined
        f.aim = undefined
      }
    }
    for (const [note, id] of voices)
      if (!desired.has(note)) {
        events.emitOff({ id, time })
        voices.delete(note)
      }
    for (const [note, via] of desired)
      if (!voices.has(note)) {
        const id = events.id()
        voices.set(note, id)
        events.emitNote(
          { id, time, instrument: 'keys', note, source: 'gesture', velocity: 0.75 },
          via.filter((n) => !desired.has(n)),
        )
      }
    return view
  }
  return { push, reset }
}
