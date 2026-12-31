import { KEY_FRAME_GAP_MS } from '../../gestures/keys'
import type { TrackedHand } from '../../hands'
import { contact, type Contact } from '../technique'
import type { Player, Point } from './strings'

export const sounds = { tabla: 'Tabla', kick: 'Kick', snare: 'Snare', hat_closed: 'Hi-hat' }
export type Sound = keyof typeof sounds
export type Pad = { id: number; center: Point; radius: number; sound: Sound }
export type DrumHit = { pad: Pad; at: Point; speed: number; rim: boolean }
export type Mallet = Contact & { sound: Sound }
const gap = KEY_FRAME_GAP_MS / 1000
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))

// Radius is a fraction of the shorter image edge. Camera points stay in
// normalized, mirrored coordinates, including on portrait screens.
export function radii(radius: number, aspect: number) {
  return { x: radius / Math.max(1, aspect), y: radius * Math.min(1, aspect) }
}
export function outline(path: Point[], aspect: number) {
  if (path.length < 5) return
  let x0 = 1,
    y0 = 1,
    x1 = 0,
    y1 = 0,
    twiceArea = 0
  let prev = path.at(-1)!
  for (const p of path) {
    x0 = Math.min(x0, p.x)
    y0 = Math.min(y0, p.y)
    x1 = Math.max(x1, p.x)
    y1 = Math.max(y1, p.y)
    twiceArea += prev.x * p.y - p.x * prev.y
    prev = p
  }
  const w = (x1 - x0) * Math.max(1, aspect),
    h = (y1 - y0) / Math.min(1, aspect)
  if (Math.min(w, h) < Math.max(0.082, 0.43 * Math.max(w, h))) return
  // A rough, partly open oval is fine. Reversals, figure eights, diagonals
  // and a short arc with the ends far apart are not.
  const area = Math.abs(twiceArea) / (2 * (x1 - x0) * (y1 - y0))
  const d = Math.hypot((path[0].x - prev.x) / (x1 - x0), (path[0].y - prev.y) / (y1 - y0))
  if (area < 0.45 || d > 0.63) return
  const radius = clamp((w + h) / 4, 0.084, 0.235)
  const r = radii(radius, aspect)
  return {
    center: { x: clamp((x0 + x1) / 2, r.x, 1 - r.x), y: clamp((y0 + y1) / 2, r.y, 1 - r.y) },
    radius,
  }
}

export function circlePen() {
  const path: Point[] = []
  let owner: number | undefined
  let last = -Infinity
  function clear() {
    owner = undefined
    path.length = 0
  }
  function push(p: Point, aspect: number) {
    const end = path.at(-1)
    if (end && Math.hypot((end.x - p.x) * aspect, end.y - p.y) < 0.006) return
    if (path.length >= 256) path.splice(1, 1)
    path.push(p)
  }
  return {
    path,
    clear,
    push,
    frame(time: number, players: Player[], aspect: number, editing: boolean) {
      if (time - last > gap) clear()
      const closed = players.filter((p) => p.pinch)
      if (editing || closed.length > 1) {
        clear()
        return
      }
      const pen = closed[0]
      if (pen?.pinch) {
        if (owner !== undefined && owner !== pen.id) {
          const end = path.at(-1)!
          // A 9 FPS camera may travel a quarter circle over one dropped
          // frame. Only reconnect a missing hand, within a time-scaled reach.
          const reach = Math.min(0.22, 0.07 + 0.62 * (time - last))
          if (
            players.some((p) => p.id === owner) ||
            Math.hypot((end.x - pen.pinch.x) * aspect, end.y - pen.pinch.y) > reach
          )
            clear()
        }
        owner = pen.id
        last = time
        push(pen.pinch, aspect)
      } else if (owner !== undefined && players.some((p) => p.id === owner)) {
        const result = outline(path, aspect)
        clear()
        return result
      }
    },
  }
}

