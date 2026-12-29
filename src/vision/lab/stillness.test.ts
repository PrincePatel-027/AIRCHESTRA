import { expect, it } from 'vitest'
import { TIPS } from '../gestures/keys'
import { steadyPose, W, H } from './stillness'

const pose = (dy = 0) =>
  Array.from({ length: 21 }, (_, i) => ({
    x: (90 + i * 6) / W,
    y: (120 + (i === 8 ? dy : 0)) / H,
    z: 0,
    visibility: 1,
  }))
function image(dy = 0, light = 0, shake = 0) {
  const a = new Uint8ClampedArray(W * H * 4)
  for (const tip of TIPS) {
    for (let j = -10; j <= 10; j++)
      for (let k = -10; k <= 10; k++) {
        const center = 120 + shake + (tip === 8 ? dy : 0)
        const i = ((center + j) * W + 90 + tip * 6 + k) * 4
        a[i + 1] = light + (j <= 0 ? 144 : 49)
      }
  }
  return a
}
it('dampens model jitter on textured, visibly still fingers despite a slight camera and lighting change', () => {
  const p = pose(5)
  const result = steadyPose(p, [p], [pose()], image(0, 12, 1), image())
  expect(result[8].y).toBeLessThan(121 / H)
  expect(p[8].y).toBe(125 / H)
})
it('passes a real six-pixel downward tap and lift without smoothing either one', () => {
  const up = pose(),
    down = pose(3)
  expect(steadyPose(down, [down], [up], image(3), image())).toBe(down)
  expect(steadyPose(up, [up], [down], image(), image(3))).toBe(up)
})
it('requires texture, a unique match, and all five fingertip patches inside the frame', () => {
  const p = pose(4),
    blank = new Uint8ClampedArray(W * H * 4)
  expect(steadyPose(p, [p], [pose()], blank, blank)).toBe(p)
  expect(steadyPose(p, [p], [pose(), pose(2)], image(), image())).toBe(p)
  expect(steadyPose(p, [p, pose()], [pose()], image(), image())).toBe(p)
  expect(steadyPose(p, [p], [], image(), image())).toBe(p)
  const edge = pose()
  edge[4].x = 0
  expect(steadyPose(p, [p], [edge], image(), image())).toBe(p)
})
