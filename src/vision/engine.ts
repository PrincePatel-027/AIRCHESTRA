import type {
  ControlChange,
  HitLog,
  NoteCancel,
  NoteEvent,
  NoteOff,
  PitchBend,
} from '../contracts/types'
import { createHandIdentityTracker, type VisionFrame } from './hands'
import { createCrossingDetector } from './crossing'
import { createContinuousGesture } from './gestures/continuous'
import { createPluckGesture } from './gestures/pluck'
import { createStrumGesture } from './gestures/strum'
import { createLayoutResolver, type LayoutResolver } from './layouts'
import { createPredictor } from './predictor'
import { createHandSmoother } from './smoothing'

export interface VisionEngineOptions {
  predict: boolean
  now(): number
  id(): string
  emitNote(event: NoteEvent): void
  emitOff(event: NoteOff): void
  emitBend(event: PitchBend): void
  emitControl(event: ControlChange): void
  emitCancel(event: NoteCancel): void
  emitLog(log: HitLog): void
  layoutResolver?: LayoutResolver
}

export interface VisionEngine {
  push(frame: VisionFrame): void
  reset(): void
  stop(): void
}

export function createVisionEngine(options: VisionEngineOptions): VisionEngine {
  const identities = createHandIdentityTracker()
  const smoother = createHandSmoother()
  const crossing = createCrossingDetector()
  const layouts = options.layoutResolver ?? createLayoutResolver(undefined, clearGestures)
  const strum = createStrumGesture()
  const pluck = createPluckGesture({
    emitOff: options.emitOff,
    emitBend: options.emitBend,
  })
  const continuous = createContinuousGesture({
    id: options.id,
    emitNote: options.emitNote,
    emitOff: options.emitOff,
    emitBend: options.emitBend,
    emitControl: options.emitControl,
  })
  const predictor = createPredictor({
    predict: options.predict,
    now: options.now,
    id: options.id,
    emitNote: (event) => {
      pluck.noteOn(event)
      options.emitNote(event)
    },
    emitCancel: (event) => {
      pluck.cancel(event)
      options.emitCancel(event)
    },
    emitLog: options.emitLog,
  })

  let lastLayout = ''
  function clearGestures() {
    predictor.reset()
    crossing.reset()
    strum.reset()
    pluck.leave(options.now())
    continuous.leave(options.now())
    continuous.reset()
    lastLayout = ''
  }
  function reset() {
    clearGestures()
    identities.reset()
    smoother.reset()
  }
  return {
    push(frame) {
      const tracks = frame.tracks ?? identities.update(frame.hands, frame.time)
      const smoothed = smoother.push({ ...frame, tracks })
      const baseLayout = layouts.current()
      const signature = [baseLayout.id, baseLayout.key, baseLayout.scale, baseLayout.lineHand].join(
        '/',
      )
      if (lastLayout && signature !== lastLayout) clearGestures()
      lastLayout = signature
      if (baseLayout.id === 'theremin') {
        continuous.push(smoothed, baseLayout)
        return
      }
      continuous.leave(smoothed.time)
      let layout = baseLayout
      if (baseLayout.id === 'guitar') {
        layout = layouts.current(strum.chordDegree(smoothed, baseLayout))
      } else if (baseLayout.id === 'sitar') {
        layout = pluck.resolve(smoothed, baseLayout)
      }
      predictor.push(smoothed, layout, crossing.push(smoothed, layout))
      if (layout.id === 'sitar') pluck.afterFrame(smoothed.time)
    },
    reset,
    stop() {
      reset()
      layouts.stop()
    },
  }
}