type Sample = { time: number; palm: Contact; stick: Contact }
type Motion = {
  last: Sample
  anchor: Record<'palm' | 'stick', Sample>
  locked?: 'palm' | 'stick'
  bottom: number
}
const kind = (pad: Pad) => (pad.sound === 'tabla' ? 'palm' : 'stick')
function relative(p: Point, pad: Pad, aspect: number) {
  const r = radii(pad.radius, aspect)
  return { x: (p.x - pad.center.x) / r.x, y: (p.y - pad.center.y) / r.y }
}
function beat(pad: Pad, at: Point, speed: number, aspect: number): DrumHit {
  return { pad, at, speed, rim: Math.abs(relative(at, pad, aspect).x) > 0.55 }
}
export function percussion(strike: (s: DrumHit) => void) {
  const pads: Pad[] = []
  const mallets: Mallet[] = []
  const motions = new Map<number, Motion>()
  let aspect = 1,
    next = 0
  function reset() {
    motions.clear()
    mallets.length = 0
  }
  function atPoint(p: Point) {
    return pads.findLast((pad) => {
      const { x, y } = relative(p, pad, aspect)
      return x * x + y * y <= 1
    })
  }
  function place(sound: Sound, shape: Pick<Pad, 'center' | 'radius'>) {
    if (pads.length >= 6) return false
    pads.push({ ...shape, id: next++, sound })
    reset()
    return true
  }
  function add(sound: Sound) {
    // Favour the sides first so the middle stays free for strings.
    const spots = [0.65, 0.33].flatMap((y) => [
      { x: 0.2, y },
      { x: 0.8, y },
    ])
    spots.push({ x: 0.5, y: 0.65 }, { x: 0.5, y: 0.33 })
    const center = spots.find((p) =>
      pads.every((pad) => {
        const r = radii(pad.radius + 0.118, aspect)
        return Math.hypot((p.x - pad.center.x) / r.x, (p.y - pad.center.y) / r.y) > 1
      }),
    )
    return center && place(sound, { center, radius: 0.118 })
  }
  function sample(now: Sample) {
    const { time } = now,
      id = now.palm.id
    let nearest = 2.5,
      guide: Mallet | undefined
    for (const pad of pads) {
      const p = now[kind(pad)],
        { x, y } = relative(p, pad, aspect)
      const d = Math.hypot(x, y < 0 ? y * 0.55 : y)
      if (d < nearest) {
        nearest = d
        guide = { ...p, sound: pad.sound }
      }
    }
    if (guide) mallets.push(guide)
    const m = motions.get(id)
    if (!m || time - m.last.time > gap) {
      motions.set(id, { last: now, anchor: { palm: now, stick: now }, bottom: 0 })
      return
    }
    const prev = m.last
    if (time <= prev.time) return
    m.last = now
    // Lock the whole hand for the rest of the stroke, even if it travels
    // through two pads. A visible lift is required for a second beat.
    if (m.locked) {
      const y = now[m.locked].y
      m.bottom = Math.max(m.bottom, y)
      if (m.bottom - y >= 0.03) {
        m.locked = undefined
        m.anchor.palm = m.anchor.stick = now
      }
      return
    }
    for (const k of ['palm', 'stick'] as const) {
      if (time - m.anchor[k].time > gap || prev[k].y <= m.anchor[k][k].y + 0.004) m.anchor[k] = prev
      if (now[k].y <= prev[k].y - 0.004) m.anchor[k] = now
    }
    let best: DrumHit | undefined,
      first = Infinity
    for (const pad of pads) {
      const k = kind(pad),
        p = now[k],
        q = prev[k]
      const a = m.anchor[k]
      if (p.y <= q.y) continue
      const travel = p.y - a[k].y
      const speed = travel / (time - a.time)
      if (travel < 0.03 || speed < 0.21 || Math.abs(p.x - a[k].x) * aspect > travel * 1.25 + 0.013)
        continue
      // Closest point along the observed motion catches fast strokes at
      // low camera rates, even when both endpoints are outside the circle.
      const from = relative(q, pad, aspect),
        to = relative(p, pad, aspect)
      const dx = to.x - from.x,
        dy = to.y - from.y
      const u = clamp(-(from.x * dx + from.y * dy) / (dx * dx + dy * dy), 0, 1)
      if (Math.hypot(from.x + dx * u, from.y + dy * u) > 1 || u > first) continue
      first = u
      best = beat(pad, { x: q.x + (p.x - q.x) * u, y: q.y + (p.y - q.y) * u }, speed, aspect)
    }
    if (best) {
      m.locked = kind(best.pad)
      m.bottom = now[m.locked].y
      strike(best)
    }
  }
  return {
    snapshot() {
      return { pads: [...pads], next }
    },
    restore(saved: Pad[], serial: number) {
      reset()
      pads.splice(0, pads.length, ...saved)
      next = serial
    },
    pads,
    mallets,
    atPoint,
    place,
    add,
    reset,
    tap(p: Point) {
      const pad = atPoint(p)
      if (!pad) return false
      strike(beat(pad, p, 1.28, aspect))
      return true
    },
    setAspect(value: number) {
      aspect = value
      reset()
    },
    frame(time: number, tracks: TrackedHand[], players: Player[]) {
      mallets.length = 0
      if (!pads.length) return
      const active = tracks.filter((t) => players.some((p) => p.id === t.id && !p.pinch))
      for (const id of motions.keys()) if (!active.some((t) => t.id === id)) motions.delete(id)
      for (const t of active)
        sample({ time, palm: contact(t, 'tabla'), stick: contact(t, 'drumkit') })
    },
    undo() {
      reset()
      pads.pop()
    },
    clear() {
      reset()
      pads.length = 0
      next = 0
    },
  }
}
