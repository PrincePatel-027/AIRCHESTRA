import { degreeToMidi } from '../../contracts/instruments'
import type { HandFrame, NoteCancel, NoteEvent, NoteOff, PitchBend } from '../../contracts/types'
import type { ResolvedInstrument } from '../layouts'

const BEND_DEADBAND_ST = 0.05 // TECH_SPEC §6.6
const SITAR_FRET_POSITIONS = 15
const SITAR_OPEN_DEGREE = -7

interface ActiveNote {
  id: string
  note: number
  time: number
}

export interface PluckGestureOptions {
  emitOff(event: NoteOff): void
  emitBend(event: PitchBend): void
}

export interface PluckGesture {
  resolve(frame: HandFrame, instrument: ResolvedInstrument): ResolvedInstrument
  noteOn(event: NoteEvent): void
  confirm(id: string): void
  cancel(event: NoteCancel): void
  afterFrame(time: number): void
  leave(time: number): void
  reset(): void
}

export function createPluckGesture(options: PluckGestureOptions): PluckGesture {
  let active: ActiveNote | undefined
  const pending = new Map<string, ActiveNote>()
  function activate(note: ActiveNote) {
    if (active) options.emitOff({ id: active.id, time: Math.max(active.time, note.time) })
    active = note
    lastBend = undefined
  }
  let currentPitch: number | undefined
  let lastBend: number | undefined

  return {
    resolve(frame, instrument) {
      if (instrument.id !== 'sitar' || instrument.lineHand === 'any') {
        currentPitch = undefined
        return instrument
      }

      const fret = instrument.rects.find((rect) => rect.id === 'fret')
      const fretHandedness = instrument.lineHand === 'Right' ? 'Left' : 'Right'
      const fretHand = frame.hands.find((hand) => hand.handedness === fretHandedness)
      const point = fretHand?.landmarks[instrument.points[0]]
      let degree = SITAR_OPEN_DEGREE
      currentPitch = undefined

      if (
        fret &&
        point &&
        point.x >= fret.x0 &&
        point.x < fret.x1 &&
        point.y >= fret.y0 &&
        point.y < fret.y1
      ) {
        const step = (fret.x1 - fret.x0) / SITAR_FRET_POSITIONS
        const distance = instrument.lineHand === 'Right' ? point.x - fret.x0 : fret.x1 - point.x
        const position = Math.max(
          0,
          Math.min(SITAR_FRET_POSITIONS - 1, Math.floor(distance / step)),
        )
        degree = position + SITAR_OPEN_DEGREE

        const continuousPosition = Math.max(
          0,
          Math.min(SITAR_FRET_POSITIONS - 1, distance / step - 0.5),
        )
        const lowerPosition = Math.min(Math.floor(continuousPosition), SITAR_FRET_POSITIONS - 2)
        const fraction = continuousPosition - lowerPosition
        const lower = degreeToMidi(
          instrument.key,
          instrument.scale,
          lowerPosition + SITAR_OPEN_DEGREE,
        )
        const upper = degreeToMidi(
          instrument.key,
          instrument.scale,
          lowerPosition + SITAR_OPEN_DEGREE + 1,
        )
        currentPitch = lower + fraction * (upper - lower)
      }

      const note = degreeToMidi(instrument.key, instrument.scale, degree)
      return {
        ...instrument,
        lines: instrument.lines.map((line) => ({ ...line, resolvedNote: note })),
      }
    },
    noteOn(event) {
      if (event.instrument !== 'sitar') return
      // Only a confirmed replacement can release the previous sounding string.
      if (event.predicted) pending.set(event.id, event)
      else activate(event)
    },
    confirm(id) {
      const next = pending.get(id)
      if (!next) return
      pending.delete(id)
      activate(next)
    },
    cancel(event) {
      if (pending.delete(event.id)) return
      if (active?.id !== event.id) return
      active = undefined
      lastBend = undefined
    },
    afterFrame(time) {
      if (!active || currentPitch === undefined) return
      const semitones = currentPitch - active.note
      if (lastBend !== undefined && Math.abs(semitones - lastBend) < BEND_DEADBAND_ST) return
      options.emitBend({
        instrument: 'sitar',
        noteId: active.id,
        semitones,
        time: Math.max(time, active.time),
      })
      lastBend = semitones
    },
    leave(time) {
      if (active) options.emitOff({ id: active.id, time })
      this.reset()
    },
    reset() {
      pending.clear()
      active = undefined
      currentPitch = undefined
      lastBend = undefined
    },
  }
}
