import type { ResolvedInstrument } from '../layouts'
import type { VisionEngineOptions } from '../engine'

const W = 320,
  H = 240
type Line = ResolvedInstrument['lines'][number]
type Stroke = { up: number; down: number; started: number; id?: string; off?: number }

// Compare narrow strips above each key with the previous frame. Require a
// moving edge to match after a vertical shift, not simply a brightness change.
function shift(a: Uint8Array, b: Uint8Array, line: Line, top: number, bottom: number) {
  const x0 = Math.max(0, Math.ceil(line.x0 * W)),
    x1 = Math.min(W, Math.ceil(line.x1 * W))
  let best = 0,
    score = 0
  for (let y = Math.max(0, top); y <= bottom - 10; y += 5) {
    const error = (dy: number) => {
      let sum = 0
      for (let j = y; j < y + 10; j += 2)
        for (let x = x0; x < x1; x += 2) sum += Math.abs(a[j * W + x] - b[(j + dy) * W + x])
      return sum
    }
    const still = error(0)
    if (still < 5 * Math.ceil((x1 - x0) / 2) * 9 || still <= score) continue
    let min = still,
      delta = 0
    for (let d = 1; d <= 16; d++)
      for (const dy of [-d, d]) {
        if (y + dy < 0 || y + 9 + dy >= H) continue
        const e = error(dy)
        if (e < min) {
          min = e
          delta = dy
        }
      }
    if (min < still * 0.58 && still - min > score) {
      score = still - min
      best = delta
    }
  }
  return { delta: best, score }
}

export function flatTaps(events: Pick<VisionEngineOptions, 'emitNote' | 'emitOff' | 'id'>) {
  let prev: Uint8Array | undefined,
    last = 0
  const strokes = new Map<number, Stroke>()
  function reset(time: number) {
    for (const s of strokes.values()) if (s.id) events.emitOff({ id: s.id, time })
    strokes.clear()
    prev = undefined
  }
  function push(
    time: number,
    pixels: Uint8Array,
    layout: ResolvedInstrument,
    center: number,
    halfHeight: number,
    travel: number,
  ) {
    if (time - last > 0.25) reset(time)
    last = time
    const before = prev
    prev = pixels
    if (!before) return
    const movement = layout.lines.map((l) =>
      shift(
        before,
        pixels,
        l,
        Math.round((center - halfHeight) * H),
        Math.min(H, Math.round((center + halfHeight) * H)),
      ),
    )
    const broad = movement.filter((m) => m.delta !== 0).length >= 5
    const threshold = Math.max(3, Math.round(travel * H))
    for (const [i, { delta, score }] of movement.entries()) {
      const note = layout.lines[i].resolvedNote!
      const s = strokes.get(note) ?? { up: 0, down: 0, started: time }
      strokes.set(note, s)
      if (s.id && time >= s.off!) {
        events.emitOff({ time, id: s.id })
        s.id = undefined
      }
      if (broad || time - s.started > 0.85) {
        s.up = s.down = 0
      }
      if (broad || !delta || s.id) continue
      // A fingertip may straddle a boundary. Prefer the strongest local movement.
      if (score <= (movement[i - 1]?.score ?? 0) || score < (movement[i + 1]?.score ?? 0)) continue
      if (delta < 0) {
        if (!s.up || s.down) {
          s.started = time
          s.up = s.down = 0
        }
        s.up -= delta
      } else if (s.up >= threshold) {
        s.down += delta
        if (s.down >= threshold * 0.7 && time > s.started) {
          s.id = events.id()
          events.emitNote({
            id: s.id,
            time,
            source: 'gesture',
            instrument: 'keys',
            note,
            velocity: 0.72,
          })
          s.off = time + 0.26
          s.up = s.down = 0
        }
      } else s.up = 0
    }
    return movement.map((_, i) => strokes.get(layout.lines[i].resolvedNote!)!.up >= threshold)
  }
  return { push, reset }
}

export function flatCamera() {
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  ctx.setTransform(-1, 0, 0, 1, W, 0)
  return (video: HTMLVideoElement) => {
    ctx.drawImage(video, 0, 0, W, H)
    const rgba = ctx.getImageData(0, 0, W, H).data
    const pixels = new Uint8Array(W * H)
    for (let i = 0; i < pixels.length; i++)
      pixels[i] = (rgba[4 * i] + 2 * rgba[4 * i + 1] + rgba[4 * i + 2]) >> 2
    return pixels
  }
}
