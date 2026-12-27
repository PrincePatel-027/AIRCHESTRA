import type { HandFrame } from '../../contracts/types'
import type { ResolvedInstrument } from '../layouts'

export interface StrumGesture {
  chordDegree(frame: HandFrame, instrument: ResolvedInstrument): number
  reset(): void
}

export function createStrumGesture(): StrumGesture {
  let selectedDegree = 0

  return {
    chordDegree(frame, instrument) {
      if (instrument.id !== 'guitar' || instrument.lineHand === 'any') return selectedDegree

      const chordHandedness = instrument.lineHand === 'Right' ? 'Left' : 'Right'
      const chordHand = frame.hands.find((hand) => hand.handedness === chordHandedness)
      const point = chordHand?.landmarks[instrument.points[0]]
      if (!point) return selectedDegree

      const selected = instrument.rects.find(
        (rect) =>
          point.x >= rect.x0 && point.x < rect.x1 && point.y >= rect.y0 && point.y < rect.y1,
      )
      if (selected?.degree !== undefined) selectedDegree = selected.degree
      return selectedDegree
    },
    reset() {
      selectedDegree = 0
    },
  }
}
