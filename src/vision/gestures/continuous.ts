import { degreeToMidi, type Rect } from '../../contracts/instruments'
import type {
  ControlChange,
  HandFrame,
  NoteEvent,
  NoteOff,
  PitchBend,
} from '../../contracts/types'
import { createHandIdentityTracker } from '../hands'
import type { ResolvedInstrument } from '../layouts'
import { TRACK_RESET_MS } from '../smoothing'

const DEFAULT_THEREMIN_VOLUME = 0.8

function contains(rect: Rect, point: { x: number; y: number }): boolean {
  return point.x >= rect.x0 && point.x < rect.x1 && point.y >= rect.y0 && point.y < rect.y1
}

export interface ContinuousGestureOptions {
  id(): string
  emitNote(event: NoteEvent): void
  emitOff(event: NoteOff): void
  emitBend(event: PitchBend): void
  emitControl(event: ControlChange): void
}

export interface ContinuousGesture {
  push(frame: HandFrame, instrument: ResolvedInstrument): void
  leave(time: number): void
  reset(): void
}

export function createContinuousGesture(options: ContinuousGestureOptions): ContinuousGesture {
  const identities = createHandIdentityTracker()
  let activeId: string | undefined
  let lastPitchTime: number | undefined
  let volume = DEFAULT_THEREMIN_VOLUME
  let volumeSent = false

  const stop = (time: number) => {
    if (!activeId) return
    options.emitOff({ id: activeId, time })
    activeId = undefined
    lastPitchTime = undefined
  }

  return {
    push(frame, instrument) {
      if (instrument.id !== 'theremin' || instrument.lineHand === 'any') return

      const pitchRect = instrument.rects.find((rect) => rect.id === 'pitch')
      const volumeRect = instrument.rects.find((rect) => rect.id === 'volume')
      if (!pitchRect || !volumeRect) return

      const tracked = identities.update(frame.hands)
      const pitchHandedness = instrument.lineHand
      const volumeHandedness = pitchHandedness === 'Right' ? 'Left' : 'Right'
      const pitchPoint = tracked.find(({ hand }) => hand.handedness === pitchHandedness)?.hand
        .landmarks[instrument.points[0]]
      const volumePoint = tracked.find(({ hand }) => hand.handedness === volumeHandedness)?.hand
        .landmarks[instrument.points[0]]

      if (volumePoint && contains(volumeRect, volumePoint)) {
        volume = Math.max(
          0,
          Math.min(1, (volumeRect.y1 - volumePoint.y) / (volumeRect.y1 - volumeRect.y0)),
        )
        options.emitControl({
          instrument: 'theremin',
          param: 'volume',
          value: volume,
          time: frame.time,
        })
        volumeSent = true
      } else if (!volumeSent) {
        options.emitControl({
          instrument: 'theremin',
          param: 'volume',
          value: volume,
          time: frame.time,
        })
        volumeSent = true
      }

      if (!pitchPoint) {
        if (
          activeId &&
          lastPitchTime !== undefined &&
          (frame.time - lastPitchTime) * 1_000 > TRACK_RESET_MS
        ) {
          stop(frame.time)
        }
        return
      }

      if (!contains(pitchRect, pitchPoint)) {
        stop(frame.time)
        return
      }

      lastPitchTime = frame.time
      const baseNote = degreeToMidi(instrument.key, instrument.scale, 0)
      if (!activeId) {
        activeId = options.id()
        options.emitNote({
          id: activeId,
          instrument: 'theremin',
          note: baseNote,
          velocity: 0.8,
          time: frame.time,
          source: 'gesture',
        })
      }

      const semitones = Math.max(
        -12,
        Math.min(
          12,
          -12 + (24 * (pitchRect.y1 - pitchPoint.y)) / (pitchRect.y1 - pitchRect.y0),
        ),
      )
      options.emitBend({
        instrument: 'theremin',
        noteId: activeId,
        semitones,
        time: frame.time,
      })
    },
    leave(time) {
      stop(time)
    },
    reset() {
      identities.reset()
      activeId = undefined
      lastPitchTime = undefined
      volume = DEFAULT_THEREMIN_VOLUME
      volumeSent = false
    },
  }
}
