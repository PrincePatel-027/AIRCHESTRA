import { GHOST_WINDOW_MS, PREDICT_HISTORY_MS, PREDICT_HORIZON_MS } from '../contracts/constants'
import type { HitLog, NoteCancel, NoteEvent } from '../contracts/types'
import { velocity, CROSSING_SPEED_FLOOR, type CrossingEvent } from './crossing'
import { createHandIdentityTracker, expired, type VisionFrame } from './hands'
import type { ResolvedInstrument, ResolvedLine } from './layouts'

export const PREDICT_MIN_SAMPLES = 3
export const PREDICT_MIN_APPROACH_MS = 30

interface MotionSample {
  time: number
  x: number
  y: number
}

interface PendingPrediction {
  key: string
  direction: CrossingEvent['direction']
  pointKey: string
  id: string
  handId: number
  point: number
  line: ResolvedLine
  instrument: ResolvedInstrument['id']
  note: number
  velocity: number
  predictedTime: number
  predictedStart: number
  emitted: boolean
}

export interface PredictorOptions {
  predict: boolean
  now(): number
  id(): string
  emitNote(event: NoteEvent): void
  emitCancel(event: NoteCancel): void
  emitLog(log: HitLog): void
}

export interface Predictor {
  push(frame: VisionFrame, layout: ResolvedInstrument, crossings: readonly CrossingEvent[]): void
  reset(): void
}

function solve3(matrix: number[][], values: number[]): [number, number, number] | null {
  const rows = matrix.map((row, index) => [...row, values[index]])
  for (let column = 0; column < 3; column += 1) {
    let pivot = column
    for (let row = column + 1; row < 3; row += 1) {
      if (Math.abs(rows[row][column]) > Math.abs(rows[pivot][column])) pivot = row
    }
    if (Math.abs(rows[pivot][column]) < 1e-12) return null
    ;[rows[column], rows[pivot]] = [rows[pivot], rows[column]]
    const divisor = rows[column][column]
    for (let index = column; index < 4; index += 1) rows[column][index] /= divisor
    for (let row = 0; row < 3; row += 1) {
      if (row === column) continue
      const factor = rows[row][column]
      for (let index = column; index < 4; index += 1) {
        rows[row][index] -= factor * rows[column][index]
      }
    }
  }
  return [rows[0][3], rows[1][3], rows[2][3]]
}

function fitY(samples: readonly MotionSample[]): [number, number, number] | null {
  const latest = samples.at(-1)!.time
  const matrix = Array.from({ length: 3 }, () => [0, 0, 0])
  const values = [0, 0, 0]
  for (const sample of samples) {
    const time = sample.time - latest
    const row = [1, time, 0.5 * time * time]
    for (let first = 0; first < 3; first += 1) {
      values[first] += row[first] * sample.y
      for (let second = 0; second < 3; second += 1) {
        matrix[first][second] += row[first] * row[second]
      }
    }
  }
  return solve3(matrix, values)
}

function fitX(samples: readonly MotionSample[]): [number, number] | null {
  const latest = samples.at(-1)!.time
  let count = 0
  let sumTime = 0
  let sumTimeSquared = 0
  let sumX = 0
  let sumTimeX = 0
  for (const sample of samples) {
    const time = sample.time - latest
    count += 1
    sumTime += time
    sumTimeSquared += time * time
    sumX += sample.x
    sumTimeX += time * sample.x
  }
  const denominator = count * sumTimeSquared - sumTime * sumTime
  if (Math.abs(denominator) < 1e-12) return null
  const slope = (count * sumTimeX - sumTime * sumX) / denominator
  const intercept = (sumX - slope * sumTime) / count
  return [intercept, slope]
}

