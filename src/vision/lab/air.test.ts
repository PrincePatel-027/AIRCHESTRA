import { expect, it } from 'vitest'
import { CAMERA_HEIGHT, CAMERA_WIDTH } from '../../contracts/constants'
import { TIPS } from '../gestures/keys'
import type { TrackedHand } from '../hands'
import { resolveInstrumentLayout } from '../layouts'
import { airKeys } from './air'

const aspect = CAMERA_WIDTH / CAMERA_HEIGHT
const layout = resolveInstrumentLayout('keys', 'C', 'major', false)
const note = (i: number) => layout.lines[i].resolvedNote
type Pose = {
  id?: number
  side?: number
  x?: number
  y?: number
  angle?: number
  size?: number
  dip?: Record<number, number>
  depth?: number
}
function hand({
  id = 1,
  side = 1,
  x = 0.5,
  y = 0.42,
  angle = 0.4,
  size = 1,
  dip = {},
  depth = 0,
}: Pose = {}): TrackedHand {
  // Uneven heights, relaxed slightly bent fingers, not lined up over a strip.
  const point = (u: number, v: number) => ({
    x: x + ((u * Math.cos(angle) - v * Math.sin(angle)) * size) / aspect,
    y: y + (u * Math.sin(angle) + v * Math.cos(angle)) * size,
    z: 0,
  })
  const landmarks = [point(0, -0.125)]
  TIPS.forEach((tip, i) => {
    const a = (i - 2.5) * 0.055 * side
    const length = [0.07, 0.17, 0.205, 0.185, 0.132][i]
    for (const t of [0, 0.4, 0.73, 1]) {
      const p = point(a + (i - 2) * 0.008 * t, length * t + (i === 0 ? -0.035 : 0))
      p.y += (dip[tip] ?? 0) * t
      p.z = depth * t * (tip === 8 ? 1 : 0)
      landmarks.push(p)
    }
  })
  return { id, hand: { landmarks, score: 0.98, handedness: side > 0 ? 'Right' : 'Left' } }
}
function setup(effort = 0.82, hz = 9) {
  const notes: number[] = [],
    offs: string[] = [],
    sweeps: number[][] = []
  const driver = airKeys({
    id: () => String(notes.length + 1),
    emitNote: (e, via) => {
      notes.push(e.note)
      sweeps.push([...(via ?? [])])
    },
    emitOff: (e) => offs.push(e.id),
  })
  let frame = 0
  const push = (...hands: TrackedHand[]) => driver.push(frame++ / hz, hands, layout, effort)
  function hover(...hands: TrackedHand[]) {
    for (let i = 0; i < 7; i++) push(...hands)
    return push(...hands)
  }
  return { notes, offs, sweeps, push, hover, driver }
}

it('labels five distinct notes per hand at opposite slants and heights', () => {
  const s = setup()
  const { view } = s.hover(
    hand({ x: 0.29, y: 0.23, angle: 0.85 }),
    hand({ id: 2, side: -1, x: 0.71, y: 0.71, angle: -0.65 }),
  )
  expect(view.map((v) => v.note)).toEqual([2, 3, 4, 5, 6, 12, 11, 10, 9, 8].map(note))
  expect(s.notes).toEqual([])
})

it('stays silent when the whole hand translates, rotates or changes scale', () => {
  const s = setup()
  s.hover(hand())
  for (let i = 0; i < 100; i++) {
    const t = i / 8
    s.push(
      hand({
        x: 0.5 + 0.21 * Math.sin(t),
        y: 0.42 + 0.11 * Math.sin(t),
        angle: 0.4 + 0.5 * Math.sin(t),
        size: 1 + 0.18 * Math.cos(t),
      }),
    )
  }
  expect(s.notes).toEqual([])
})

