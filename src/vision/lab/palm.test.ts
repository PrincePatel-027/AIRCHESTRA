import { expect, it } from 'vitest'
import { CAMERA_WIDTH, CAMERA_HEIGHT } from '../../contracts/constants'
import { TIPS } from '../gestures/keys'
import { createHandIdentityTracker, type TrackedHand } from '../hands'
import { resolveInstrumentLayout } from '../layouts'
import { measurePalm, resizeKeys, fittedWidth } from './calibration'
import { palmKeys } from './palm'

const layout = resolveInstrumentLayout('keys', 'C', 'major', false)
const pitch = layout.lines[0].x1 - layout.lines[0].x0
const aspect = CAMERA_WIDTH / CAMERA_HEIGHT
const note = (i: number) => layout.lines[i].resolvedNote
// Articulated fingers with constant bone lengths. Rotate toward depth for a curl.
function hand(bends: Record<number, number> = {}, id = 1, shift = 0): TrackedHand {
  const landmarks = [{ x: 0.5 + shift + (id === 1 ? -3 : 3) * pitch, y: 0.37, z: 0 }]
  TIPS.forEach((tip, index) => {
    const key = layout.lines[(id === 1 ? 2 : 8) + index]
    const x = shift + (key.x0 + key.x1) / 2
    let y = 0.52,
      z = 0
    landmarks.push({ x, y, z })
    for (const [length, theta] of [
      [0.085, 0],
      [0.065, 1.25],
      [0.05, 2.2],
    ]) {
      const angle = (bends[tip] ?? 0) * theta
      y += length * Math.cos(angle)
      z += (length * Math.sin(angle)) / aspect
      landmarks.push({ x, y, z })
    }
  })
  return { id, hand: { landmarks, handedness: id === 1 ? 'Right' : 'Left', score: 0.95 } }
}

function setup(threshold = 0.22) {
  const notes: number[] = [],
    offs: string[] = []
  const tracker = palmKeys({
    id: () => String(notes.length + 1),
    emitNote: (e, via) => notes.push(...(via ?? []), e.note),
    emitOff: (e) => offs.push(e.id),
  })
  let frame = 0
  function push(...tracks: TrackedHand[]) {
    return tracker.push(frame++ / 9, tracks, layout, 0.72, 0.2, threshold)
  }
  function rest(...tracks: TrackedHand[]) {
    for (let i = 0; i < 4; i++) push(...tracks)
  }
  return { notes, offs, tracker, push, rest }
}

it('keeps extended hands silent during translation, rotation, perspective shortening and jitter', () => {
  const s = setup()
  s.rest(hand())
  for (let i = 0; i < 90; i++) {
    const h = hand({ 8: 0.25 }, 1, 0.07 * Math.sin(i / 5))
    const a = 0.2 * Math.sin(i / 8),
      scale = 1 + 0.15 * Math.cos(i / 8)
    for (const [j, p] of h.hand.landmarks.entries()) {
      const x = (p.x - 0.5) * aspect,
        y = (p.y - 0.55) * (0.84 + 0.16 * Math.cos(i / 4))
      p.x = 0.5 + (scale * (x * Math.cos(a) - y * Math.sin(a))) / aspect
      p.y =
        0.55 +
        0.03 * Math.cos(i) +
        scale * (x * Math.sin(a) + y * Math.cos(a)) +
        0.002 * Math.sin(i + j)
      p.z *= scale
    }
    s.push(h)
  }
  expect(s.notes).toEqual([])
})

it('plays only the pre-curl target even if the tip moves toward a neighbour and holds beyond ten seconds', () => {
  const s = setup()
  s.rest(hand())
  const h = hand({ 8: 1, 12: 0.4 })
  h.hand.landmarks[8].x += pitch * 0.8
  for (let i = 0; i < 100; i++) s.push(h)
  expect(s.notes).toEqual([note(3)])
  expect(s.offs).toEqual([])
  s.push(hand())
  expect(s.offs).toEqual(['1'])
})

it('plays chords independently and allows a quick reverse slide to the original key', () => {
  const s = setup()
  s.rest(hand(), hand({}, 2))
  s.push(hand({ 8: 1, 16: 1 }), hand({ 8: 1 }, 2))
  expect(s.notes).toEqual([note(3), note(5), note(9)])
  s.push(hand({ 8: 1 }), hand({}, 2))
  expect(s.offs).toEqual(['2', '3'])
  s.push(hand({ 8: 1 }, 1, 3 * pitch))
  s.push(hand({ 8: 1 }))
  expect(s.notes.slice(3)).toEqual([4, 5, 6, 5, 4, 3].map(note))
  s.tracker.reset(1)
  expect(s.offs).toHaveLength(5)
})

