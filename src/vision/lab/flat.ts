import type { ResolvedInstrument } from '../layouts'
import type { VisionEngineOptions } from '../engine'

const W = 320,
  H = 240
type Line = ResolvedInstrument['lines'][number]
type Lift = { row: number; score: number; start: number }
type Stroke = { rest: Float32Array; lift?: Lift; id?: string; off?: number; updated: number }

// Average across the key before searching. Vertical contrast survives exposure
// changes and avoids running a full block search over noisy camera pixels.
function profile(pixels: Uint8Array, line: Line, top: number, bottom: number) {
  const x0 = Math.max(0, Math.ceil(line.x0 * W)),
    x1 = Math.min(W, Math.ceil(line.x1 * W))
  const p = new Float32Array(bottom - top)
  for (let y = top; y < bottom; y++) {
    let sum = 0
    for (let x = x0; x < x1; x++) sum += pixels[y * W + x]
    p[y - top] = sum / (x1 - x0)
  }
  for (let j = 0; j < p.length - 3; j++) p[j] = p[j + 3] - p[j]
  return p.subarray(0, p.length - 3)
}

function difference(rest: Float32Array, current: Float32Array, row: number, dy = 0) {
  let total = 0
  for (let j = row - 3; j <= row + 3; j++) total += Math.abs(rest[j] - current[j + dy])
  return total / 7
}

function findLift(rest: Float32Array, current: Float32Array, threshold: number, time: number) {
  let best: Lift | undefined
  for (let y = Math.max(18, 3 + threshold); y < rest.length - 3; y++) {
    const edge = rest[y]
    if (Math.abs(edge) < 11 || Math.abs(current[y] - edge) < Math.abs(edge) * 0.5) continue
    const change = difference(rest, current, y)
    if (change < 6 || change <= (best?.score ?? 0)) continue
    let distance = 0,
      min = change
    for (let d = 1; d <= Math.min(22, y - 3); d++) {
      if (
        current[y - d] * Math.sign(edge) < Math.abs(edge) * 0.5 ||
        Math.abs(current[y - d] - rest[y - d]) < 7
      )
        continue
      const residual = difference(rest, current, y, -d)
      if (residual < min) {
        distance = d
        min = residual
      }
    }
    const score = change - min
    if (distance >= threshold && min < change * 0.55 && score > (best?.score ?? 6))
      best = { row: y, score, start: time }
  }
  return best
}

export function flatTaps(events: Pick<VisionEngineOptions, 'emitNote' | 'emitOff' | 'id'>) {
  let last = 0
  const strokes = new Map<number, Stroke>()
  function reset(time: number) {
    for (const s of strokes.values()) if (s.id) events.emitOff({ id: s.id, time })
    strokes.clear()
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
    const top = Math.max(0, Math.round((center - halfHeight) * H) - 18)
    const bottom = Math.min(H, Math.round((center + halfHeight) * H) + 6)
    const threshold = Math.max(3, Math.round(travel * H))
    const readings = layout.lines.map((line) => {
      const note = line.resolvedNote!
      const current = profile(pixels, line, top, bottom)
      const s: Stroke = strokes.get(note) ?? { rest: current, updated: time }
      strokes.set(note, s)
      if (s.id && time >= s.off!) {
        events.emitOff({ time, id: s.id })
        s.id = undefined
      }
      const lift = !s.lift ? findLift(s.rest, current, threshold, time) : undefined
      return { note, s, current, lift }
    })
    // An entire hand moving together should not sound the strongest key.
    const active = readings.map((r) => !!(r.lift || r.s.lift))
    const broad =
      active.filter(Boolean).length >= 5 ||
      active.some((v, i) => v && active[i + 1] && active[i + 2])
    for (const [i, { note, s, current, lift }] of readings.entries()) {
      if (broad || (s.lift && time - s.lift.start > 0.85)) {
        s.lift = undefined
        s.rest = current
        s.updated = time
        continue
      }
      if (s.lift) {
        // Compare with the original resting patch. A partial reversal or an
        // unrelated moving edge in the same key must not complete the tap.
        const row = s.lift.row
        // Allow one pixel of drift when the fingertip comes back down.
        const error = Math.min(
          difference(s.rest, current, row),
          difference(s.rest, current, row, -1),
          row + 4 < current.length ? difference(s.rest, current, row, 1) : Infinity,
        )
        if (error <= Math.max(3.5, s.lift.score * 0.36)) {
          if (s.id) events.emitOff({ time, id: s.id })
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
          s.lift = undefined
          s.rest = current
          s.updated = time
        }
        continue
      }
      if (lift) {
        const left = readings[i - 1],
          right = readings[i + 1]
        if (
          !left?.s.lift &&
          !right?.s.lift &&
          lift.score > (left?.lift?.score ?? 0) &&
          lift.score >= (right?.lift?.score ?? 0)
        )
          s.lift = lift
        else {
          s.rest = current
          s.updated = time
        }
      } else if (time - s.updated > 0.6) {
        s.rest = current
        s.updated = time
      }
    }
    return readings.map(({ s }) => !!s.lift)
  }
  return { push, reset }
}
export function flatCamera() {
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  ctx.setTransform(-1, 0, 0, 1, W, 0)
  const pixels = new Uint8Array(W * H)
  return (video: HTMLVideoElement) => {
    ctx.drawImage(video, 0, 0, W, H)
    const rgba = ctx.getImageData(0, 0, W, H).data
    for (let i = 0; i < pixels.length; i++)
      pixels[i] = (rgba[4 * i] + 2 * rgba[4 * i + 1] + rgba[4 * i + 2]) >> 2
    return pixels
  }
}
