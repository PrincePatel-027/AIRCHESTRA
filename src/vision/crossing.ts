import type { InstrumentDef, Line } from '../contracts/instruments'
import type { Velocity } from '../contracts/types'
import { createHandIdentityTracker, expired, type VisionFrame } from './hands'

export const CROSSING_SPEED_FLOOR = 0.6
export const REARM_DISTANCE = 0.03

export interface CrossingEvent {
  handId: number
  handedness: 'Left' | 'Right'
  point: number
  line: Line
  direction: 'down' | 'up'
  time: number
  x: number
  speed: number
  velocity: Velocity
}

interface CrossingState {
  time: number
  x: number
  y: number
  canCrossDown: boolean
  canCrossUp: boolean
}

export interface CrossingDetector {
  push(frame: VisionFrame, instrument: InstrumentDef): CrossingEvent[]
  reset(): void
}

export const velocity = (speed: number): Velocity =>
  0.1 + 0.9 * Math.max(0, Math.min(1, (speed - CROSSING_SPEED_FLOOR) / (3 - CROSSING_SPEED_FLOOR)))

export function createCrossingDetector(minSpeed = CROSSING_SPEED_FLOOR): CrossingDetector {
  const identities = createHandIdentityTracker()
  const states = new Map<string, CrossingState>()

  return {
    push(frame, instrument) {
      if (instrument.gesture === 'continuous') return []
      const events: CrossingEvent[] = []
      for (const [key, state] of states) if (expired(frame.time, state.time)) states.delete(key)
      const hands = frame.tracks ?? identities.update(frame.hands, frame.time)

      for (const { id, hand } of hands) {
        if (instrument.lineHand !== 'any' && instrument.lineHand !== hand.handedness) continue
        for (const pointIndex of instrument.points) {
          const point = hand.landmarks[pointIndex]
          if (!point) continue
          for (const line of instrument.lines) {
            const key = `${id}:${pointIndex}:${line.id}`
            const previous = states.get(key)
            const state: CrossingState = previous ?? {
              time: frame.time,
              x: point.x,
              y: point.y,
              canCrossDown: true,
              canCrossUp: true,
            }

            if (point.y <= line.y - REARM_DISTANCE) state.canCrossDown = true
            if (point.y >= line.y + REARM_DISTANCE) state.canCrossUp = true

            if (previous && frame.time > previous.time && point.y !== previous.y) {
              const down = previous.y < line.y && point.y >= line.y
              const up = previous.y > line.y && point.y <= line.y
              const direction = down ? 'down' : up ? 'up' : undefined
              const directionAllowed =
                direction !== undefined &&
                (instrument.gesture !== 'strike' || direction === 'down') &&
                (direction === 'down' ? state.canCrossDown : state.canCrossUp)

              if (direction && directionAllowed) {
                const ratio = (line.y - previous.y) / (point.y - previous.y)
                const crossingX = previous.x + ratio * (point.x - previous.x)
                const elapsed = frame.time - previous.time
                const speed = Math.abs(point.y - previous.y) / elapsed
                if (crossingX >= line.x0 && crossingX < line.x1 && speed >= minSpeed) {
                  events.push({
                    handId: id,
                    handedness: hand.handedness,
                    point: pointIndex,
                    line,
                    direction,
                    time: previous.time + ratio * elapsed,
                    x: crossingX,
                    speed,
                    velocity: velocity(speed),
                  })
                  state.canCrossDown = false
                  state.canCrossUp = false
                }
              }
            }

            state.time = frame.time
            state.x = point.x
            state.y = point.y
            states.set(key, state)
          }
        }
      }
      return events.sort((first, second) => first.time - second.time)
    },
    reset() {
      identities.reset()
      states.clear()
    },
  }
}