it('ignores a knuckle jump under still fingertips and an unsupported tip spike', () => {
  const s = setup()
  s.hover(hand())
  for (let i = 0; i < 24; i++) {
    const h = hand()
    for (const k of [5, 9, 13, 17]) h.hand.landmarks[k].y -= 0.032 * Math.sin(i)
    s.push(h)
  }
  s.hover(hand())
  const h = hand()
  h.hand.landmarks[8].y += 0.025
  s.push(h)
  s.push(h)
  s.push(hand())
  expect(s.notes).toEqual([])
})

it('plays a small dip without curling and releases after a ten second hold', () => {
  const s = setup()
  s.hover(hand())
  for (let i = 0; i < 100; i++) s.push(hand({ dip: { 8: 0.016, 12: 0.005 } }))
  expect(s.notes).toEqual([note(6)])
  expect(s.offs).toEqual([])
  s.push(hand())
  expect(s.offs).toEqual(['1'])
})

it('can repeat six-pixel dips on every finger at 9 Hz', () => {
  const s = setup()
  s.hover(hand())
  for (const tip of TIPS) {
    for (let j = 0; j < 2; j++) s.push(hand({ dip: { [tip]: 6 / CAMERA_HEIGHT } }))
    s.push(hand())
  }
  expect(s.notes).toEqual([5, 6, 7, 8, 9].map(note))
  expect(s.offs).toHaveLength(5)
})

it('permits a two-hand chord and independent releases even if the track order changes', () => {
  const s = setup()
  const left = { x: 0.3, id: 1 },
    right = { x: 0.7, id: 2, side: -1 }
  s.hover(hand(left), hand(right))
  s.push(
    hand({ ...right, dip: { 8: 0.018 } }),
    hand({ ...left, dip: { 8: 0.019, 12: 0.019, 16: 0.019 } }),
  )
  expect(s.notes).toEqual([11, 3, 4, 5].map(note))
  s.push(hand({ ...left, dip: { 12: 0.019 } }), hand(right))
  expect(s.offs).toHaveLength(3)
  s.push(hand(left), hand(right))
  expect(s.offs).toHaveLength(4)
})

it('moves the five notes sideways without pointing, reaching every key, and sweeps when held', () => {
  const s = setup()
  const notes = new Set<number>()
  for (let key = 2; key <= 12; key++) {
    const x = 0.5 + (key - 7) / 15
    const view = s.hover(hand({ x })).view
    view.forEach((v) => notes.add(v.note))
  }
  expect([...notes]).toEqual(layout.lines.map((l) => l.resolvedNote))
  expect(s.notes).toEqual([])
  const dip = { 12: 0.018 }
  s.push(hand({ x: 0.5 + 5 / 15, dip }))
  s.push(hand({ x: 0.5 + 2 / 15, dip }))
  expect(s.notes).toEqual([note(12), note(9)])
  expect(s.sweeps[1]).toEqual([note(11), note(10)])
})

it('retains four fingers with a clipped thumb, bridges one lost frame then releases on loss', () => {
  const s = setup()
  const h = hand()
  h.hand.landmarks[4].x = 1.1
  expect(s.hover(h).view).toHaveLength(4)
  const dip = { 12: 0.018 }
  s.push(hand({ dip }))
  s.push()
  s.push(hand({ id: 5, dip }))
  expect(s.notes).toEqual([note(7)])
  expect(s.offs).toHaveLength(0)
  s.push()
  s.push()
  s.hover(hand({ id: 7, dip }))
  expect(s.notes).toHaveLength(1)
  expect(s.offs).toHaveLength(1)
})

it('learns a depth-dominant tap without sounding the demonstration and can restore the default', () => {
  const s = setup()
  s.driver.teach(0)
  s.hover(hand())
  const press = () => hand({ depth: 0.016 })
  s.push(press())
  s.push(press())
  expect(s.push(hand())).toMatchObject({ learning: false, custom: true })
  expect(s.notes).toEqual([])
  s.push(hand())
  s.push(press())
  expect(s.notes).toEqual([note(6)])
  s.driver.standard(2)
  expect(s.offs).toHaveLength(1)
  s.hover(hand())
  s.push(press())
  expect(s.notes).toHaveLength(1)
})

