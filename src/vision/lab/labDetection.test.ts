import { afterEach, expect, it, vi } from 'vitest'
import type { HandLandmarkerResult } from '@mediapipe/tasks-vision'
import { distinctHands, exposure, labDetection } from './labDetection'

function pose(x: number, direction = 1) {
  return Array.from({ length: 21 }, (_, i) => ({
    x: i ? x + direction * (Math.floor((i - 1) / 4) - 2) * 0.04 : x,
    y: i ? 0.5 + ((i - 1) % 4) * 0.01 : 0.43,
    z: 0,
    visibility: 1,
  }))
}
function result(...landmarks: ReturnType<typeof pose>[]): HandLandmarkerResult {
  const handedness = landmarks.map((_, index) => [
    { index, score: 0.9, categoryName: index ? 'Right' : 'Left', displayName: '' },
  ])
  return { landmarks, worldLandmarks: landmarks, handedness, handednesses: handedness }
}

afterEach(() => vi.unstubAllGlobals())

it('rejects a second skeleton over the same fingers even when the order flips', () => {
  const last = pose(0.5)
  const duplicate = result(pose(0.5, -1), pose(0.51))
  const output = distinctHands(duplicate, [last])
  expect(output.landmarks).toEqual([duplicate.landmarks[1]])
  expect(output.worldLandmarks).toEqual([duplicate.worldLandmarks[1]])
  expect(output.handedness[0][0].categoryName).toBe('Right')
  expect(output.handednesses).toEqual(output.handedness)
  expect(duplicate.landmarks).toHaveLength(2)
})
it('keeps distinct hands even with the same wrist, knuckles and handedness', () => {
  const a = pose(0.5),
    b = pose(0.5)
  for (const i of [4, 8, 12, 16]) b[i].y += 0.12
  const hands = result(a, b)
  hands.handedness[1] = hands.handedness[0]
  expect(distinctHands(hands, [])).toBe(hands)
})
it('keeps both palms when their tips touch and three fingers bunch at a single point', () => {
  const a = pose(0.5),
    b = pose(0.5)
  for (const i of [4, 8, 12, 16, 20]) b[i] = b[12]
  const hands = result(a, b)
  expect(distinctHands(hands, [])).toBe(hands)
})
it('only changes detector thresholds at mode boundaries and runs one inference per frame', async () => {
  const model = {
    setOptions: vi.fn(async () => {}),
    detectForVideo: vi.fn(() => result(pose(0.3), pose(0.7))),
  }
  const detect = labDetection(model)
  const input = {} as ImageBitmap
  await detect(input, 1, false)
  expect(model.setOptions).not.toHaveBeenCalled()
  await detect(input, 101, true)
  await detect(input, 201, true)
  await detect(input, 301, false)
  expect(model.setOptions.mock.calls).toEqual([
    [
      {
        minHandDetectionConfidence: 0.32,
        minHandPresenceConfidence: 0.3,
        minTrackingConfidence: 0.35,
      },
    ],
    [
      {
        minHandDetectionConfidence: 0.5,
        minHandPresenceConfidence: 0.5,
        minTrackingConfidence: 0.5,
      },
    ],
  ])
  expect(model.detectForVideo.mock.calls).toEqual([1, 101, 201, 301].map((t) => [input, t]))
})
it('bounds the gain in low light and protects bright areas', () => {
  const pixels = new Uint8ClampedArray(400).fill(54)
  expect(exposure(pixels)).toBe(1.4)
  pixels.fill(255, 380)
  expect(exposure(pixels)).toBe(1)
  expect(exposure(pixels.fill(175))).toBe(1)
})

it('continues with real input when the browser refuses canvas access', async () => {
  const blocked = vi.fn(function () {
    throw new Error('no canvas readback')
  })
  vi.stubGlobal('OffscreenCanvas', blocked)
  const model = { setOptions: vi.fn(async () => {}), detectForVideo: vi.fn(() => result()) }
  const detect = labDetection(model)
  const image = {} as ImageBitmap
  await detect(image, 5, true)
  await detect(image, 625, true)
  expect(blocked).toHaveBeenCalledTimes(1)
  expect(model.detectForVideo.mock.calls).toEqual([
    [image, 5],
    [image, 625],
  ])
})

it('never fills a missing frame with a stale hand or carries a pose into Upright', async () => {
  const pair = result(pose(0.53), pose(0.5))
  const model = {
    setOptions: vi.fn(async () => {}),
    detectForVideo: vi
      .fn()
      .mockReturnValueOnce(result(pose(0.5)))
      .mockReturnValueOnce(pair)
      .mockReturnValueOnce(result())
      .mockReturnValueOnce(pair),
  }
  const detect = labDetection(model)
  const image = {} as ImageBitmap
  await detect(image, 1, true)
  expect((await detect(image, 105, true)).landmarks).toEqual([pair.landmarks[1]])
  expect((await detect(image, 201, true)).landmarks).toEqual([])
  expect(await detect(image, 310, false)).toBe(pair)
})

it('rejects one-frame background flashes, but reacquires a confirmed hand after a missed frame at 8 Hz', async () => {
  const left = pose(0.25),
    right = pose(0.73)
  const model = {
    setOptions: vi.fn(async () => {}),
    detectForVideo: vi
      .fn()
      .mockReturnValueOnce(result(left))
      .mockReturnValueOnce(result(left, right))
      .mockReturnValueOnce(result())
      .mockReturnValueOnce(result(left))
      .mockReturnValueOnce(result(left)),
  }
  const detect = labDetection(model)
  const image = {} as ImageBitmap
  expect((await detect(image, 0, true)).landmarks).toEqual([])
  expect((await detect(image, 125, true)).landmarks).toEqual([left])
  expect((await detect(image, 250, true)).landmarks).toEqual([])
  expect((await detect(image, 375, true)).landmarks).toEqual([left])
  expect((await detect(image, 1200, true)).landmarks).toEqual([])
})

it('allows a new skeleton across two consecutive slow frames without using stale points', async () => {
  const current = pose(0.46)
  const model = {
    setOptions: vi.fn(async () => {}),
    detectForVideo: vi
      .fn()
      .mockReturnValueOnce(result(pose(0.5)))
      .mockReturnValueOnce(result(current)),
  }
  const detect = labDetection(model)
  const image = {} as ImageBitmap
  expect((await detect(image, 0, true)).landmarks).toEqual([])
  expect((await detect(image, 340, true)).landmarks).toEqual([current])
})
