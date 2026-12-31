import { KEY_FRAME_GAP_MS } from '../../gestures/keys'
import type { TrackedHand } from '../../hands'

// Points are normalized in the mirrored camera image. Measure distances in
// image widths so a diagonal and a horizontal string tune the same way.
export type Point = { x: number; y: number }
export type Wire = { id: number; a: Point; b: Point; pitch: number }
export type Player = { id: number; tip: Point; pinch?: Point }
export type Strike = { wire: Wire; at: number; speed: number; direction: number; fraction: number }
export const LIMIT = 8
const MIN_SPAN = 0.074
const GAP = KEY_FRAME_GAP_MS / 1000
const clamp = (x: number, min: number, max: number) => Math.min(max, Math.max(min, x))
const point = (p: Point) => ({ x: clamp(p.x, 0, 1), y: clamp(p.y, 0, 1) })
const mix = (p: Point, q: Point, t: number) => ({
  x: p.x + (q.x - p.x) * t,
  y: p.y + (q.y - p.y) * t,
})
const distance = (p: Point, q: Point, aspect: number) => Math.hypot(q.x - p.x, (q.y - p.y) / aspect)
export const nameOf = (pitch: number) => {
  const n = Math.round(pitch)
  return (
    ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'][n % 12] +
    (Math.floor(n / 12) - 1)
  )
}
export const tune = (span: number) =>
  clamp(60 + 12 * Math.log2(0.4 / Math.max(span, MIN_SPAN)), 40, 86)