it('shares a voice while either hand is holding the same note', () => {
  const s = setup()
  s.rest(hand(), hand({}, 2, -2 * pitch))
  s.push(hand({ 20: 1 }), hand({ 4: 1 }, 2, -2 * pitch))
  s.push(hand(), hand({ 4: 1 }, 2, -2 * pitch))
  expect(s.notes).toEqual([note(6)])
  expect(s.offs).toEqual([])
  s.push(hand(), hand({}, 2, -2 * pitch))
  expect(s.offs).toEqual(['1'])
})

it('bridges a single lost frame at 9 Hz with a new ID, then releases on loss and requires a fresh open pose', () => {
  const s = setup()
  const identity = createHandIdentityTracker(250)
  let i = 0
  const next = (h?: TrackedHand) => s.push(...identity.update(h ? [h.hand] : [], i++ / 9))
  for (let j = 0; j < 4; j++) next(hand())
  const before = next(hand({ 8: 1 }))
  next()
  const after = next(hand({ 8: 1 }))
  expect(before[0].handId).not.toBe(after[0].handId)
  expect(after).toHaveLength(5)
  expect(after.some((v) => v.state === 'down')).toBe(true)
  expect(s.offs).toEqual([])
  next()
  next()
  for (let j = 0; j < 8; j++) next(hand({ 8: 1 }))
  expect(s.notes).toEqual([note(3)])
  expect(s.offs).toEqual(['1'])
})

it('requires confirmation for a light curl and respects the sensitivity control', () => {
  for (const threshold of [0.22, 0.3]) {
    const s = setup(threshold)
    s.rest(hand())
    s.push(hand({ 12: 0.57 }))
    s.push(hand())
    s.push(hand({ 12: 0.57 }))
    expect(s.notes).toEqual([])
    s.push(hand({ 12: 0.57 }))
    expect(s.notes).toEqual(threshold < 0.3 ? [note(4)] : [])
  }
})

it('fits around visible fingers and keeps a clipped thumb out of calibration', () => {
  const measure = measurePalm(layout),
    h = hand()
  h.hand.landmarks[4].x = -0.1
  h.hand.landmarks[8].y = 0.54
  for (let i = 0; i < 9; i++) expect(measure(i / 9, [h]).done).toBe(false)
  const reading = measure(1, [h])
  expect(reading).toMatchObject({ done: true, center: 63 })
  expect(reading.horizontal).toBeLessThan(50)
  expect(reading.keyHeight).toBeGreaterThanOrEqual(30)
  expect(reading.span).toBeCloseTo(3 * pitch)
})

it('separates fingers with uneven spacing even when a span-only fit overlaps', () => {
  const measure = measurePalm(layout),
    h = hand()
  const positions = [0.39, 0.48, 0.51, 0.54, 0.57]
  TIPS.forEach((tip, i) => (h.hand.landmarks[tip].x = positions[i]))
  for (let i = 0; i < 9; i++) measure(i / 9, [h])
  const fit = measure(1, [h])
  function keys(width: number, center: number) {
    const lines = resizeKeys(layout, width, center).lines
    return new Set(positions.map((x) => lines.findIndex((l) => l.x0 <= x && l.x1 > x)))
  }
  expect(keys(fittedWidth(layout, 0.18), 48).size).toBeLessThan(5)
  const assigned = keys(fit.width!, fit.horizontal!)
  expect(assigned.has(-1)).toBe(false)
  expect(assigned.size).toBe(5)
})

it('does not trigger on entering folded, losing a tip, or switching hands during a gap', () => {
  const s = setup()
  for (let i = 0; i < 10; i++) s.push(hand({ 8: 1 }))
  s.rest(hand())
  const hidden = hand({ 8: 1 })
  hidden.hand.landmarks[8].y = 1.01
  s.push(hidden)
  s.push(hand({ 8: 1 }))
  expect(s.notes).toEqual([])
  s.push(hand())
  s.push(hand({ 8: 1 }))
  s.push()
  s.push(hand({ 8: 1 }, 2, -6 * pitch))
  expect(s.notes).toEqual([note(3)])
  expect(s.offs).toEqual(['1'])
})

it('ignores apparent direction reversal when the finger points nearly straight at the camera', () => {
  const s = setup()
  s.rest(hand())
  const h = hand()
  for (const [i, dy, z] of [
    [6, 0.01, 0.084],
    [7, 0.009, 0.149],
    [8, 0.006, 0.199],
  ]) {
    const p = h.hand.landmarks[i]
    p.y = 0.52 + dy
    p.z = z / aspect
  }
  s.rest(h)
  expect(s.notes).toEqual([])
})

it('selects all 15 keys from open targets using all five fingers at 9 Hz', () => {
  const s = setup()
  for (let group = 0; group < 3; group++) {
    const dx = (group * 5 - 2) * pitch
    s.rest(hand({}, 1, dx))
    for (const finger of TIPS) {
      s.push(hand({ [finger]: 1 }, 1, dx))
      s.push(hand({}, 1, dx))
    }
  }
  expect(s.notes).toEqual(layout.lines.map((l) => l.resolvedNote))
  expect(s.offs).toHaveLength(15)
})
