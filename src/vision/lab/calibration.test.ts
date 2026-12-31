import { expect, it } from 'vitest'
import { resolveInstrumentLayout } from '../layouts'
import { fittedWidth, resizeKeys, measureRest } from './calibration'
import { TIPS } from '../gestures/keys'

function pose(id: number, y = 0.6) {
  const landmarks = Array.from({ length: 21 }, () => ({ x: 0.4, y: 0.75, z: 0 }))
  for (const tip of TIPS) landmarks[tip].y = y
  return { id, hand: { landmarks, score: 0.9, handedness: 'Right' as const } }
}
it('fits a pair despite reordering and preserves the original threshold at low noise', () => {
  const read = measureRest()
  for (let i = 0; i < 40; i++)
    expect(read(i / 20, i % 2 ? [pose(1), pose(2)] : [pose(2), pose(1)]).done).toBe(false)
  expect(read(2, [pose(2), pose(1)])).toMatchObject({ center: 64, travel: 25, done: true })
})
it('raises the threshold on measured jitter and ignores a single outlier', () => {
  const read = measureRest()
  for (let i = 0; i < 40; i++) read(i / 20, [pose(1, i === 10 ? 0.93 : 0.6 + (i % 2) * 0.021)])
  expect(read(2, [pose(1)]).travel).toBeGreaterThan(25)
})
it('restarts after loss or ID change and times out without applying a partial fit', () => {
  const read = measureRest()
  for (let i = 0; i < 39; i++) read(i / 20, [pose(1)])
  read(1.96, [])
  expect(read(2, [pose(1)]).done).toBe(false)
  expect(read(4, [pose(2)]).done).toBe(false)
  expect(read(9, [])).toMatchObject({ done: true })
  expect(read(10, []).center).toBeUndefined()
})
it.each([0.1, 0.8])('rejects unreachable fingertip height %s', (y) => {
  const read = measureRest()
  for (let i = 0; i < 40; i++) read(i / 20, [pose(1, y)])
  expect(read(2, [pose(1, y)]).center).toBeUndefined()
})
it('rejects actual tapping during calibration', () => {
  const read = measureRest()
  for (let i = 0; i < 40; i++) read(i / 20, [pose(1, 0.6 + (i % 2) * 0.1)])
  expect(read(2, [pose(1)]).travel).toBeUndefined()
})

it('rejects a rigid hand moving down during fitting', () => {
  const read = measureRest()
  for (let i = 0; i <= 40; i++) {
    const hand = pose(1)
    for (const point of hand.hand.landmarks) point.y += i * 0.004
    const result = read(i / 20, [hand])
    if (i === 40) expect(result.center).toBeUndefined()
  }
})
it('rejects two still hands that cannot share one playable keyboard band', () => {
  const read = measureRest()
  for (let i = 0; i < 40; i++) read(i / 20, [pose(1, 0.42), pose(2, 0.72)])
  const result = read(2, [pose(1, 0.42), pose(2, 0.72)])
  expect(result.done).toBe(true)
  expect(result.center).toBeUndefined()
  expect(result.message).toContain('same height')
})

it('fits the more compact hand and keeps all 15 key centers and hit zones aligned', () => {
  const layout = resolveInstrumentLayout('keys', 'C', 'major', false)
  const read = measureRest()
  const make = (id: number, span: number) => {
    const h = pose(id)
    TIPS.forEach((tip, i) => (h.hand.landmarks[tip].x = 0.3 + (i * span) / 4))
    return h
  }
  let reading
  for (let i = 0; i <= 40; i++) reading = read(i / 20, [make(1, 0.15), make(2, 0.23)])
  expect(reading?.span).toBeCloseTo(0.15)
  const width = fittedWidth(layout, reading!.span!)
  expect(width).toBe(61)
  const keys = resizeKeys(layout, width)
  expect(keys.lines.map((l) => l.resolvedNote)).toEqual(layout.lines.map((l) => l.resolvedNote))
  expect(keys.lines[4].x0 - keys.lines[0].x0).toBeCloseTo(0.15)
  expect(keys.lines[0].x0 + keys.lines[14].x1).toBeCloseTo(1)
  expect(fittedWidth(layout, 0.5)).toBe(100)
  expect(fittedWidth(layout, 0.07)).toBe(40)
})

