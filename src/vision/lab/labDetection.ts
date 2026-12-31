import { steadyPose, W, H } from './stillness'
import type { HandLandmarker, HandLandmarkerResult } from '@mediapipe/tasks-vision'
import { CAMERA_HEIGHT, CAMERA_WIDTH } from '../../contracts/constants'
import { KEY_FRAME_GAP_MS, TIPS } from '../gestures/keys'

type Points = HandLandmarkerResult['landmarks'][number]
type Point = Points[number]

function distance(a: Point, b: Point) {
  return Math.hypot((a.x - b.x) * CAMERA_WIDTH, (a.y - b.y) * CAMERA_HEIGHT)
}

// A foreshortened hand can yield two opposite handedness predictions over
// the same fingers. Require overlapping palms AND distinct matched tips.
// A shared wrist or a handedness label alone is insufficient.
function overlaps(a: Points, b: Points) {
  const width = Math.max(distance(a[5], a[17]), distance(b[5], b[17]))
  if (distance(a[0], b[0]) > width * 1.1 || distance(a[9], b[9]) > width * 0.65) return false
  // Coincident fingertips are one observation, even with several IDs.
  const spread = (points: Points) => Math.max(...TIPS.map((i) => distance(points[i], points[12])))
  if (Math.min(spread(a), spread(b)) < width * 0.32) return false
  const candidates = new Set(TIPS)
  for (const i of TIPS) {
    let best: (typeof TIPS)[number] | undefined
    let limit = width * 0.36
    for (const j of candidates) {
      const d = distance(a[i], b[j])
      if (d < limit) {
        best = j
        limit = d
      }
    }
    if (best !== undefined) candidates.delete(best)
  }
  return candidates.size <= 2
}

export function distinctHands(result: HandLandmarkerResult, previous: Points[]) {
  const [a, b] = result.landmarks
  if (!a || !b || a.length !== 21 || b.length !== 21 || !overlaps(a, b)) return result
  // Prefer the pose that agrees with the previous fingertips. At first
  // acquisition prefer the wider knuckle row over a collapsed estimate.
  function cost(p: Points) {
    return Math.min(
      ...previous.map((old) => TIPS.reduce((sum, i) => sum + distance(old[i], p[i]), 0)),
    )
  }
  const first = cost(a),
    second = cost(b)
  const index =
    first === second
      ? Number(distance(a[5], a[17]) < distance(b[5], b[17]))
      : Number(first > second)
  return select(result, (i) => i === index)
}

function select(result: HandLandmarkerResult, include: (i: number) => boolean) {
  const keep = <T>(items: T[]) => items?.filter((_, i) => include(i)) ?? []
  return {
    landmarks: keep(result.landmarks),
    handedness: keep(result.handedness),
    handednesses: keep(result.handednesses),
    worldLandmarks: keep(result.worldLandmarks),
  }
}

// Meter at low resolution, off the preview. Protect highlights and avoid
// changing the detector input for normally illuminated hands.
export function exposure(rgba: Uint8ClampedArray) {
  const luma: number[] = []
  const stride = 4 * Math.max(1, Math.ceil(rgba.length / (4 * 768)))
  for (let i = 0; i < rgba.length; i += stride)
    luma.push((rgba[i] + 2 * rgba[i + 1] + rgba[i + 2]) / 4)
  luma.sort((a, b) => a - b)
  const at = (q: number) => Math.max(1, luma[Math.floor(q * luma.length)])
  return Math.max(1, Math.min(1.4, 130 / at(0.8), 232 / at(0.97)))
}

function cameraLight() {
  let meter: OffscreenCanvasRenderingContext2D | null | undefined
  let output: OffscreenCanvasRenderingContext2D | null | undefined
  let pixels: Uint8ClampedArray | undefined
  let next = -Infinity
  let gain = 1
  function adjust(input: HTMLVideoElement | ImageBitmap, time: number) {
    if (typeof OffscreenCanvas === 'undefined' || meter === null) return input
    meter ??= new OffscreenCanvas(W, H).getContext('2d', { willReadFrequently: true })
    if (!meter) return input
    meter.drawImage(input, 0, 0, W, H)
    pixels = meter.getImageData(0, 0, W, H).data
    if (time >= next) {
      const target = exposure(pixels)
      gain = next === -Infinity ? target : 0.6 * gain + 0.4 * target
      next = time + 500
    }
    const w = 'videoWidth' in input ? input.videoWidth : input.width
    // A level laptop camera compresses the visible fingers vertically.
    // Expand the detector image only. Normalized x/y still refer to the
    // entire original frame, with no crop, mirror or extra inference.
    const h = Math.round(('videoHeight' in input ? input.videoHeight : input.height) * 1.25)
    if (!w || !h) return input
    if (!output || output.canvas.width !== w || output.canvas.height !== h)
      output = new OffscreenCanvas(w, h).getContext('2d')
    if (!output || !('filter' in output)) return input
    output.filter = 'brightness(' + gain.toFixed(2) + ')'
    output.drawImage(input, 0, 0, w, h)
    return output.canvas
  }
  // Failed canvas readback must never take down camera tracking.
  return {
    pixels: () => pixels,
    frame(input: HTMLVideoElement | ImageBitmap, time: number) {
      pixels = undefined
      try {
        return adjust(input, time)
      } catch {
        meter = null
        output = null
        return input
      }
    },
  }
}

// Both the classic CPU worker and the direct browser fallback run this
// same single pass. Reconfigure only on transitions into or out of Hover.
export function labDetection(model: Pick<HandLandmarker, 'detectForVideo' | 'setOptions'>) {
  let active = false
  let adjust = cameraLight()
  let prior: Points[] = []
  let last = -Infinity
  // A lower threshold can put a single spurious skeleton on a background
  // object. Confirm a new palm once, allowing a missed frame on its return.
  let recent: { time: number; points: Points[] }[] = []
  return async (image: HTMLVideoElement | ImageBitmap, time: number, hover: boolean) => {
    if (hover !== active) {
      await model.setOptions({
        minHandDetectionConfidence: hover ? 0.32 : 0.5,
        minHandPresenceConfidence: hover ? 0.3 : 0.5,
        minTrackingConfidence: hover ? 0.35 : 0.5,
      })
      adjust = cameraLight()
      active = hover
      prior = []
      recent = []
    }
    const previous = adjust.pixels()
    const result = model.detectForVideo(hover ? adjust.frame(image, time) : image, time)
    if (!hover) return result
    if (time - last > KEY_FRAME_GAP_MS) prior = []
    const distinct = distinctHands(result, prior)
    const pixels = adjust.pixels()
    if (previous && pixels && prior.length) {
      const current = distinct.landmarks
      distinct.landmarks = current.map((p) => steadyPose(p, current, prior, pixels, previous))
    }
    last = time
    prior = distinct.landmarks
    // At low FPS the immediately preceding detection can be older than
    // the gesture gap. Allow visual acquisition without extending notes.
    recent = recent
      .slice(-2)
      .filter((r, i, a) => time - r.time <= KEY_FRAME_GAP_MS * (i === a.length - 1 ? 2 : 1))
    const visible = prior.map((p) =>
      recent.some((r) => r.points.some((q) => distance(p[9], q[9]) < CAMERA_WIDTH * 0.14)),
    )
    recent.push({ time, points: prior })
    return visible.every(Boolean) ? distinct : select(distinct, (i) => visible[i])
  }
}
