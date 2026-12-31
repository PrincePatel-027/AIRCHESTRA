import { CAMERA_HEIGHT, CAMERA_WIDTH } from '../../contracts/constants'
import type { VisionEngineOptions } from '../engine'
import { TIPS, inFrame, KEY_FRAME_GAP_MS, type FingerView } from '../gestures/keys'
import type { TrackedHand } from '../hands'
import type { ResolvedInstrument } from '../layouts'

type Point = TrackedHand['hand']['landmarks'][number]
type Motion = { y: number; z: number }
type Sample = { tip: Motion; joint: Motion }
type Pose = ReturnType<typeof basis>
type Profile = Motion & { travel: number }
type Finger = {
  samples: (Sample & { height: number })[]
  rest?: Sample
  noise: number
  last: number
  neutral?: number
  origin?: Sample
  pending: boolean
  peak: number
  previousTravel: number
  returning: boolean
  note?: number
}
type Hand = {
  first: Pose
  last: Pose
  previous: Point[]
  direction: number
  center: number
  settling: boolean
  fingers: Map<number, Finger>
}
export type AirFinger = FingerView & { amount: number; note: number }
type Lesson = { start?: number; peak?: Motion; previous: Map<number, Motion>; id?: number }
const aspect = CAMERA_WIDTH / CAMERA_HEIGHT
const gap = KEY_FRAME_GAP_MS / 1000 + 1e-8
const median = (v: number[]) => {
  const a = v.sort((a, b) => a - b)
  return (a[Math.floor((a.length - 1) / 2)] + a[Math.floor(a.length / 2)]) / 2
}
const clamp = (n: number, low: number, high: number) => Math.min(high, Math.max(low, n))
const len = (m: Motion) => Math.hypot(m.y, m.z)
const project = (m: Motion, p: Motion) => m.y * p.y + m.z * p.z
const diff = (a: Motion, b: Motion) => ({ y: a.y - b.y, z: a.z - b.z })

// Least-squares axis across the four knuckles. Each hand has its own angle,
// scale, and origin, even when the wrists are at very different heights.
function basis({ hand }: TrackedHand, time: number) {
  const p = hand.landmarks
  const mean = (f: (v: Point) => number) => [5, 9, 13, 17].reduce((s, i) => s + f(p[i]), 0) / 4
  const across = (f: (v: Point) => number) =>
    0.9 * (f(p[17]) - f(p[5])) + 0.3 * (f(p[13]) - f(p[9]))
  const dx = across((v) => v.x) * aspect,
    dy = across((v) => v.y)
  const scale = Math.max(0.001, Math.hypot(dx, dy))
  return {
    x: mean((v) => v.x),
    y: mean((v) => v.y),
    dx: dx / scale,
    dy: dy / scale,
    scale,
    wrist: p[0],
    side: hand.handedness,
    time,
  }
}

// Decide ambiguity by location before checking a possibly flipped side label.
// A replacement ID must match the wrist, palm size and knuckle order too.
function samePalm(a: Pose, b: Pose) {
  const radius = Math.min(a.scale, b.scale)
  const wristDistance = Math.hypot((a.wrist.x - b.wrist.x) * aspect, a.wrist.y - b.wrist.y)
  const agreement = a.dx * b.dx + a.dy * b.dy
  const changed = a.side !== b.side
  return (
    wristDistance < radius * (changed ? 0.48 : 0.7) &&
    agreement > (changed ? 0.8 : 0.73) &&
    Math.abs(Math.log(a.scale / b.scale)) < 0.4
  )
}

// Express each fingertip and the joint behind it in the hand's initial
// orientation. Vertical travel is relative to the knuckle, in palm widths.
// Depth can corroborate small downward movements with a high camera angle.
function sample(p: Point[], tip: number, first: Pose, now: Pose): Sample | undefined {
  // The thumb has its own moving base. Referencing the index knuckle
  // instead makes an ordinary roll of the wrist sound like a thumb tap.
  const base = p[tip - 3]
  if (![base, p[tip - 1], p[tip]].every(inFrame)) return
  const sin = first.dy * now.dx - first.dx * now.dy
  const cos = first.dx * now.dx + first.dy * now.dy
  const relative = (v: Point) => ({
    y: ((v.x - base.x) * aspect * sin + (v.y - base.y) * cos) / now.scale,
    z: (((v.z ?? 0) - (base.z ?? 0)) * aspect) / now.scale,
  })
  const a = relative(p[tip]),
    b = relative(p[tip - 1])
  if (!Number.isFinite(len(a) + len(b))) return
  return { tip: a, joint: b }
}