it('fits a taller band to long fingers while preserving the default width model', () => {
  const read = measureRest()
  const h = pose(1)
  TIPS.forEach(
    (tip, i) =>
      (h.hand.landmarks[tip] = { x: 0.35 + i * 0.04, y: [0.67, 0.5, 0.43, 0.52, 0.63][i], z: 0 }),
  )
  for (let i = 0; i < 40; i++) read(i / 20, [h])
  const result = read(2, [h])
  expect(result.keyHeight).toBeGreaterThan(28)
  expect(result.center! - result.keyHeight! / 2).toBeLessThanOrEqual(43)
  expect(result.center! + result.keyHeight! / 2).toBeGreaterThanOrEqual(77)
  expect(result.span).toBeCloseTo(0.16)
})
it('fits a low tabletop hover inside the frame and uses a lighter tap', () => {
  const read = measureRest(true)
  for (let i = 0; i < 40; i++) read(i / 20, [pose(1, 0.84)])
  const r = read(2, [pose(1, 0.84)])
  expect(r.travel).toBe(18)
  expect(r.center! + r.keyHeight! / 2).toBeLessThanOrEqual(100)
  expect(r.center! - r.keyHeight! / 2).toBeGreaterThanOrEqual(0)
})
it('waits for a tabletop hand and fits a low hover with room to tap', () => {
  const read = measureRest(true)
  expect(read(0, []).done).toBe(false)
  expect(read(12, []).done).toBe(false)
  for (let i = 0; i < 40; i++) read(13 + i / 20, [pose(1, 0.94)])
  const r = read(15, [pose(1, 0.94)])
  expect(r.travel).toBe(18)
  expect(r.center! + r.keyHeight! / 2).toBeLessThanOrEqual(100)
  expect(r.center! + r.keyHeight! / 2).toBeGreaterThanOrEqual(96)
})
it('rejects a tabletop pose without visible tap clearance', () => {
  const read = measureRest(true)
  for (let i = 0; i < 40; i++) read(i / 20, [pose(1, 0.98)])
  const r = read(2, [pose(1, 0.98)])
  expect(r.center).toBeUndefined()
  expect(r.message).toContain('bottom edge')
})

it('positions tabletop keys around a distant hand on the left and adjusts tap distance', () => {
  const read = measureRest(true, true)
  const h = pose(1, 0.77)
  TIPS.forEach((tip, i) => {
    h.hand.landmarks[tip].x = 0.25 + i * 0.025
    h.hand.landmarks[tip - 3].y = 1.2
  })
  for (let i = 0; i < 40; i++) read(i / 20, [h])
  const result = read(2, [h])
  expect(result).toMatchObject({ horizontal: 30, center: 78, travel: 12 })
  const layout = resolveInstrumentLayout('keys', 'C', 'major', false)
  const { lines } = resizeKeys(
    layout,
    fittedWidth(layout, result.span!, result.extent),
    result.horizontal,
  )
  expect((lines[7].x0 + lines[7].x1) / 2).toBeCloseTo(0.3)
  expect(resizeKeys(layout, 90, 5).lines[0].x0).toBeCloseTo(0)
  expect(resizeKeys(layout, 90, 95).lines[14].x1).toBeCloseTo(1)
})
it('includes both hands even when the smaller hand alone would make keys too narrow', () => {
  const layout = resolveInstrumentLayout('keys', 'C', 'major', false)
  const read = measureRest(true)
  const pair = [pose(1), pose(2)]
  pair.forEach((h, j) =>
    TIPS.forEach((t, i) => (h.hand.landmarks[t].x = 0.12 + j * 0.5 + i * 0.025)),
  )
  for (let i = 0; i < 40; i++) read(i / 20, pair)
  const r = read(2, pair)
  const { lines } = resizeKeys(layout, fittedWidth(layout, r.span!, r.extent), r.horizontal)
  expect(lines[0].x0).toBeLessThan(0.12)
  expect(lines[14].x1).toBeGreaterThan(0.72)
})
