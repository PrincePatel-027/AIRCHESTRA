import type { HandFrame } from '../contracts/types'

export const DUPLICATE_HAND_DISTANCE = 0.04
export const HAND_TRACK_DISTANCE = 0.2

export interface TrackedHand {
  id: number
  hand: HandFrame['hands'][number]
}

export interface HandIdentityTracker {
  update(hands: HandFrame['hands']): TrackedHand[]
  reset(): void
}

function meanLandmarkDistance(
  first: HandFrame['hands'][number],
  second: HandFrame['hands'][number],
): number {
  const count = Math.min(first.landmarks.length, second.landmarks.length)
  if (count === 0) return Number.POSITIVE_INFINITY
  let total = 0
  for (let index = 0; index < count; index += 1) {
    const dx = first.landmarks[index].x - second.landmarks[index].x
    const dy = first.landmarks[index].y - second.landmarks[index].y
    total += Math.hypot(dx, dy)
  }
  return total / count
}

export function createHandIdentityTracker(): HandIdentityTracker {
  let nextId = 1
  let previous: TrackedHand[] = []

  return {
    update(hands) {
      const unique: HandFrame['hands'] = []
      for (const hand of hands) {
        const duplicateIndex = unique.findIndex(
          (candidate) => meanLandmarkDistance(candidate, hand) <= DUPLICATE_HAND_DISTANCE,
        )
        if (duplicateIndex === -1) unique.push(hand)
        else if (hand.score > unique[duplicateIndex].score) unique[duplicateIndex] = hand
      }

      const unmatchedPrevious = new Set(previous.map((tracked) => tracked.id))
      const tracked = unique.map((hand) => {
        let closest: TrackedHand | undefined
        let closestDistance = Number.POSITIVE_INFINITY
        for (const candidate of previous) {
          if (!unmatchedPrevious.has(candidate.id)) continue
          const distance = meanLandmarkDistance(candidate.hand, hand)
          if (distance < closestDistance) {
            closest = candidate
            closestDistance = distance
          }
        }

        if (closest && closestDistance <= HAND_TRACK_DISTANCE) {
          unmatchedPrevious.delete(closest.id)
          return {
            id: closest.id,
            hand: { ...hand, handedness: closest.hand.handedness },
          }
        }
        return { id: nextId++, hand }
      })

      previous = tracked
      return tracked
    },
    reset() {
      previous = []
    },
  }
}