function neutral(f: Finger, s: Sample, height: number, scale: number) {
  f.samples.push({ ...s, height })
  if (f.samples.length < 4) return
  const midpoint = (k: keyof Sample) => ({
    y: median(f.samples.map((v) => v[k].y)),
    z: median(f.samples.map((v) => v[k].z)),
  })
  const tip = midpoint('tip'),
    joint = midpoint('joint')
  // When the palm is nearly edge-on, the knuckles can jitter under a
  // stationary tip. Allow a quiet camera trace to confirm that resting pose.
  const noise = median(f.samples.map((v) => Math.abs(v.tip.y - tip.y)))
  const center = median(f.samples.map((v) => v.height))
  const stableTip = f.samples.every(
    (v) => Math.abs(v.height - center) < Math.max(scale * 0.035, 3 / CAMERA_HEIGHT),
  )
  if (!stableTip && (noise > 0.04 || Math.abs(s.tip.y - tip.y) > 0.065)) {
    f.samples.shift()
    return
  }
  f.rest = { tip, joint }
  f.noise = noise
  f.samples = []
}
function follow(rest: Motion, value: Motion, rate: number) {
  rest.y += (value.y - rest.y) * rate
  rest.z += (value.z - rest.z) * rate
}
const normal: Profile = { y: 1, z: 0, travel: 0.068 }

// Turning an upright palm down shortens the projected distance from the
// wrist to the knuckles AND to several fingertips. A chord moves just the
// fingers. Measure perpendicular to the knuckle row so slant is irrelevant.
function turning(h: Hand, p: Point[], pose: Pose) {
  const reach = (v: Point | Pose, wrist: Point, axis: Pose) =>
    ((v.y - wrist.y) * axis.dx - (v.x - wrist.x) * aspect * axis.dy) / axis.scale
  const change = (a: Point | Pose, b: Point | Pose) =>
    reach(a, p[0], pose) - reach(b, h.previous[0], h.last)
  const pitch = change(pose, h.last)
  if (Math.abs(pitch) < 0.05) return false
  const sign = Math.sign(pitch)
  return (
    TIPS.filter(
      (i) =>
        inFrame(p[i]) &&
        inFrame(h.previous[i]) &&
        change(p[i], h.previous[i]) * sign > 0.1 &&
        Math.abs(p[i].y - h.previous[i].y) > 0.035 * pose.scale,
    ).length >= 3
  )
}

function shiftOrigin(h: Hand, p: Point[], pose: Pose) {
  // Shift all five camera references when the whole hand rises or falls.
  // Requiring fingertip agreement avoids trusting an isolated palm jump.
  const movement = TIPS.filter((i) => inFrame(p[i]) && inFrame(h.previous[i])).map(
    (i) => p[i].y - h.previous[i].y,
  )
  if (movement.length >= 3) {
    const dy = median(movement)
    const palmDy = pose.y - h.last.y
    if (
      Math.abs(dy) > pose.scale * 0.01 &&
      palmDy * dy > 0.4 * dy * dy &&
      movement.filter((m) => Math.abs(m - dy) < pose.scale * 0.065).length >=
        Math.min(movement.length, 4)
    ) {
      for (const finger of h.fingers.values())
        if (finger.origin) {
          finger.origin.tip.y += dy
          finger.origin.joint.y += dy
        }
    }
  }
  h.previous = p
}