function crossingAfterLatest(
  samples: readonly MotionSample[],
  line: ResolvedLine,
  gesture: ResolvedInstrument['gesture'],
): { seconds: number; speed: number; x: number } | null {
  const yFit = fitY(samples)
  const xFit = fitX(samples)
  if (!yFit || !xFit) return null
  const [position, slope, acceleration] = yFit
  // A decelerating sweep can fit a parabola that returns through a string.
  // Only predict a crossing the last observed movement is approaching.
  const latest = samples.at(-1)!
  const direction = Math.sign(line.y - latest.y)
  let first = samples.length - 1
  while (first > 0 && direction * (samples[first].y - samples[first - 1].y) > 0) first--
  if ((latest.time - samples[first].time) * 1000 + 1e-9 < PREDICT_MIN_APPROACH_MS) return null
  const offset = position - line.y
  let roots: number[]
  if (Math.abs(acceleration) < 1e-9) {
    if (Math.abs(slope) < 1e-9) return null
    roots = [-offset / slope]
  } else {
    const discriminant = slope * slope - 2 * acceleration * offset
    if (discriminant < 0) return null
    const root = Math.sqrt(discriminant)
    roots = [(-slope - root) / acceleration, (-slope + root) / acceleration]
  }
  const seconds = roots.filter((root) => root > 0).sort((a, b) => a - b)[0]
  if (seconds === undefined) return null
  const signedSpeed = slope + acceleration * seconds
  if (signedSpeed * direction <= 0 || (gesture === 'strike' && signedSpeed <= 0)) return null
  const speed = Math.abs(signedSpeed)
  if (speed < CROSSING_SPEED_FLOOR) return null
  const x = xFit[0] + xFit[1] * seconds
  if (x < line.x0 || x >= line.x1) return null
  return { seconds, speed, x }
}

const predictionKey = (handId: number, point: number, lineId: string) =>
  `${handId}:${point}:${lineId}`
const pointKey = (handId: number, point: number) => `${handId}:${point}`