it('does not learn from an isolated spike or combine samples across hands', () => {
  const s = setup()
  s.driver.teach(0)
  const other = { id: 2, x: 0.7 }
  s.hover(hand(), hand(other))
  s.push(hand({ depth: 0.02 }), hand({ ...other, depth: 0.02 }))
  expect(s.push(hand(), hand(other))).toMatchObject({ learning: true, custom: false })
  for (let i = 0; i < 105; i++) s.push(hand())
  expect(s.push(hand())).toMatchObject({ learning: false, custom: false })
  expect(s.notes).toEqual([])
})

it('keeps the release point attached to the hand when the wrist changes height', () => {
  const s = setup()
  s.hover(hand())
  const dip = { 8: 0.02 }
  s.push(hand({ dip }))
  s.push(hand({ dip, y: 0.52 }))
  s.push(hand({ dip, y: 0.52 }))
  expect(s.offs).toEqual([])
  s.push(hand({ y: 0.52 }))
  expect(s.offs).toEqual(['1'])
  s.push(hand({ y: 0.35 }))
  s.push(hand({ y: 0.35, dip }))
  expect(s.notes).toEqual([note(6), note(6)])
})

// Synthetic laptop view. Rotating the palm towards the floor compresses
// different length fingers by different amounts, even with a fixed wrist.
function tilt(turn: number, dip = 0, options: Pose = {}) {
  const h = hand({ x: 0.18, angle: 0, ...options })
  for (const [i, p] of h.hand.landmarks.entries()) {
    p.y = 0.67 + (p.y - 0.295) * (turn - 1) + (p.x - 0.18) * 0.12
    if (i >= 9 && i <= 12) p.y += [0, 0.4, 0.73, 1][i - 9] * dip
  }
  return h
}

it('stays quiet as upright palms turn into a low hover at laptop frame rates', () => {
  for (const hz of [9, 11, 12]) {
    const s = setup(0.82, hz)
    const right = (turn: number) => tilt(turn, 0, { id: 2, side: -1, x: 0.81 })
    s.hover(tilt(0), right(0))
    for (let step = 1; step <= hz; step++) s.push(tilt(step / hz), right(step / hz))
    for (let i = 0; i < 3; i++) s.push(tilt(1), right(1))
    expect(s.notes).toEqual([])
    expect(s.push(tilt(1), right(1)).view).toHaveLength(10)
    s.push(tilt(1, 0.02), right(1))
    expect(s.notes).toEqual([note(2)])
  }
})

it('acquires still tips despite noisy knuckles without playing through calibration', () => {
  const s = setup(0.82, 11)
  for (let i = 0; i < 14; i++) {
    const h = tilt(1)
    for (const k of [5, 9, 13, 17]) h.hand.landmarks[k].y += i % 2 ? 0.014 : -0.014
    const { view } = s.push(h)
    if (i >= 3) expect(view).toHaveLength(5)
  }
  expect(s.notes).toEqual([])
})

it('releases a raised finger when its palm shifts down but its screen height barely changes', () => {
  const s = setup(0.82, 11)
  s.hover(hand())
  s.push(hand({ dip: { 12: 0.022 } }))
  const up = hand({ y: 0.439, dip: { 4: -0.02, 8: -0.019, 16: -0.02, 20: -0.018 } })
  s.push(up)
  s.push(up)
  expect(s.offs).toEqual(['1'])
  s.hover(up)
  expect(s.notes).toEqual([note(7)])
})

it('releases after most of a deep stroke even when the finger settles below its old rest', () => {
  const s = setup(0.82, 12)
  s.hover(tilt(1))
  s.push(tilt(1, 0.079))
  s.push(tilt(1, 0.022))
  s.push(tilt(1, 0.022))
  expect(s.notes).toEqual([note(2)])
  expect(s.offs).toEqual(['1'])
  s.hover(tilt(1, 0.022))
  expect(s.notes).toHaveLength(1)
})