function readFinger(
  h: Hand,
  p: Point[],
  pose: Pose,
  point: number,
  index: number,
  profile: Profile,
  effort: number,
) {
  const time = pose.time
  const s = sample(p, point, h.first, pose)
  if (!s) return
  let f = h.fingers.get(point)
  if (!f || time - f.last > gap) {
    f = {
      samples: [],
      noise: 0,
      last: time,
      pending: false,
      peak: 0,
      previousTravel: 0,
      returning: false,
    }
    h.fingers.set(point, f)
  }
  f.last = time
  const camera = (v: Point) => ({ y: v.y, z: (v.z ?? 0) * aspect })
  const raw = { tip: camera(p[point]), joint: camera(p[point - 1]) }
  if (!f.rest) {
    neutral(f, s, raw.tip.y, pose.scale)
    if (!f.rest) return
    f.neutral = time
    f.origin = raw
  }
  const delta = diff(s.tip, f.rest.tip),
    joint = diff(s.joint, f.rest.joint)
  const travel = (part: keyof Sample, axis: Motion) =>
    f.origin ? project(diff(raw[part], f.origin[part]), axis) / pose.scale : 0
  // A distant hand can be only 35–50 pixels across. A palm fraction
  // alone can turn a couple of pixels of detector noise into a chord.
  const threshold = Math.max(
    (5.5 * Math.sqrt(effort)) / (CAMERA_HEIGHT * pose.scale),
    Math.max(0.027, profile.travel * effort, Math.min(0.058, f.noise * 1.45)) *
      (point === 4 ? 1.32 : 0.86),
  )
  const tipY = travel('tip', normal)
  // Seen from above, some of a downward tap goes away from the camera.
  // Use estimated depth only to supplement visible tip AND joint travel.
  // Neither a stationary tip nor a jump in depth can trigger a note.
  const assisted =
    profile === normal &&
    pose.y - p[0].y > 0.38 * pose.scale &&
    tipY >= threshold * 0.35 &&
    delta.y >= threshold * 0.3 &&
    travel('joint', normal) >= threshold * 0.16 &&
    delta.z > Math.max(0.11, threshold * 1.6) &&
    joint.z > delta.z * 0.22 &&
    travel('tip', { y: 0, z: 1 }) > threshold * 1.3
  const axis = assisted ? { y: 1, z: 0.35 } : profile
  const relative = project(delta, axis)
  const cameraTip = travel('tip', axis),
    cameraJoint = travel('joint', axis)
  // A jumping knuckle can move a stationary tip in hand coordinates.
  // Limit its influence and require real camera travel before a strike.
  const amount =
    cameraTip * 0.75 + clamp(relative, cameraTip - threshold, cameraTip + threshold) * 0.25
  const support = cameraJoint
  const key = h.center + (index - 2) * h.direction
  return {
    point,
    key,
    f,
    s,
    raw,
    delta,
    joint,
    amount,
    support,
    threshold,
    assisted,
    relative,
    travel,
    cameraTip,
  }
}

