import type { PlayableInstrumentId } from '../../contracts/types'
import type { TrackedHand } from '../hands'

export type Point = { x: number; y: number }
export type Contact = Point & { id: number; grip?: Point }

// Already mirrored. Both the display and gesture engine use this exact point.
// Using the base of several fingers keeps an unreliable index tip from
// becoming the only way to play when the player changes their grip.
export function contact({ id, hand }: TrackedHand, instrument: PlayableInstrumentId): Contact {
  const p = hand.landmarks
  const average = (...joints: number[]) => ({
    x: joints.reduce((s, i) => s + p[i].x, 0) / joints.length,
    y: joints.reduce((s, i) => s + p[i].y, 0) / joints.length,
  })
  const palm = average(5, 9, 13, 17)
  if (instrument === 'tabla') {
    // The fingers and heel of the hand can both move the striking surface.
    const fingers = average(6, 8, 10, 12, 14, 16)
    return { id, x: 0.6 * palm.x + 0.4 * fingers.x, y: 0.42 * palm.y + 0.58 * fingers.y }
  }
  if (instrument === 'drumkit') {
    const grip = average(5, 6, 9, 13)
    const dx = grip.x - p[0].x,
      dy = grip.y - p[0].y
    const extension = Math.min(1.25, 0.16 / Math.max(0.001, Math.hypot((dx * 4) / 3, dy)))
    return { id, grip, x: grip.x + dx * extension, y: grip.y + dy * extension }
  }
  if (instrument === 'guitar') {
    // Screen left holds a shape. The hand on the right sweeps a pick.
    const pick = average(4, 5, 6, 9)
    return { id, ...(palm.x < 0.5 ? palm : pick) }
  }
  if (instrument === 'theremin') return { id, ...palm }
  return { id, x: p[8].x, y: p[8].y }
}
