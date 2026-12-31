import { expect, it } from 'vitest'
import type { TrackedHand } from '../../hands'
import { strings, handPlayer, tune, nameOf, LIMIT, type Player, type Strike } from './strings'

function finger(x: number, y: number, id = 1, pinch = false): Player {
  const tip = { x, y }
  return { id, tip, pinch: pinch ? tip : undefined }
}
const grip = (x: number, y: number, id = 1) => finger(x, y, id, true)
function setup() {
  const hits: Strike[] = [],
    bends: number[] = []
  const s = strings(
    (h) => hits.push(h),
    (w) => bends.push(w.pitch),
  )
  return { s, hits, bends }
}
function pose(scale: number, spread: number): TrackedHand {
  const p = Array.from({ length: 21 }, () => ({ x: 0.45, y: 0.5, z: 0 }))
  p[0].y += scale
  p[4].x += scale * spread
  return { id: 1, hand: { score: 0.98, handedness: 'Left', landmarks: p } }
}

it('pinch thresholds scale with hand size and use separate release hysteresis', () => {
  for (const scale of [0.09, 0.21]) {
    expect(handPlayer(pose(scale, 0.18), 1, false).pinch).toBeDefined()
    expect(handPlayer(pose(scale, 0.41), 1, false).pinch).toBeUndefined()
    expect(handPlayer(pose(scale, 0.41), 1, true).pinch).toBeDefined()
    expect(handPlayer(pose(scale, 0.75), 1, true).pinch).toBeUndefined()
  }
})
it('creates a tilted string with two pinches, swaps detection order and releases silently', () => {
  const { s, hits } = setup()
  s.frame(0, [grip(0.44, 0.51)])
  expect(s.draft).toBeUndefined()
  s.frame(0.1, [grip(0.44, 0.51), grip(0.55, 0.46, 2)])
  expect(s.wires).toHaveLength(0)
  s.frame(0.2, [grip(0.75, 0.28, 2), grip(0.2, 0.55)])
  const preview = { ...s.draft! }
  s.frame(0.3, [finger(0.17, 0.65), finger(0.77, 0.23, 2)])
  expect(s.wires[0]).toEqual({ ...preview, pitch: Math.round(preview.pitch) })
  expect(s.draft).toBeUndefined()
  expect(hits).toEqual([])
})
it('cancels tiny pinches, missing hands and abandoned edits', () => {
  const { s } = setup()
  s.frame(0, [grip(0.43, 0.52), grip(0.46, 0.53, 2)])
  s.frame(0.04, [finger(0.43, 0.52), finger(0.46, 0.53, 2)])
  expect(s.wires).toEqual([])
  s.frame(0.1, [grip(0.33, 0.52), grip(0.66, 0.53, 2)])
  s.frame(0.18, [])
  s.frame(0.38, [])
  expect(s.draft).toBeUndefined()
  expect(s.wires).toEqual([])
  s.seed({ x: 0.1, y: 0.5 }, { x: 0.9, y: 0.5 })
  const original = { ...s.wires[0] }
  s.frame(0.44, [grip(0.1, 0.5)])
  s.frame(0.5, [grip(0.3, 0.5)])
  s.frame(0.6, [])
  s.frame(0.81, [])
  expect(s.wires[0]).toEqual(original)
})
it('keeps a drawing through one dropped frame and a nearby hand ID change', () => {
  const { s } = setup()
  s.frame(0, [grip(0.33, 0.51), grip(0.67, 0.49, 2)])
  s.frame(0.1, [grip(0.33, 0.51)])
  s.frame(0.2, [grip(0.33, 0.51), grip(0.71, 0.48, 3)])
  s.frame(0.3, [finger(0.36, 0.47), finger(0.72, 0.5, 3)])
  expect(s.wires).toHaveLength(1)
  expect(s.wires[0].b.x).toBeGreaterThan(0.68)
})
it.each([9, 15, 30])('plays only the crossed segments, in both directions, at %i fps', (fps) => {
  const { s, hits } = setup()
  s.seed({ x: 0.1, y: 0.62 }, { x: 0.9, y: 0.72 })
  s.seed({ x: 0.1, y: 0.55 }, { x: 0.9, y: 0.45 })
  s.seed({ x: 0.1, y: 0.24 }, { x: 0.9, y: 0.34 })
  s.seed({ x: 0.01, y: 0.4 }, { x: 0.26, y: 0.43 })
  s.frame(0, [finger(0.51, 0.18)])
  s.frame(1 / fps, [finger(0.51, 0.82)])
  s.frame(3 / fps, [finger(0.51, 0.18)])
  expect(hits.map((h) => h.wire.id)).toEqual([2, 1, 0, 0, 1, 2])
  expect(hits.map((h) => h.direction)).toEqual([1, 1, 1, -1, -1, -1])
})
it('plays two intersecting strings and deduplicates simultaneous fingers', () => {
  const { s, hits } = setup()
  s.seed({ x: 0.2, y: 0.2 }, { x: 0.8, y: 0.8 })
  s.seed({ x: 0.8, y: 0.2 }, { x: 0.2, y: 0.8 })
  s.frame(0, [finger(0.4, 0.5), finger(0.6, 0.5, 2)])
  s.frame(0.09, [finger(0.6, 0.5), finger(0.4, 0.5, 2)])
  expect(hits).toHaveLength(2)
  expect(hits[0].at).toBeCloseTo(0.5)
})
it('rejects hovering, jitter, slow drift, reappearance and skipped tracking', () => {
  const { s, hits } = setup()
  s.seed({ x: 0.1, y: 0.5 }, { x: 0.9, y: 0.5 })
  ;[0.496, 0.502, 0.498, 0.504, 0.498, 0.49, 0.496, 0.502].forEach((y, i) =>
    s.frame(i * 0.1, [finger(0.33, y)]),
  )
  s.frame(0.8, [])
  s.frame(0.9, [finger(0.33, 0.32)])
  s.frame(1.3, [finger(0.33, 0.67)])
  s.frame(1.4, [finger(0.39, 0.32, 3)])
  expect(hits).toEqual([])
})
it('bends continuously, permits free-hand plucks and never plucks a stationary tip', () => {
  const { s, hits, bends } = setup()
  s.seed({ x: 0.2, y: 0.5 }, { x: 0.8, y: 0.5 })
  s.frame(0, [grip(0.8, 0.5), finger(0.4, 0.45, 2)])
  s.frame(0.08, [grip(0.55, 0.3), finger(0.4, 0.45, 2)])
  expect(hits).toEqual([])
  expect(bends.at(-1)).toBeGreaterThan(bends[0])
  s.frame(0.18, [grip(0.55, 0.3), finger(0.4, 0.26, 2)])
  expect(hits).toHaveLength(1)
  s.frame(0.23, [finger(0.55, 0.3), finger(0.4, 0.2, 2)])
  expect(s.wires[0].pitch).toBe(Math.round(bends.at(-1)!))
  expect(nameOf(tune(0.4))).toBe('C4')
  expect(tune(0.2) - tune(0.4)).toBeCloseTo(12)
})
it('keeps pointer drags across pauses, limits string count and supports undo', () => {
  const { s } = setup()
  s.frame(0, [grip(0.2, 0.6), grip(0.2, 0.6, 2)], true)
  s.frame(1, [grip(0.2, 0.6), grip(0.7, 0.6, 2)], true)
  s.frame(2, [finger(0.2, 0.6), finger(0.7, 0.6, 2)], true)
  expect(s.wires).toHaveLength(1)
  for (let i = 0; i < LIMIT; i++) s.seed({ x: 0.1, y: 0.05 * i }, { x: 0.9, y: 0.05 * i })
  expect(s.wires).toHaveLength(LIMIT)
  s.undo()
  expect(s.wires).toHaveLength(LIMIT - 1)
  s.clear()
  expect(s.wires).toHaveLength(0)
})
