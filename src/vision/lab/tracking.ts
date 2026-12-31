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

  const snapshot = (
    frame: HandFrame,
    tracks: TrackedHand[],
    slots: Partial<Record<Handedness, number>>,
  ): TrackingReadout => {
    return {
      hands: frame.hands.length,
      ids: tracks.map(({ id }) => id).sort((first, second) => first - second),
      left: {
        id: slots.Left,
        droppedFrames: states.Left.droppedAt.length,
        resets: states.Left.resetAt.length,
      },
      right: {
        id: slots.Right,
        droppedFrames: states.Right.droppedAt.length,
        resets: states.Right.resetAt.length,
      },
    }
  }

  return {
    push(frame: HandFrame, tracks: TrackedHand[]) {
      prune(frame.time)
      // Reserve known IDs before assigning new hands. Labels are only hints.
      const slots: Partial<Record<Handedness, number>> = {}
      for (const side of ['Left', 'Right'] as const) {
        const known = tracks.find((t) => t.id === states[side].lastId)
        if (known) slots[side] = known.id
      }
      for (const t of [...tracks].sort((a, b) => a.hand.landmarks[8].x - b.hand.landmarks[8].x)) {
        if (Object.values(slots).includes(t.id)) continue
        const same = tracks.length === 2 && tracks[0].hand.handedness === tracks[1].hand.handedness
        const preferred = same ? 'Left' : t.hand.handedness
        slots[
          slots[preferred] === undefined ? preferred : preferred === 'Left' ? 'Right' : 'Left'
        ] = t.id
      }
      for (const handedness of ['Left', 'Right'] as const) {
        const state = states[handedness]
        const visible = tracks.find((track) => track.id === slots[handedness])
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
      return snapshot(frame, tracks, slots)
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