export function handPlayer(track: TrackedHand, aspect: number, held: boolean): Player {
  const p = track.hand.landmarks
  const scale = Math.max(distance(p[5], p[17], aspect), distance(p[0], p[9], aspect), 0.038)
  const gap = distance(p[4], p[8], aspect) / scale
  return {
    id: track.id,
    tip: point(p[8]),
    pinch: gap < (held ? 0.5 : 0.3) ? point(mix(p[4], p[8], 0.5)) : undefined,
  }
}
function locate(p: Point, w: Wire, aspect: number) {
  const dx = w.b.x - w.a.x,
    dy = (w.b.y - w.a.y) / aspect
  const length = Math.hypot(dx, dy) || 1
  const x = p.x - w.a.x,
    y = (p.y - w.a.y) / aspect
  return { side: (dx * y - dy * x) / length, along: (x * dx + y * dy) / (length * length) }
}
type Grip = { wire: Wire; end: 'a' | 'b'; original?: Wire }
type History = { tip: Point; time: number }
type Arm = { side: number; lastHit: number }
export function strings(strike: (s: Strike) => void, retune: (w: Wire) => void = () => {}) {
  const wires: Wire[] = []
  const grips = new Map<number, Grip>()
  const held = new Set<number>()
  const history = new Map<number, History>()
  const arms = new Map<number, Map<number, Arm>>()
  let draft: Wire | undefined
  let next = 0,
    lastTime = -Infinity,
    lostAt: number | undefined
  let aspect = 1
  function wire(a: Point, b: Point): Wire {
    return { id: next++, a, b, pitch: Math.round(tune(distance(a, b, aspect))) }
  }
  function span(w: Wire) {
    return distance(w.a, w.b, aspect)
  }
  function disarm(id: number) {
    history.delete(id)
    arms.delete(id)
  }
  function finish(commit: boolean) {
    const edited = new Set<Wire>()
    for (const { wire: w, original } of grips.values()) {
      if (edited.has(w)) continue
      edited.add(w)
      if (commit && span(w) >= MIN_SPAN) {
        w.pitch = Math.round(tune(span(w)))
        if (w === draft) wires.push(w)
      } else if (original) Object.assign(w, original)
      retune(w)
    }
    grips.clear()
    draft = undefined
    lostAt = undefined
    history.clear()
    arms.clear()
  }
  function reset() {
    finish(false)
    held.clear()
    lastTime = -Infinity
  }
  function endpoint(p: Point, radius: number) {
    let best: Grip | undefined
    for (const w of wires) {
      for (const end of ['a', 'b'] as const) {
        const d = distance(w[end], p, aspect)
        if (d < radius) {
          best = { wire: w, end, original: { ...w } }
          radius = d
        }
      }
    }
    return best
  }
  function segment(p: Point, tolerance: number) {
    return wires.find((w) => {
      const pos = locate(p, w, aspect)
      return Math.abs(pos.side) < tolerance && pos.along >= 0 && pos.along <= 1
    })
  }
  // Signed distances detect a sweep even when the tip jumps completely
  // past a string between frames. Intersections outside the endpoints are silent.
  function sweep(id: number, tip: Point, time: number, hits: Strike[]) {
    const prev = history.get(id)
    history.set(id, { tip, time })
    const memory = arms.get(id) ?? new Map<number, Arm>()
    arms.set(id, memory)
    for (const w of wires) {
      const now = locate(tip, w, aspect)
      let arm = memory.get(w.id)
      if (!arm || !prev || time - prev.time > GAP) {
        arm = { side: 0, lastHit: -Infinity }
        memory.set(w.id, arm)
      } else if (time > prev.time && arm.side && now.side * arm.side <= 0) {
        // Use the current endpoints for BOTH observations. Moving a string
        // through a stationary fingertip must not manufacture a pluck.
        const before = locate(prev.tip, w, aspect)
        const delta = before.side - now.side
        if (before.side * arm.side > 0 && Math.abs(delta) > 0.00001) {
          const fraction = before.side / delta
          const at = before.along + fraction * (now.along - before.along)
          const speed = Math.abs(delta) / (time - prev.time)
          if (at > 0.008 && at < 0.992 && speed > 0.105 && time - arm.lastHit > 0.063) {
            hits.push({ wire: w, at, speed, direction: -arm.side, fraction })
            arm.lastHit = time
          }
        }
        arm.side = 0
      }
      if (Math.abs(now.side) > 0.009) arm.side = Math.sign(now.side)
    }
  }
  function frame(time: number, players: Player[], pointer = false) {
    if (time <= lastTime) return
    // A captured pointer may stay still indefinitely between move events.
    if (time - lastTime > GAP && !pointer) reset()
    lastTime = time
    const input = new Map(players.map((p) => [p.id, p]))
    for (const id of history.keys()) if (!input.has(id)) disarm(id)
    const pinches = players.filter((p): p is Player & { pinch: Point } => !!p.pinch)
    const fresh = pinches.filter((p) => !held.has(p.id))
    for (const p of players)
      if (p.pinch) {
        held.add(p.id)
        disarm(p.id)
      } else held.delete(p.id)
    for (const id of held) if (!input.has(id) && !grips.has(id)) held.delete(id)
    if (grips.size) {
      // The tracker may issue a new ID after one lost frame on a slow
      // camera. Only a nearby, still-closed pinch can resume an edit.
      for (const [id, g] of [...grips]) {
        if (input.has(id)) continue
        const matches = pinches.filter(
          (p) => !grips.has(p.id) && distance(p.pinch, g.wire[g.end], aspect) < 0.09,
        )
        if (matches.length === 1) {
          grips.delete(id)
          held.delete(id)
          grips.set(matches[0].id, g)
        }
      }
      if ([...grips.keys()].some((id) => !input.has(id))) {
        lostAt ??= time
        if (time - lostAt > 0.17) finish(false)
        history.clear()
        arms.clear()
        return
      }
      lostAt = undefined
      if ([...grips.keys()].some((id) => !input.get(id)?.pinch)) {
        finish(true)
        return
      }
    }
    if (!grips.size && fresh.length) {
      // A pinch at an existing end retunes it. Two free pinches
      // create a new string and keep its direction, including crossed ends.
      for (const p of fresh) {
        const near = endpoint(p.pinch, pointer && pinches.length === 2 ? 0 : 0.044)
        if (near) {
          grips.set(p.id, near)
          break
        }
      }
      if (!grips.size && pinches.length === 2 && wires.length < LIMIT) {
        draft = wire(pinches[0].pinch, pinches[1].pinch)
        grips.set(pinches[0].id, { wire: draft, end: 'a' })
        grips.set(pinches[1].id, { wire: draft, end: 'b' })
      }
    }
    for (const [id, g] of grips) {
      const target = input.get(id)!.pinch!
      const old = g.wire[g.end]
      const d = distance(old, target, aspect)
      if (d > 0.0014) g.wire[g.end] = pointer ? target : mix(old, target, d > 0.022 ? 0.92 : 0.52)
      g.wire.pitch = tune(span(g.wire))
      if (!draft) retune(g.wire)
    }
    const hits: Strike[] = []
    for (const p of players) if (!p.pinch && !grips.has(p.id)) sweep(p.id, p.tip, time, hits)
    // One string can ring only once per instant, even when two fingers meet.
    const sounded = new Set<number>()
    for (const hit of hits.sort((a, b) => a.fraction - b.fraction)) {
      if (!sounded.has(hit.wire.id)) {
        strike(hit)
        sounded.add(hit.wire.id)
      }
    }
  }
  return {
    snapshot() {
      // A pinch can still be moving a string when a take finishes.
      return {
        next,
        wires: wires.map((w) => {
          for (const grip of grips.values())
            if (grip.wire === w && grip.original) return { ...grip.original }
          return { ...w }
        }),
      }
    },
    restore(saved: Wire[], serial: number) {
      reset()
      wires.splice(0, wires.length, ...saved)
      next = serial
    },
    wires,
    frame,
    reset,
    segment,
    endpoint,
    setAspect(value: number) {
      aspect = value
    },
    get draft() {
      return draft
    },
    get editing() {
      return grips.values().next().value?.wire
    },
    get valid() {
      return !draft || span(draft) >= MIN_SPAN
    },
    hands(time: number, tracks: TrackedHand[]) {
      const players = tracks.map((t) =>
        handPlayer(t, aspect, held.has(t.id) && time - lastTime <= GAP),
      )
      frame(time, players)
      return players
    },
    seed(a: Point, b: Point) {
      if (wires.length < LIMIT && distance(a, b, aspect) >= MIN_SPAN) wires.push(wire(a, b))
    },
    undo() {
      reset()
      return wires.pop()
    },
    clear() {
      reset()
      wires.length = 0
      next = 0
    },
  }
}