it('plays a large supported middle-finger dip after a brief loss, then rearms', () => {
  const s = setup(0.82, 11)
  s.hover(tilt(1))
  s.push()
  s.push(tilt(1))
  for (let i = 0; i < 3; i++) s.push(tilt(1, 0.15))
  expect(s.notes).toEqual([note(2)])
  s.push(tilt(1))
  expect(s.offs).toEqual(['1'])
  s.push(tilt(1, 0.022))
  expect(s.notes).toEqual([note(2), note(2)])
})

it('does not play an isolated implausibly deep estimate even if the joint jumps with it', () => {
  const s = setup(0.82, 11)
  s.hover(tilt(1))
  s.push(tilt(1, 0.16))
  s.push(tilt(1))
  expect(s.notes).toEqual([])
})

it('ignores a thumb rolling with its base but responds when the thumb itself dips', () => {
  const s = setup(0.82, 11)
  s.hover(tilt(1))
  const rolled = tilt(1)
  for (const k of [1, 2, 3, 4]) rolled.hand.landmarks[k].y += 0.027
  s.hover(rolled)
  expect(s.notes).toEqual([])
  const tap = structuredClone(rolled)
  tap.hand.landmarks[4].y += 0.03
  tap.hand.landmarks[3].y += 0.02
  s.push(tap)
  expect(s.notes).toEqual([note(0)])
})

it('keeps a chord on one hand while the other enters hover and relearns its position', () => {
  const s = setup(0.82, 12)
  const right = { id: 2, x: 0.81, side: -1 }
  s.hover(tilt(0), hand(right))
  const chord = hand({ ...right, dip: { 8: 0.018, 12: 0.018, 16: 0.018 } })
  for (let i = 0; i <= 6; i++) s.push(tilt(i / 6), chord)
  s.hover(tilt(1), chord)
  expect(s.notes).toEqual([13, 12, 11].map(note))
  expect(s.offs).toEqual([])
  s.push(tilt(1), hand(right))
  expect(s.offs).toHaveLength(3)
})

it('does not release a held finger after a single overestimated frame', () => {
  const s = setup(0.82, 11)
  s.hover(tilt(1))
  s.push(tilt(1, 0.025))
  s.push(tilt(1, 0.16))
  s.hover(tilt(1, 0.025))
  expect(s.notes).toEqual([note(2)])
  expect(s.offs).toEqual([])
  s.push(tilt(1))
  expect(s.offs).toEqual(['1'])
})

it('accepts a clear stroke after pausing halfway to the activation threshold', () => {
  const s = setup(0.82, 12)
  s.hover(tilt(1))
  for (let i = 0; i < 5; i++) s.push(tilt(1, 0.006))
  expect(s.notes).toEqual([])
  for (let i = 0; i < 3; i++) s.push(tilt(1, 0.14))
  expect(s.notes).toEqual([note(2)])
  s.push(tilt(1))
  expect(s.offs).toEqual(['1'])
})

// A supported forearm can rock slightly while all five fingers remain
// relaxed. Losing and acquiring all five labels on each rock prevents play.
it.each([8, 12])('keeps both sets of labels through a rocking wrist at %i Hz', (hz) => {
  const s = setup(0.82, hz)
  const other = { id: 2, side: -1, x: 0.76, size: 0.72 }
  s.hover(tilt(1), tilt(1, 0, other))
  for (let i = 0; i < 24; i++) {
    const move = i % 4 === 0 ? 0.91 : 1
    const { view } = s.push(tilt(move), tilt(move, 0, other))
    expect(view).toHaveLength(10)
  }
  expect(s.notes).toEqual([])
  s.push(tilt(1, 0.025), tilt(1, 0, other))
  expect(s.notes).toEqual([note(2)])
})

