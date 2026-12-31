import {
  FilesetResolver,
  HandLandmarker,
  type HandLandmarkerOptions,
} from '@mediapipe/tasks-vision'

import { perfToAudio } from '../../contracts/clock'
import { CAMERA_HEIGHT, CAMERA_WIDTH, TARGET_FPS } from '../../contracts/constants'
import type { HandFrame } from '../../contracts/types'
import { createHandIdentityTracker, expired } from '../hands'
import { analyseSpike, createSpikeClick, decodePcm16MonoWav, parseSpikeCsv } from './analyse'

interface PreviousPoint {
  x: number
  y: number
  timeMs: number
  armed: boolean
}

interface CsvRow {
  tap: number
  timeSource: HandFrame['timeSource']
  captureTime?: number
  presentationTime: number
  confirmedTime: number
  clickStart: number
  confirmToClickMs: number
  frameWaitMs?: number
  detectMs: number
  delegate: 'GPU' | 'CPU'
  outputLatency: number
  baseLatency: number
}

const lineY = 0.6
const speedFloor = 0.6
const rearmDistance = 0.03
const modelAssetPath = '/models/hand_landmarker.task'
const wasmPath = '/mediapipe/wasm'

const required = <T extends Element>(selector: string): T => {
  const element = document.querySelector<T>(selector)
  if (!element) throw new Error(`Missing spike control: ${selector}`)
  return element
}

const video = required<HTMLVideoElement>('[data-video]')
const startButton = required<HTMLButtonElement>('[data-start]')
const downloadButton = required<HTMLButtonElement>('[data-download]')
const status = required<HTMLElement>('[data-status]')
const wavInput = required<HTMLInputElement>('[data-wav]')
const csvInput = required<HTMLInputElement>('[data-csv]')
const analyseButton = required<HTMLButtonElement>('[data-analyse]')
const analysisOutput = required<HTMLElement>('[data-analysis]')

const rows: CsvRow[] = []
let stopTracking: (() => void) | undefined

const landmarkerOptions = (delegate: 'GPU' | 'CPU'): HandLandmarkerOptions => ({
  baseOptions: { modelAssetPath, delegate },
  runningMode: 'VIDEO',
  numHands: 2,
})

async function createLandmarker(): Promise<{
  landmarker: HandLandmarker
  delegate: 'GPU' | 'CPU'
}> {
  const fileset = await FilesetResolver.forVisionTasks(wasmPath, false)
  try {
    return {
      landmarker: await HandLandmarker.createFromOptions(fileset, landmarkerOptions('GPU')),
      delegate: 'GPU',
    }
  } catch (error) {
    console.error('Spike GPU delegate failed; retrying on CPU', error)
    return {
      landmarker: await HandLandmarker.createFromOptions(fileset, landmarkerOptions('CPU')),
      delegate: 'CPU',
    }
  }
}

function audioBuffer(ctx: AudioContext): AudioBuffer {
  const samples = createSpikeClick(ctx.sampleRate)
  const buffer = ctx.createBuffer(1, samples.length, ctx.sampleRate)
  buffer.getChannelData(0).set(samples)
  return buffer
}

function startClick(ctx: AudioContext, buffer: AudioBuffer): number {
  const clickStart = ctx.currentTime
  const source = ctx.createBufferSource()
  source.buffer = buffer
  source.connect(ctx.destination)
  source.start(clickStart)
  return clickStart
}

const median = (values: readonly number[]) => {
  if (values.length === 0) return 0
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 0 ? (sorted[middle - 1] + sorted[middle]) / 2 : sorted[middle]
}

