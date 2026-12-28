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
