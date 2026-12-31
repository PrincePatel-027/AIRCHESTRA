import type { HandLandmarkerResult } from '@mediapipe/tasks-vision'
import { CAMERA_HEIGHT, CAMERA_WIDTH } from '../../contracts/constants'
import { TIPS } from '../gestures/keys'

type Pose = HandLandmarkerResult['landmarks'][number]
export const W = CAMERA_WIDTH / 2,
  H = CAMERA_HEIGHT / 2

// Compare the actual camera textures. Subtracting the patch mean rejects
// exposure flicker. A one-pixel search allows a small common camera shake.
function still(a: Uint8ClampedArray, b: Uint8ClampedArray, point: Pose[number], shift: number) {
  const x = Math.round(point.x * W),
    y = Math.round(point.y * H)
  if (x < 8 || x >= W - 8 || y < 8 || y >= H - 8) return false

  let sum = 0,
    energy = 0,
    delta = 0,
    error = 0
  for (let v = -7; v <= 7; v++) {
    let i = ((y + v) * W + x - 7) * 4 + 1
    for (let u = -7; u <= 7; u++, i += 4) {
      const value = a[i]
      const change = b[i + shift * 4] - value
      sum += value
      energy += value * value
      delta += change
      error += change * change
    }
  }
  const variance = energy - (sum * sum) / 225
  return variance >= 225 * 36 && error - (delta * delta) / 225 < 225 * 18 + variance * 0.095
}

// Dampen model jitter only for a freshly detected hand with a unique
// predecessor and five still, textured tips. Any real movement, weak
// image, missing hand or uncertain match uses the fresh result unchanged.
export function steadyPose(
  p: Pose,
  current: Pose[],
  prior: Pose[],
  pixels: Uint8ClampedArray,
  previous: Uint8ClampedArray,
) {
  const near = (a: Pose, b: Pose) =>
    [0, 5, 17].every((i) => Math.hypot((a[i].x - b[i].x) * W, (a[i].y - b[i].y) * H) < 13)
  const candidates = prior.filter((q) => near(q, p))
  if (candidates.length !== 1 || current.filter((q) => near(candidates[0], q)).length !== 1)
    return p
  const old = candidates[0]
  const shifts = [0, -1, 1, -W, W, W - 1, W + 1, -W - 1, -W + 1]
  if (!shifts.some((shift) => TIPS.every((i) => still(previous, pixels, old[i], shift)))) return p
  return p.map((v, i) => ({
    ...v,
    x: old[i].x * 0.82 + v.x * 0.18,
    y: old[i].y * 0.82 + v.y * 0.18,
    z: old[i].z * 0.82 + v.z * 0.18,
  }))
}