it('blocks a three-finger cluster during a wrist drop and still permits a deliberate chord', () => {
  const s = setup(0.82, 8)
  const small = { x: 0.35, size: 0.62, angle: 0 }
  const chord = { 12: 0.019, 16: 0.022, 20: 0.017 }
  s.hover(hand(small))
  const moving = { ...small, y: 0.436 }
  s.hover(hand({ ...moving, dip: chord }))
  s.hover(hand(small))
  expect(s.notes).toEqual([])
  s.hover(hand({ ...small, dip: chord }))
  expect(s.notes).toEqual([5, 6, 7].map(note))
  s.push(hand(small))
  expect(s.offs).toHaveLength(3)
})

it('resists small hand tremor and a neighbouring reflex at a distance', () => {
  const s = setup(0.82, 8)
  const far = { size: 0.5, angle: 0.05 }
  s.hover(hand(far))
  for (let i = 0; i < 12; i++) {
    const shake = (i % 2 ? 1 : -1) * 0.007
    s.push(hand({ ...far, dip: { 8: shake, 16: -shake } }))
  }
  expect(s.notes).toEqual([])
  s.hover(hand(far))
  for (let i = 0; i < 3; i++) s.push(hand({ ...far, dip: { 8: 0.035, 12: 0.013 } }))
  expect(s.notes).toEqual([note(6)])
  s.push(hand(far))
  expect(s.offs).toEqual(['1'])
})

it('recognizes a foreshortened downstroke when depth and joint motion agree', () => {
  const s = setup(0.82, 12)
  s.hover(hand())
  // Uncorroborated changes in estimated depth must stay silent.
  s.hover(hand({ depth: 0.016 }))
  s.hover(hand())
  expect(s.notes).toEqual([])
  for (let i = 0; i < 3; i++) s.push(hand({ depth: 0.02, dip: { 8: 0.005 } }))
  expect(s.notes).toEqual([note(6)])
  s.push(hand())
  expect(s.offs).toEqual(['1'])
})

it('acquires a low hover when the knuckles and tips jitter by a few pixels', () => {
  const s = setup(0.82, 8)
  for (let i = 0; i < 18; i++) {
    const h = tilt(1, 0, { size: 0.59 })
    for (const k of [5, 9, 13, 17]) h.hand.landmarks[k].y += i % 2 ? -0.009 : 0.009
    for (const k of TIPS) h.hand.landmarks[k].y += (i + k / 4) % 2 ? 0.0045 : -0.0045
    const { view } = s.push(h)
    if (i >= 6) expect(view).toHaveLength(5)
  }
  expect(s.notes).toEqual([])
})

it('allows one clear tap on the first steady frame after repositioning', () => {
  const s = setup(0.82, 8)
  s.hover(tilt(0.88))
  s.push(tilt(1))
  s.push(tilt(1, 0.035))
  s.push(tilt(1, 0.035))
  expect(s.notes).toEqual([note(2)])
  s.push(tilt(1))
  expect(s.offs).toEqual(['1'])
})

it('can add a light adjacent note after holding a deeper one', () => {
  const s = setup(0.82, 8)
  s.hover(hand())
  s.hover(hand({ dip: { 12: 0.07 } }))
  s.hover(hand({ dip: { 12: 0.07, 16: 0.019 } }))
  expect(s.notes).toEqual([note(7), note(8)])
  expect(s.offs).toEqual([])
})

it('suppresses a cluster from rolling a small palm even with little vertical wrist travel', () => {
  const s = setup(0.82, 8)
  const near = { size: 0.63, x: 0.32, angle: 0 }
  s.hover(hand(near))
  const moving = { ...near, angle: -0.18, dip: { 12: 0.016, 16: 0.02, 20: 0.021 } }
  s.hover(hand(moving))
  s.hover(hand(near))
  expect(s.notes).toEqual([])
})

