import type { HitLog, HandFrame, NoteCancel, NoteEvent } from '../contracts/types'
import { createCrossingDetector } from './crossing'
import { createLayoutResolver, type LayoutResolver } from './layouts'
import { createPredictor } from './predictor'
import { createHandSmoother } from './smoothing'

export interface VisionEngineOptions {
  predict: boolean
  now(): number
  id(): string
  emitNote(event: NoteEvent): void
  emitCancel(event: NoteCancel): void
  emitLog(log: HitLog): void
  layoutResolver?: LayoutResolver
}

export interface VisionEngine {
  push(frame: HandFrame): void
  reset(): void
  stop(): void
}

export function createVisionEngine(options: VisionEngineOptions): VisionEngine {
  const smoother = createHandSmoother()
  const crossing = createCrossingDetector()
  const layouts = options.layoutResolver ?? createLayoutResolver()
  const predictor = createPredictor({
    predict: options.predict,
    now: options.now,
    id: options.id,
    emitNote: options.emitNote,
    emitCancel: options.emitCancel,
    emitLog: options.emitLog,
  })

  return {
    push(frame) {
      const smoothed = smoother.push(frame)
      const layout = layouts.current()
      predictor.push(smoothed, layout, crossing.push(smoothed, layout))
    },
    reset() {
      smoother.reset()
      crossing.reset()
      predictor.reset()
    },
    stop() {
      smoother.reset()
      crossing.reset()
      predictor.reset()
      layouts.stop()
    },
  }
}
