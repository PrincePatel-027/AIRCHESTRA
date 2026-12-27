import type { HandFrame } from '../../contracts/types'
import { TRACK_RESET_MS, type TrackedHand } from '../hands'

const WINDOW_SECONDS = 5

type Handedness = 'Left' | 'Right'

interface HandReadoutState {
  id?: number
  lastId?: number
  lastSeen?: number
  droppedAt: number[]
  resetAt: number[]
}

export interface HandTrackingReadout {
  id?: number
  droppedFrames: number
  resets: number
}

export interface TrackingReadout {
  hands: number
  ids: number[]
  left: HandTrackingReadout
  right: HandTrackingReadout
}

export function createTrackingReadout() {
  const states: Record<Handedness, HandReadoutState> = {
    Left: { droppedAt: [], resetAt: [] },
    Right: { droppedAt: [], resetAt: [] },
  }

  const prune = (time: number) => {
    const cutoff = time - WINDOW_SECONDS
    for (const state of Object.values(states)) {
      state.droppedAt = state.droppedAt.filter((eventTime) => eventTime >= cutoff)
      state.resetAt = state.resetAt.filter((eventTime) => eventTime >= cutoff)
    }
  }

  const snapshot = (frame: HandFrame, tracks: TrackedHand[]): TrackingReadout => {
    const visible = (handedness: Handedness) =>
      tracks.find((track) => track.hand.handedness === handedness)?.id
    return {
      hands: frame.hands.length,
      ids: tracks.map(({ id }) => id).sort((first, second) => first - second),
      left: {
        id: visible('Left'),
        droppedFrames: states.Left.droppedAt.length,
        resets: states.Left.resetAt.length,
      },
      right: {
        id: visible('Right'),
        droppedFrames: states.Right.droppedAt.length,
        resets: states.Right.resetAt.length,
      },
    }
  }

  return {
    push(frame: HandFrame, tracks: TrackedHand[]) {
      prune(frame.time)
      for (const handedness of ['Left', 'Right'] as const) {
        const state = states[handedness]
        const visible = tracks.find((track) => track.hand.handedness === handedness)
        if (!visible) {
          if (state.lastSeen !== undefined) {
            state.droppedAt.push(frame.time)
            if ((frame.time - state.lastSeen) * 1_000 > TRACK_RESET_MS) state.id = undefined
          }
          continue
        }
        const resetFromVisibleSwitch = state.id !== undefined && state.id !== visible.id
        const resetAfterGap =
          state.id === undefined &&
          state.lastId !== undefined &&
          state.lastId !== visible.id &&
          state.lastSeen !== undefined &&
          (frame.time - state.lastSeen) * 1_000 > TRACK_RESET_MS
        if (resetFromVisibleSwitch || resetAfterGap) state.resetAt.push(frame.time)
        state.id = visible.id
        state.lastId = visible.id
        state.lastSeen = frame.time
      }
      return snapshot(frame, tracks)
    },
    reset() {
      for (const state of Object.values(states)) {
        state.id = undefined
        state.lastId = undefined
        state.lastSeen = undefined
        state.droppedAt = []
        state.resetAt = []
      }
    },
  }
}