it('reports an undersized second hand without disabling the other one', () => {
  const s = setup(0.82, 8)
  const tiny = hand({ size: 0.24, id: 2, x: 0.73 })
  const result = s.hover(hand({ x: 0.3 }), tiny)
  expect(result.message).toContain('closer')
  expect(result.view).toHaveLength(5)
  s.push(hand({ x: 0.3, dip: { 8: 0.018 } }), tiny)
  expect(s.notes).toEqual([note(3)])
  expect(s.push(hand({ x: 0.3 })).message).toBe('')
})

it('keeps the chord mapped through a single dropout and a wrong handedness label', () => {
  const s = setup(0.82, 8)
  const other = hand({ x: 0.8, side: -1, id: 2 })
  const place = { x: 0.18, size: 0.65, angle: 0.1 }
  const chord = { 8: 0.023, 12: 0.024 }
  s.hover(hand(place), other)
  s.push(hand({ ...place, dip: chord }), other)
  s.push(other)
  const recovered = hand({ ...place, id: 3, x: 0.19, angle: 0.16, dip: chord })
  recovered.hand.handedness = 'Left'
  const result = s.push(other, recovered)
  expect(result.view).toHaveLength(10)
  expect(result.view.filter((v) => v.state === 'down').map((v) => v.handId)).toEqual([3, 3])
  expect(s.offs).toEqual([])
  expect(s.notes).toEqual([note(1), note(2)])
  s.push(other, hand({ ...place, id: 3 }))
  expect(s.offs).toHaveLength(2)
})

it('does not hand a chord to an ambiguous or opposite palm after tracking loss', () => {
  for (const ambiguous of [true, false]) {
    const s = setup(0.82, 12)
    s.hover(hand())
    s.push(hand({ dip: { 8: 0.02, 12: 0.02 } }))
    s.push()
    const next = ambiguous
      ? [hand({ id: 2, x: 0.48 }), hand({ id: 3, x: 0.52, side: -1 })]
      : [hand({ id: 2, side: -1 })]
    const { view } = s.push(...next)
    expect(view).toEqual([])
    expect(s.offs).toHaveLength(2)
    expect(s.notes).toHaveLength(2)
  }
})

it('allows four fingers to land together on a stable hand just as they can in sequence', () => {
  const s = setup(0.82, 12)
  s.hover(tilt(1))
  const chord = tilt(1)
  for (const k of [8, 12, 16, 20]) {
    chord.hand.landmarks[k].y += 0.025
    chord.hand.landmarks[k - 1].y += 0.017
  }
  s.push(chord)
  s.push(chord)
  expect(s.notes).toEqual([1, 2, 3, 4].map(note))
  s.push(tilt(1, 0.025))
  expect(s.offs).toHaveLength(3)
  s.push(tilt(1))
  expect(s.offs).toHaveLength(4)
})

it('keeps broad downward motion quiet when the wrist follows the four fingers', () => {
  const s = setup(0.82, 12)
  s.hover(hand())
  s.hover(hand({ y: 0.455, dip: { 8: 0.022, 12: 0.022, 16: 0.022, 20: 0.022 } }))
  s.hover(hand())
  expect(s.notes).toEqual([])
})

it('briefly flags a lost second hand without disrupting single-hand playing', () => {
  const s = setup(0.82, 12)
  const first = hand({ x: 0.3 })
  expect(s.hover(first).message).toBe('')
  s.hover(first, hand({ x: 0.75, side: -1, id: 2 }))
  expect(s.push(first).message).toBe('')
  const one = s.hover(first)
  expect(one.view).toHaveLength(5)
  expect(one.message).toContain('Only one hand tracked')
  for (let i = 0; i < 40; i++) s.push(first)
  expect(s.push(first).message).toBe('')
})

it('does not turn a single-frame four-tip dip while settling into a chord', () => {
  const s = setup(0.82, 12)
  s.hover(hand())
  s.push(hand({ dip: { 8: 0.026, 12: 0.026, 16: 0.026, 20: 0.026 } }))
  s.hover(hand())
  expect(s.notes).toEqual([])
})