export function createPredictor(options: PredictorOptions): Predictor {
  const identities = createHandIdentityTracker()
  const histories = new Map<string, MotionSample[]>()
  const pending = new Map<string, PendingPrediction>()

  const ghost = (prediction: PendingPrediction, time: number) => {
    if (prediction.emitted) options.emitCancel({ id: prediction.id, time })
    options.emitLog({
      ...(prediction.emitted ? { noteId: prediction.id } : {}),
      instrument: prediction.instrument,
      note: prediction.note,
      predict: options.predict,
      predictedTime: prediction.predictedTime,
      predictedStart: prediction.predictedStart,
      outcome: 'ghost',
    })
    pending.delete(prediction.key)
    histories.delete(prediction.pointKey)
  }

  return {
    push(frame, layout, crossings) {
      for (const [key, samples] of histories) {
        if (expired(frame.time, samples.at(-1)!.time)) histories.delete(key)
      }
      const confirmedKeys = new Set<string>()

      for (const crossing of crossings) {
        const key = predictionKey(crossing.handId, crossing.point, crossing.line.id)
        const point = pointKey(crossing.handId, crossing.point)
        confirmedKeys.add(key)

        if (layout.gesture !== 'strum') {
          for (const other of [...pending.values()]) {
            if (other.pointKey === point && other.key !== key) ghost(other, frame.time)
          }
        }

        let prediction = pending.get(key)
        if (
          prediction &&
          (prediction.direction !== crossing.direction ||
            crossing.time > prediction.predictedTime + GHOST_WINDOW_MS / 1_000)
        ) {
          ghost(prediction, frame.time)
          prediction = undefined
        }
        const line = layout.lines.find((candidate) => candidate.id === crossing.line.id)
        const note = line?.resolvedNote
        if (note === undefined) continue
        const reactiveTime = options.now()

        if (prediction) {
          if (!options.predict) {
            options.emitNote({
              id: prediction.id,
              instrument: layout.id,
              note,
              velocity: crossing.velocity,
              time: crossing.time,
              source: 'gesture',
            })
          }
          options.emitLog({
            noteId: prediction.id,
            instrument: layout.id,
            note: prediction.emitted ? prediction.note : note,
            predict: options.predict,
            predictedTime: prediction.predictedTime,
            predictedStart: prediction.predictedStart,
            reactiveTime,
            confirmedTime: crossing.time,
            outcome: 'hit',
          })
          pending.delete(key)
          if (layout.gesture !== 'strum') histories.delete(point)
        } else {
          const id = options.id()
          options.emitNote({
            id,
            instrument: layout.id,
            note,
            velocity: crossing.velocity,
            time: crossing.time,
            source: 'gesture',
          })
          options.emitLog({
            noteId: id,
            instrument: layout.id,
            note,
            predict: options.predict,
            reactiveTime,
            confirmedTime: crossing.time,
            outcome: 'missed-prediction',
          })
          if (layout.gesture !== 'strum') histories.delete(point)
        }
      }

      for (const prediction of [...pending.values()]) {
        if (frame.time >= prediction.predictedTime + GHOST_WINDOW_MS / 1_000) {
          ghost(prediction, frame.time)
        }
      }

      const trackedHands = frame.tracks ?? identities.update(frame.hands, frame.time)
      for (const { id: handId, hand } of trackedHands) {
        if (layout.lineHand !== 'any' && layout.lineHand !== hand.handedness) continue
        for (const point of layout.points) {
          const landmark = hand.landmarks[point]
          if (!landmark) continue
          const historyKey = pointKey(handId, point)
          const history = histories.get(historyKey) ?? []
          history.push({ time: frame.time, x: landmark.x, y: landmark.y })
          while (history.length > 0 && frame.time - history[0].time > PREDICT_HISTORY_MS / 1_000) {
            history.shift()
          }
          histories.set(historyKey, history)
          if (
            history.length < PREDICT_MIN_SAMPLES ||
            frame.time - history[0].time < PREDICT_MIN_APPROACH_MS / 1_000
          ) {
            continue
          }

          if (
            layout.gesture === 'strum' &&
            [...pending.values()].some((prediction) => prediction.pointKey === historyKey)
          ) {
            continue
          }

          const candidates: {
            line: ResolvedLine
            note: number
            crossing: { seconds: number; speed: number; x: number }
          }[] = []
          for (const line of layout.lines) {
            const key = predictionKey(handId, point, line.id)
            const note = line.resolvedNote
            if (pending.has(key) || confirmedKeys.has(key) || note === undefined) continue
            const crossing = crossingAfterLatest(history, line, layout.gesture)
            // UNCALIBRATED: PREDICT_HORIZON_MS is still the contract placeholder until hardware data exists.
            if (!crossing || crossing.seconds > PREDICT_HORIZON_MS / 1_000) continue
            candidates.push({ line, note, crossing })
          }
          candidates.sort((first, second) => first.crossing.seconds - second.crossing.seconds)

          const predictions = layout.gesture === 'strum' ? candidates.slice(0, 1) : candidates
          for (const { line, note, crossing } of predictions) {
            const key = predictionKey(handId, point, line.id)
            const id = options.id()
            const predictedTime = frame.time + crossing.seconds
            const emittedAt = options.now()
            const prediction: PendingPrediction = {
              key,
              direction: landmark.y < line.y ? 'down' : 'up',
              pointKey: historyKey,
              id,
              handId,
              point,
              line,
              instrument: layout.id,
              note,
              velocity: velocity(crossing.speed),
              predictedTime,
              predictedStart: Math.max(predictedTime, emittedAt),
              emitted: options.predict,
            }
            pending.set(key, prediction)
            if (options.predict) {
              options.emitNote({
                id,
                instrument: layout.id,
                note,
                velocity: prediction.velocity,
                time: predictedTime,
                source: 'gesture',
                predicted: true,
              })
            }
          }
        }
      }
    },
    reset() {
      identities.reset()
      histories.clear()
      for (const prediction of pending.values()) {
        if (prediction.emitted) options.emitCancel({ id: prediction.id, time: options.now() })
      }
      pending.clear()
    },
  }
}
