import type { Landmark } from '../contracts/types'
import { createHandIdentityTracker, expired, type VisionFrame } from './hands'

export const ONE_EURO_MIN_CUTOFF_HZ = 1
export const ONE_EURO_BETA = 20
export const ONE_EURO_D_CUTOFF_HZ = 1
export { TRACK_RESET_MS } from './hands'

const alpha = (cutoffHz: number, elapsedSeconds: number) => {
  const timeConstant = 1 / (2 * Math.PI * cutoffHz)
  return 1 / (1 + timeConstant / elapsedSeconds)
}

export class OneEuroFilter {
  private previousTime: number | undefined
  private previousFiltered: number | undefined
  private previousDerivative = 0

  filter(value: number, timeSeconds: number): number {
    if (this.previousTime === undefined || this.previousFiltered === undefined) {
      this.previousTime = timeSeconds
      this.previousFiltered = value
      return value
    }

    const elapsedSeconds = timeSeconds - this.previousTime
    if (elapsedSeconds <= 0) return this.previousFiltered
    const derivative = (value - this.previousFiltered) / elapsedSeconds
    const derivativeAlpha = alpha(ONE_EURO_D_CUTOFF_HZ, elapsedSeconds)
    const filteredDerivative =
      derivativeAlpha * derivative + (1 - derivativeAlpha) * this.previousDerivative
    const cutoff = ONE_EURO_MIN_CUTOFF_HZ + ONE_EURO_BETA * Math.abs(filteredDerivative)
    const valueAlpha = alpha(cutoff, elapsedSeconds)
    const filtered = valueAlpha * value + (1 - valueAlpha) * this.previousFiltered

    this.previousTime = timeSeconds
    this.previousFiltered = filtered
    this.previousDerivative = filteredDerivative
    return filtered
  }

  reset(): void {
    this.previousTime = undefined
    this.previousFiltered = undefined
    this.previousDerivative = 0
  }
}

interface LandmarkFilters {
  x: OneEuroFilter
  y: OneEuroFilter
}

export interface HandSmoother {
  push(frame: VisionFrame): VisionFrame
  reset(): void
}

export function createHandSmoother(): HandSmoother {
  const identities = createHandIdentityTracker()
  const filters = new Map<number, LandmarkFilters[]>()
  const lastSeen = new Map<number, number>()

  return {
    push(frame) {
      const tracked = frame.tracks ?? identities.update(frame.hands, frame.time)
      for (const [id, time] of lastSeen)
        if (expired(frame.time, time)) {
          filters.delete(id)
          lastSeen.delete(id)
        }
      const hands = tracked.map(({ id, hand }) => {
        lastSeen.set(id, frame.time)
        const handFilters =
          filters.get(id) ??
          hand.landmarks.map(() => ({ x: new OneEuroFilter(), y: new OneEuroFilter() }))
        filters.set(id, handFilters)
        const landmarks: Landmark[] = hand.landmarks.map((landmark, index) => ({
          x: handFilters[index].x.filter(landmark.x, frame.time),
          y: handFilters[index].y.filter(landmark.y, frame.time),
          z: landmark.z,
        }))
        return { ...hand, landmarks }
      })
      return {
        ...frame,
        hands,
        ...(frame.tracks ? { tracks: tracked.map(({ id }, i) => ({ id, hand: hands[i] })) } : {}),
      }
    },
    reset() {
      identities.reset()
      filters.clear()
      lastSeen.clear()
    },
  }
}