function startFrameLoop(
  ctx: AudioContext,
  click: AudioBuffer,
  landmarker: HandLandmarker,
  delegate: 'GPU' | 'CPU',
): () => void {
  let callbackId: number | undefined
  let stopped = false
  let source: 'captureTime' | 'presentationTime' | null = null
  let lastTimeMs = Number.NEGATIVE_INFINITY
  let frameNumber = 0
  const previous = new Map<number, PreviousPoint>()
  const handIdentities = createHandIdentityTracker()
  const detectSamples: number[] = []
  let detectSampleIndex = 0

  const medianDetectMs = () => median(detectSamples)
  const updateStatus = () => {
    status.textContent = `${rows.length} tap(s), delegate: ${delegate}, median detect: ${medianDetectMs().toFixed(2)} ms, timestamp source: ${source}`
  }

  const onFrame: VideoFrameRequestCallback = (callbackNow, metadata) => {
    if (stopped) return
    callbackId = video.requestVideoFrameCallback(onFrame)
    source ??= metadata.captureTime !== undefined ? 'captureTime' : 'presentationTime'
    const timeMs = source === 'captureTime' ? metadata.captureTime : metadata.presentationTime
    if (timeMs === undefined || timeMs <= lastTimeMs) return
    lastTimeMs = timeMs

    const detectStartedAt = performance.now()
    const result = landmarker.detectForVideo(video, timeMs)
    const detectMs = performance.now() - detectStartedAt
    if (detectSamples.length < 120) detectSamples.push(detectMs)
    else {
      detectSamples[detectSampleIndex] = detectMs
      detectSampleIndex = (detectSampleIndex + 1) % detectSamples.length
    }
    frameNumber += 1
    if (frameNumber % 30 === 0) updateStatus()

    const hands: HandFrame['hands'] = result.landmarks.flatMap((landmarks, index) => {
      const category = result.handedness[index]?.[0]
      if (!category) return []
      return [
        {
          handedness: category.categoryName === 'Left' ? ('Right' as const) : ('Left' as const),
          landmarks: landmarks.map((landmark) => ({
            x: 1 - landmark.x,
            y: landmark.y,
            z: landmark.z,
          })),
          score: category.score,
        },
      ]
    })

    const tracked = handIdentities.update(hands, timeMs / 1000)
    for (const [id, prior] of previous)
      if (expired(timeMs / 1000, prior.timeMs / 1000)) previous.delete(id)
    for (const { id, hand } of tracked) {
      const point = hand.landmarks[8]
      if (!point) continue

      const prior = previous.get(id)
      let armed = prior?.armed ?? true
      if (point.y <= lineY - rearmDistance) armed = true
      if (prior && armed && prior.y < lineY && point.y >= lineY) {
        const elapsedSeconds = (timeMs - prior.timeMs) / 1_000
        const speed = elapsedSeconds > 0 ? (point.y - prior.y) / elapsedSeconds : 0
        const ratio = (lineY - prior.y) / (point.y - prior.y)
        const crossingX = prior.x + ratio * (point.x - prior.x)
        if (speed >= speedFloor && crossingX >= 0 && crossingX < 1) {
          const crossingMs = prior.timeMs + ratio * (timeMs - prior.timeMs)
          const confirmedTime = perfToAudio(ctx, crossingMs)
          const clickStart = startClick(ctx, click)
          rows.push({
            tap: rows.length,
            timeSource: source,
            ...(metadata.captureTime === undefined ? {} : { captureTime: metadata.captureTime }),
            presentationTime: metadata.presentationTime,
            confirmedTime,
            clickStart,
            confirmToClickMs: 1_000 * (clickStart - confirmedTime),
            ...(metadata.captureTime === undefined
              ? {}
              : { frameWaitMs: callbackNow - metadata.captureTime }),
            detectMs,
            delegate,
            outputLatency: ctx.outputLatency || 0,
            baseLatency: ctx.baseLatency,
          })
          downloadButton.disabled = false
          updateStatus()
          armed = false
        }
      }
      previous.set(id, { x: point.x, y: point.y, timeMs, armed })
    }
  }

  callbackId = video.requestVideoFrameCallback(onFrame)
  return () => {
    if (stopped) return
    stopped = true
    if (callbackId !== undefined) video.cancelVideoFrameCallback(callbackId)
    landmarker.close()
  }
}

function csv(): string {
  const header =
    'tap,captureTime,presentationTime,confirmedTime,clickStart,frameWaitMs,detectMs,confirmToClickMs,delegate,outputLatency,baseLatency,timeSource'
  const body = rows.map((row) =>
    [
      row.tap,
      row.captureTime ?? '',
      row.presentationTime,
      row.confirmedTime,
      row.clickStart,
      row.frameWaitMs ?? '',
      row.detectMs,
      row.confirmToClickMs,
      row.delegate,
      row.outputLatency,
      row.baseLatency,
      row.timeSource,
    ].join(','),
  )
  return [header, ...body].join('\n')
}

startButton.addEventListener('click', async () => {
  startButton.disabled = true
  status.textContent = 'Requesting camera and loading hand tracking...'
  try {
    const ctx = new AudioContext({ sampleRate: 48_000, latencyHint: 'interactive' })
    await ctx.resume()
    const stream = await navigator.mediaDevices.getUserMedia({
      video: {
        width: CAMERA_WIDTH,
        height: CAMERA_HEIGHT,
        frameRate: { ideal: TARGET_FPS },
      },
      audio: false,
    })
    video.srcObject = stream
    await video.play()
    const { landmarker, delegate } = await createLandmarker()
    stopTracking = startFrameLoop(ctx, audioBuffer(ctx), landmarker, delegate)
    status.textContent = `Ready. Delegate: ${delegate}. Tap downward through the red line.`
  } catch (error) {
    console.error(error)
    status.textContent = 'Could not start the latency spike. Check camera permission and assets.'
    startButton.disabled = false
  }
})

downloadButton.addEventListener('click', () => {
  const url = URL.createObjectURL(new Blob([csv()], { type: 'text/csv' }))
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = 'spike.csv'
  anchor.click()
  URL.revokeObjectURL(url)
})

analyseButton.addEventListener('click', async () => {
  const wav = wavInput.files?.[0]
  const csvFile = csvInput.files?.[0]
  if (!wav || !csvFile) {
    analysisOutput.textContent = 'Choose both the external WAV and matching spike CSV.'
    return
  }
  try {
    const decoded = decodePcm16MonoWav(await wav.arrayBuffer())
    const csvRows = parseSpikeCsv(await csvFile.text())
    const analysis = analyseSpike({
      samples: decoded.samples,
      sampleRate: decoded.sampleRate,
      clickTemplate: createSpikeClick(decoded.sampleRate),
      csvRows,
    })
    analysisOutput.textContent = JSON.stringify(analysis, null, 2)
  } catch (error) {
    console.error(error)
    analysisOutput.textContent = error instanceof Error ? error.message : String(error)
  }
})

window.addEventListener(
  'pagehide',
  () => {
    stopTracking?.()
  },
  { once: true },
)