export function airKeys(events: Pick<VisionEngineOptions, 'id' | 'emitNote' | 'emitOff'>) {
  const hands = new Map<number, Hand>()
  const voices = new Map<number, string>()
  let profile = normal
  let lesson: Lesson | undefined
  let lastPair = -Infinity
  let message = ''
  let messageUntil = 0
  function reset(time: number) {
    for (const id of voices.values()) events.emitOff({ id, time })
    hands.clear()
    voices.clear()
    lesson = undefined
    lastPair = -Infinity
    message = ''
  }
  function teach(time: number) {
    reset(time)
    lesson = { previous: new Map() }
  }
  function clearExample(id: number) {
    if (!lesson) return
    lesson.previous.delete(id)
    if (lesson.id === id) {
      lesson.id = undefined
      lesson.peak = undefined
    }
  }

  // A demonstrated stroke has to come from one index finger and return to
  // neutral. Store only its direction and distance for this camera session.
  function learn(v: NonNullable<ReturnType<typeof readFinger>>, id: number, time: number) {
    const { delta, joint, f } = v
    if (lesson && (lesson.id === undefined || lesson.id === id)) {
      message = 'Dip your index finger once, pause briefly, then let it rise.'
      const distance = len(delta)
      const min = Math.max(0.045, 2.1 * f.noise)
      if (
        distance > min &&
        distance < 0.55 &&
        v.travel('tip', delta) > 0.4 * distance * distance &&
        project(delta, joint) > distance * distance * 0.14
      ) {
        const previous = lesson.previous.get(id)
        if (previous && project(previous, delta) > 0.7 * len(previous) * distance) {
          if (!lesson.peak || distance > len(lesson.peak)) lesson.peak = delta
          lesson.id = id
        }
        lesson.previous.set(id, delta)
      } else lesson.previous.delete(id)
      if (lesson.peak) {
        const peak = lesson.peak,
          d = len(peak)
        message = 'Return to your resting position.'
        if (distance < d * 0.42) {
          profile = { y: peak.y / d, z: peak.z / d, travel: clamp(d * 0.5, 0.035, 0.115) }
          lesson = undefined
          message = 'Tap learned. Play with that movement.'
          messageUntil = time + 3
          for (const hand of hands.values())
            for (const finger of hand.fingers.values()) finger.neutral = undefined
        }
      }
    }
  }
  function push(time: number, tracks: TrackedHand[], layout: ResolvedInstrument, effort = 1) {
    const lines = layout.lines
    const desired = new Map<number, number[]>()
    const view: AirFinger[] = []
    const current = tracks
      .map((track) => ({ track, pose: basis(track, time) }))
      .filter((v) => v.pose.scale > 0.055)
    const seen = new Set<number>()
    const mid = (lines.length - 1) / 2
    if (!lesson && time > messageUntil) message = ''
    const learning = !!lesson
    if (lesson) {
      if (lesson.id !== undefined && !current.some((m) => m.track.id === lesson?.id)) {
        lesson.id = undefined
        lesson.peak = undefined
        lesson.previous.clear()
      }
      lesson.start ??= time
      message = 'Hover comfortably for a moment.'
      if (time - lesson.start > 12) {
        lesson = undefined
        message = 'No clear tap. Using the previous setting.'
        messageUntil = time + 3
      }
    }
    for (const { track, pose } of current) {
      const {
        id,
        hand: { landmarks: p },
      } = track
      seen.add(id)
      let h = hands.get(id)
      // The upstream tracker may replace the ID after one missed frame at
      // laptop frame rates. Never transfer a pose between ambiguous hands.
      if (!h) {
        const near = (a: Pose, b: Pose) => Math.hypot(a.x - b.x, a.y - b.y) < 0.07
        const matches = [...hands].filter(
          ([other, old]) =>
            time - old.last.time <= gap &&
            !current.some((v) => v.track.id === other) &&
            near(old.last, pose),
        )
        if (
          matches.length === 1 &&
          current.filter((v) => near(matches[0][1].last, v.pose)).length === 1 &&
          samePalm(matches[0][1].last, pose)
        ) {
          h = matches[0][1]
          hands.delete(matches[0][0])
          hands.set(id, h)
        }
      }
      // The hand selects a five-key register. Fingers never need to hit
      // a screen rectangle or sort themselves by x while playing.
      const target = clamp(mid + (pose.x - 0.5) * lines.length, 2, lines.length - 3)
      if (
        !h ||
        time - h.last.time > gap ||
        Math.hypot(h.last.x - pose.x, h.last.y - pose.y) > 0.24 ||
        h.last.dx * pose.dx + h.last.dy * pose.dy < 0.73 ||
        Math.abs(Math.log(pose.scale / h.last.scale)) > 0.6
      ) {
        clearExample(id)
        h = {
          first: pose,
          last: pose,
          previous: p,
          direction: pose.dx >= 0 ? 1 : -1,
          center: Math.round(target),
          settling: false,
          fingers: new Map(),
        }
        hands.set(id, h)
      }
      const tilt = turning(h, p, pose)
      const wristShift = Math.abs(pose.y - h.last.y - (pose.wrist.y - h.last.wrist.y))
      const moving =
        Math.hypot(pose.x - h.last.x, pose.y - h.last.y) > pose.scale * 0.055 ||
        Math.abs(pose.scale - h.last.scale) > pose.scale * 0.09 ||
        pose.dx * h.last.dx + pose.dy * h.last.dy < 0.99
      shiftOrigin(h, p, pose)
      const dt = time - h.last.time
      if (Math.abs(target - h.center) > 0.73) h.center = Math.round(target)
      h.last = pose
      const inputs = TIPS.map((point, index) =>
        readFinger(h, p, pose, point, index, profile, effort),
      )
      const ready = inputs.filter((v) => v !== undefined)
      // A turn should move the resting pose, not erase every finger and
      // force another four-frame acquisition. A steady palm can still play
      // a chord. Count new movements separately from already held fingers.
      const onset = inputs.map((v) => (v && v.f.note === undefined ? v.amount : 0))
      // Vertical wrist compensation can hide a turn in camera coordinates.
      // Check the unpressed fingers in both coordinate systems.
      const together = (axis: 'relative' | 'amount') => {
        let up = 0,
          down = 0
        for (const v of ready) {
          if (v.f.note !== undefined) continue
          if (v[axis] > v.threshold * 0.62) down++
          if (v[axis] < -v.threshold * 0.62) up++
        }
        return Math.max(up, down)
      }
      const group = together('amount')
      // Four fingers can land together. Require a quiet fifth finger and
      // corroborating knuckle-relative strokes on a stationary palm.
      const chord =
        !moving &&
        wristShift < 0.035 * pose.scale &&
        !h.settling &&
        ready.length === 5 &&
        ready.some((v) => Math.abs(v.amount) < v.threshold * 0.5) &&
        ready.filter(
          (v) =>
            v.f.note === undefined &&
            v.amount >= v.threshold * 1.4 &&
            v.relative >= v.threshold &&
            v.support > v.threshold * 0.35 &&
            v.support < v.amount,
        ).length === 4
      const reposition =
        tilt || (moving && group >= 2) || (!chord && (group >= 4 || together('relative') >= 4))
      const shared = reposition || h.settling
      h.settling = reposition
      if (shared) clearExample(id)
      for (const [index, v] of inputs.entries()) {
        if (!v) continue
        const { f, s, raw, point, key, threshold } = v
        const note = lines[key].resolvedNote!
        if (lesson && !shared && point === 8) learn(v, id, time)
        const down = f.note !== undefined
        // An isolated dip may begin just as the palm settles. Keep its
        // previous reference and confirm it on the next frame.
        const isolated =
          !tilt &&
          v.relative > 1.6 * threshold &&
          v.amount > Math.max(1.8 * threshold, ...onset.map((d, j) => (j === index ? 0 : 2 * d)))
        const recenter = tilt || (shared && !down && !isolated)
        const amount = recenter ? 0 : v.amount
        const neighbour = Math.max(0, onset[index - 1] ?? 0, onset[index + 1] ?? 0)
        // A hand may settle lower during a note. Confirm a return in hand
        // coordinates or a substantial rebound from the stroke for two
        // frames. A normal lift still releases immediately, with no hold timer.
        const returning =
          down &&
          (v.relative < threshold * 0.28 || (amount < f.peak * 0.34 && v.relative < f.peak * 0.45))
        const lifted =
          amount < threshold * 0.43 ||
          (!down && v.relative < threshold * 0.15) ||
          (returning && f.returning)
        f.returning = returning
        if (learning || lifted) {
          f.note = undefined
          f.peak = 0
          f.pending = false
          if (!learning || recenter) {
            f.neutral = time
            const rate = clamp(dt * 3, 0.04, 0.45)
            const speed = down || recenter ? 1 : v.amount < -threshold ? 0.06 : rate
            follow(f.origin!.tip, raw.tip, speed)
            follow(f.origin!.joint, raw.joint, speed)
            follow(f.rest!.tip, s.tip, down || recenter ? 1 : rate)
            follow(f.rest!.joint, s.joint, down || recenter ? 1 : rate)
          }
        } else if (!down) {
          // Thumb displacement is especially noisy during whole-hand changes.
          const fresh = f.neutral !== undefined && time - f.neutral <= 0.37
          const consistent =
            v.support > threshold * (point === 4 ? 0.38 : 0.23) &&
            v.support < amount * 1.6 &&
            v.relative >= threshold * 0.9 &&
            v.cameraTip >= threshold * 0.8
          const intentional = amount >= neighbour * 0.48
          // Confirm deep strokes and strokes after a pause with a second
          // observation. After tracking loss require a real neutral frame.
          const confirm =
            amount >= 0.65 ||
            !fresh ||
            v.assisted ||
            chord ||
            shared ||
            (pose.scale < 0.12 && amount * pose.scale * CAMERA_HEIGHT < 8)
          const supported = !confirm || (v.support > amount * 0.22 && v.relative > amount * 0.4)
          const armed = fresh || (f.neutral !== undefined && amount >= 1.9 * threshold)
          if (armed && amount >= threshold && supported && consistent && intentional) {
            if (
              f.pending ||
              (!confirm &&
                amount >= threshold * (point === 4 ? 2 : 1.4) &&
                v.relative >= threshold * 1.35 &&
                v.support > threshold * 0.42)
            )
              f.note = note
            f.pending = true
          } else {
            f.pending = false
            if (!intentional && amount >= threshold) f.neutral = undefined
            if (!fresh) {
              follow(f.origin!.tip, raw.tip, 0.35)
              follow(f.origin!.joint, raw.joint, 0.35)
              follow(f.rest!.tip, s.tip, 0.35)
              follow(f.rest!.joint, s.joint, 0.35)
            }
          }
        }
        if (f.note !== undefined) {
          // A single exaggerated reading during a hold is not a new peak.
          const travel = Math.min(amount, v.relative)
          f.peak = down ? Math.max(f.peak, Math.min(f.previousTravel, travel)) : travel
          f.previousTravel = travel
          const from = lines.findIndex((l) => l.resolvedNote === f.note)
          const crossed: number[] = []
          if (from >= 0 && from !== key) {
            const dir = Math.sign(key - from)
            for (let j = from + dir; j !== key; j += dir) crossed.push(lines[j].resolvedNote!)
          }
          f.note = note
          desired.set(note, crossed)
        }
        view.push({
          handId: id,
          point,
          note,
          amount: f.note !== undefined ? 1 : clamp(amount / threshold, 0, 0.85),
          state: f.note !== undefined ? 'down' : 'ready',
        })
      }
      for (const [point, f] of h.fingers) {
        if (f.last === time) continue
        f.pending = false
        f.neutral = undefined
        if (time - f.last > 0.15) h.fingers.delete(point)
        else if (f.note !== undefined) desired.set(f.note, [])
      }
    }
    for (const [id, h] of hands) {
      if (seen.has(id)) continue
      if (time - h.last.time > 0.15) hands.delete(id)
      else
        for (const f of h.fingers.values()) {
          f.pending = false
          f.neutral = undefined
          if (f.note !== undefined) desired.set(f.note, [])
        }
    }
    for (const [note, id] of voices)
      if (!desired.has(note)) {
        events.emitOff({ time, id })
        voices.delete(note)
      }
    for (const [note, via] of desired)
      if (!voices.has(note)) {
        const id = events.id()
        voices.set(note, id)
        events.emitNote(
          { time, id, note, instrument: 'keys', source: 'gesture', velocity: 0.75 },
          via.filter((n) => !desired.has(n)),
        )
      }
    if (current.length === 2) lastPair = time
    let framing = ''
    if (current.length < tracks.length) {
      framing = 'One hand looks very small or edge-on. Bring it closer or adjust the camera angle.'
    } else if (!learning && current.length === 1 && time - lastPair > gap && time - lastPair < 3) {
      framing =
        'Only one hand tracked. For both hands, bring the other fingertips and knuckles into view.'
    }
    return { view, learning: !!lesson, message: framing || message, custom: profile !== normal }
  }
  return {
    push,
    reset,
    teach,
    tapProfile: () => ({ ...profile }),
    standard(time: number) {
      reset(time)
      profile = normal
    },
  }
}
