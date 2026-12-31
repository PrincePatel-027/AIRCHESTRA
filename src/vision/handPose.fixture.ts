import type { HandFrame } from '../contracts/types'

// Synthetic mirrored palms with distinct joints, anchored at the index fingertip.
export function poseAt(
  x: number,
  y: number,
  handedness: 'Left' | 'Right' = 'Right',
): HandFrame['hands'][number] {
  const side = handedness === 'Left' ? -1 : 1
  const offsets = [
    [3, 18],
    [-1, 14],
    [-3, 11],
    [-5, 9],
    [-7, 8],
    [0, 9],
    [0, 5],
    [0, 2],
    [0, 0],
    [3, 9],
    [3, 4],
    [3, 1],
    [3, -1],
    [6, 10],
    [6, 6],
    [6, 3],
    [6, 1],
    [9, 11],
    [10, 8],
    [11, 6],
    [12, 5],
  ]
  return {
    handedness,
    score: 0.95,
    landmarks: offsets.map(([dx, dy]) => ({ x: x + (side * dx) / 100, y: y + dy / 100, z: 0 })),
  }
}
export function withDuplicate(y: number) {
  const hand = poseAt(0.58, y)
  return [
    hand,
    {
      ...hand,
      handedness: 'Left' as const,
      score: 0.88,
      landmarks: hand.landmarks.map(({ x, y, z }, i) => ({
        x: x + 0.003,
        y: y + (-1) ** i * 0.003,
        z,
      })),
    },
  ]
}
