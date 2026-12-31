import { expect, it } from 'vitest'
import { flatTaps } from './flat'
import { resolveInstrumentLayout } from '../layouts'
import { measureRest } from './calibration'
const layout = resolveInstrumentLayout('keys', 'C', 'major', false)
const keys = layout.lines.map((_, i) => i)
function frame(indices: number[], dy = 0, offset = 0, light = 0) {
  const a = new Uint8Array(320 * 240).fill(50 + light)
  for (const i of indices) {
    const line = layout.lines[i]
    const mid = Math.round((line.x0 + line.x1) * 160) + offset
    for (let y = 95; y < 216 + dy; y++)
      for (let x = mid - 6; x < mid + 6; x++)
        a[y * 320 + x] = light + (y > 201 + dy && y < 212 + dy ? 210 : 148)
  }
  return a
}
function setup() {
  const notes: number[] = [],
    ends: string[] = []
  const tracker = flatTaps({
    id: () => String(notes.length + 1),
    emitNote: (e) => notes.push(e.note),
    emitOff: (e) => ends.push(e.id),
  })
  const push = (t: number, a: Uint8Array) => tracker.push(t, a, layout, 0.79, 0.21, 0.018)
  return { push, notes, ends, tracker }
}
it.each(keys)('plays key %i on return at 9 fps without landmarks', (i) => {
  const { push, notes, ends } = setup()
  push(0, frame([i]))
  expect(push(0.111, frame([i], -8))?.[i]).toBe(true)
  expect(notes).toEqual([])
  push(0.222, frame([i]))
  push(0.333, frame([i]))
  push(0.444, frame([i]))
  push(0.555, frame([i]))
  expect(notes).toEqual([layout.lines[i].resolvedNote])
  expect(ends).toEqual(['1'])
})
it('keeps still, sideways, exposure and broad movement silent', () => {
  const { push, notes } = setup()
  const a = [4]
  ;[
    frame([]),
    frame(a),
    frame(a),
    frame(a, 0, 0, 40),
    frame(a),
    frame(a, 0, 8),
    frame(a),
    frame(keys),
    frame(keys, -7),
    frame(keys),
  ].forEach((pixels, i) => push(i * 0.08, pixels))
  expect(notes).toEqual([])
})
it('does not finish a tap after losing camera frames', () => {
  const { push, notes } = setup()
  push(0, frame([9]))
  push(0.1, frame([9], -7))
  push(0.5, frame([9]))
  expect(notes).toEqual([])
})
it('releases separated simultaneous taps on reset', () => {
  const { push, notes, ends, tracker } = setup()
  push(0, frame([4, 10]))
  push(0.1, frame([4, 10], -6))
  push(0.2, frame([4, 10]))
  expect(notes).toHaveLength(2)
  tracker.reset(0.21)
  expect(ends).toHaveLength(2)
})
it('falls back to current layout after four seconds without a skeleton', () => {
  const fit = measureRest(true, true, true)
  expect(fit(0, []).done).toBe(false)
  expect(fit(4.1, [])).toMatchObject({ done: true })
})
it('fits a flat hand close to the lower edge at 9 fps', () => {
  const fit = measureRest(true, true, true)
  const landmarks = Array.from({ length: 21 }, (_, i) => ({
    x: 0.52 + i * 0.02,
    y: i === 12 ? 0.98 : 0.82,
    z: 0,
  }))
  const hands = [{ id: 2, hand: { landmarks, score: 0.98, handedness: 'Left' as const } }]
  for (let i = 0; i < 9; i++) fit(i / 9, hands)
  const result = fit(1, hands)
  expect(result.center! + result.keyHeight! / 2).toBe(100)
})

it('ignores small repeated rest shifts instead of accumulating them', () => {
  const { push, notes } = setup()
  for (let i = 0; i < 80; i++) push(i / 25, frame([4], [0, -2, -1, -3, -2, 0][i % 6]))
  expect(notes).toEqual([])
})
it('waits for a return to the same resting position', () => {
  const { push, notes } = setup()
  ;[0, -12, -8, -7, -8, -9, -8].forEach((dy, i) => push(i / 9, frame([4], dy)))
  expect(notes).toEqual([])
  push(7 / 9, frame([4]))
  expect(notes).toEqual([67])
})
it('plays gradual low-contrast lifts at 30 fps with noisy pixels', () => {
  const { push, notes } = setup()
  let seed = 5
  ;[0, 0, 0, 0, -1, -2, -3, -4, -5, -6, -7, -8, -7, -6, -4, -3, -1, 0, 0].forEach((dy, i) => {
    const pixels = frame([4], dy)
    for (let j = 0; j < pixels.length; j++) {
      seed = (seed * 1664525 + 1013904223) >>> 0
      pixels[j] = 60 + pixels[j] * 0.42 + (seed >>> 28) - 8
    }
    push(i / 30, pixels)
  })
  expect(notes).toEqual([67])
})
it('ignores a three-key hand shift and return', () => {
  const { push, notes } = setup()
  ;[0, -8, 0].forEach((dy, i) => push(i / 9, frame([4, 5, 6], dy)))
  expect(notes).toEqual([])
})
it('repeats on the same key with a one pixel change of resting height', () => {
  const { push, notes, ends } = setup()
  ;[0, -7, -1, -9, 0].forEach((dy, i) => push(i / 9, frame([4], dy)))
  expect(notes).toEqual([67, 67])
  expect(ends).toHaveLength(1)
})
it('distinguishes a tap from drifting fingers against a textured background', () => {
  const { push, notes } = setup()
  let seed = 45
  function noise() {
    seed = (1664525 * seed + 1013904223) >>> 0
    return seed / 4294967296
  }
  const pattern = Float32Array.from(
    { length: 320 * 240 },
    (_, i) => 80 + 20 * Math.sin((i % 320) * 0.31) + 18 * Math.cos(Math.floor(i / 320) * 0.25),
  )
  for (let t = 0; t < 108; t++) {
    const pixels = new Uint8Array(pattern.length)
    const light = 7 * Math.sin(t * 0.4)
    for (let i = 110 * 320; i < pixels.length; i++) pixels[i] = pattern[i] + light + 18 * noise()
    for (let i = 4; i <= 8; i++) {
      const mid = Math.round((layout.lines[i].x0 + layout.lines[i].x1) * 160)
      const end =
        201 + Math.round(1.5 * Math.sin(t * 0.73 + i)) - (t >= 54 && t % 9 === 4 && i === 6 ? 9 : 0)
      for (let y = 110; y < end; y++)
        for (let x = -7; x <= 7; x++)
          if (y < end - x * x * 0.09)
            pixels[y * 320 + mid + x] =
              135 + light + 18 * noise() + (y > end - 13 && y < end - 4 ? 22 : 0)
    }
    push(t / 9, pixels)
    if (t === 53) expect(notes).toEqual([])
  }
  expect(notes).toEqual(Array(6).fill(layout.lines[6].resolvedNote))
})
