import { FALLBACK_FPS } from '../contracts/constants'
import { createHandLandmarker } from './landmarker'
import { MAX_RESULT_AGE_MS } from './tracker'
import type { AsyncLandmarker, Complete, Detection, VisionLandmarker } from './tracker'

type Backend = 'GPU' | 'CPU'
export type Reply = { ready: Backend } | { error: string } | (Detection & { ms: number })
type Job = { frame: VideoFrame; timestamp: number; complete: Complete; submitted: number }
type Lane = {
  worker: Worker
  backend?: Backend
  job?: Job
  timer?: ReturnType<typeof setTimeout>
  delivered: number
}
type PoolOptions = {
  spawn: () => Worker
  cpu: boolean
  parallel: boolean
  hands: 1 | 2
  onFailure: (error: unknown) => void
}

export function createLiveLandmarker(
  onFailure: (error: unknown) => void,
  hands: 1 | 2 = 2,
): Promise<AsyncLandmarker | VisionLandmarker> {
  const params = new URLSearchParams(location.search)
  const cpu = params.get('compat') === '1'
  if (
    typeof Worker === 'undefined' ||
    typeof VideoFrame === 'undefined' ||
    typeof OffscreenCanvas === 'undefined' ||
    params.get('tracking') === 'direct'
  ) {
    return createHandLandmarker(cpu, hands)
  }
  return Promise.resolve(
    createPool({
      spawn: () =>
        new Worker(new URL('./inference.worker.ts', import.meta.url), { type: 'module' }),
      cpu,
      hands,
      parallel: navigator.hardwareConcurrency >= 4 && params.get('workers') !== '1',
      onFailure,
    }),
  )
}

// One transferred frame per worker and at most one waiting frame shared by both.
// A worker owns and closes what it receives. We close superseded snapshots here.
export function createPool(options: PoolOptions): AsyncLandmarker {
  const lanes = new Set<Lane>()
  let pending: Job | undefined
  let closed = false
  let direct: VisionLandmarker | undefined
  let cpu = options.cpu
  let lastDelivered = -Infinity
  let triedParallel = false
  let singleRate = 0
  let trialStart = 0
  let samples = 0
  let busy = 0
  let total = 0

  function retire(lane: Lane) {
    clearTimeout(lane.timer)
    lanes.delete(lane)
    lane.worker.terminate()
    lane.job = undefined
  }

  function discard() {
    pending?.frame.close()
    pending = undefined
    for (const lane of lanes) if (lane.job) lane.job.complete = () => {}
  }

  function recover(error: unknown, lane?: Lane) {
    if (closed || (lane && !lanes.has(lane))) return
    console.warn('Hand inference worker unavailable', error)
    if (lane) retire(lane)
    if (lanes.size) return
    discard()
    if (!cpu) {
      cpu = true
      samples = total = busy = 0
      start()
      return
    }
    void createHandLandmarker(true, options.hands)
      .then((model) => {
        if (closed) model.close()
        else direct = model
      })
      .catch((err) => {
        if (!closed) options.onFailure(err)
      })
  }

  function dispatch() {
    if (!pending) return
    for (const lane of lanes) {
      if (!lane.backend || lane.job) continue
      const job = pending
      pending = undefined
      lane.job = job
      try {
        lane.worker.postMessage({ frame: job.frame, timestamp: job.timestamp }, [job.frame])
        // Watch worker health only. Gesture and audio timing use the camera clock.
        lane.timer = setTimeout(() => recover('Inference stalled', lane), 3000)
      } catch (error) {
        job.frame.close()
        recover(error, lane)
      }
      return
    }
  }

  function tune(lane: Lane, ms: number, now: number) {
    if (triedParallel) {
      // After warm-up compare usable, in-order results to the original worker.
      if (lanes.size < 2 || !trialStart || now < trialStart) return
      if (now - trialStart < 6000) return
      const [a, b] = lanes
      const rate = ((a.delivered + b.delivered) * 1000) / (now - trialStart)
      if (rate < singleRate * 0.95) retire(a.delivered < b.delivered ? a : b)
      trialStart = 0
      return
    }
    // Ignore compilation and require sustained backpressure. A slow camera
    // alone must not cause a backend change or load a second model.
    if (++samples <= 3) return
    total += ms
    if (pending) busy++
    if (samples < 15) return
    const mean = total / (samples - 3)
    const backlogged = busy >= 6
    samples = total = busy = 0
    if (!backlogged) return
    if (!cpu && mean > (1.25 * 1000) / FALLBACK_FPS) {
      retire(lane)
      discard()
      cpu = true
      start()
    } else if (cpu && options.parallel && mean > (0.8 * 1000) / FALLBACK_FPS) {
      triedParallel = true
      singleRate = 1000 / mean
      start()
    }
  }

  function start() {
    let worker: Worker
    try {
      worker = options.spawn()
    } catch (error) {
      recover(error)
      return
    }
    const lane: Lane = { worker, delivered: 0 }
    lanes.add(lane)
    lane.timer = setTimeout(() => recover('Model startup timed out', lane), 15000)
    worker.onerror = (e) => recover(e.message, lane)
    worker.onmessageerror = () => recover('Unable to read inference result', lane)
    worker.onmessage = ({ data }: MessageEvent<Reply>) => {
      if (!lanes.has(lane)) return
      clearTimeout(lane.timer)
      if ('error' in data) {
        recover(data.error, lane)
        return
      }
      if ('ready' in data) {
        lane.backend = data.ready
        cpu = data.ready === 'CPU'
        if (lanes.size === 2) trialStart = performance.now() + 4000
        dispatch()
        return
      }
      const job = lane.job
      lane.job = undefined
      if (!job) return
      const now = performance.now()
      tune(lane, data.ms, now)
      dispatch()
      // Never let late completions rewind a hand or play a stale strike.
      if (job.timestamp <= lastDelivered || now - job.submitted > MAX_RESULT_AGE_MS) return
      if (trialStart && now >= trialStart) lane.delivered++
      lastDelivered = job.timestamp
      job.complete(data, data.ms)
    }
    try {
      worker.postMessage({ backend: cpu ? 'CPU' : 'auto', hands: options.hands })
    } catch (error) {
      recover(error, lane)
    }
  }

  start()
  return {
    get label() {
      if (direct) return 'CPU direct'
      const ready = [...lanes].filter((l) => l.backend)
      return ready.length ? ready[0].backend + (ready.length > 1 ? ' ×2' : '') : 'Loading'
    },
    discard,
    submit(video, timestamp, complete) {
      if (closed) return
      const submitted = performance.now()
      if (direct) {
        const data = direct.detectForVideo(video, timestamp)
        complete(data, performance.now() - submitted)
        return
      }
      if (![...lanes].some((l) => l.backend)) return
      let frame: VideoFrame
      try {
        frame = new VideoFrame(video, { timestamp: Math.round(timestamp * 1000) })
      } catch (error) {
        if (video.readyState < 2) return
        for (const lane of lanes) retire(lane)
        cpu = true
        recover(error)
        return
      }
      pending?.frame.close()
      pending = { frame, timestamp, complete, submitted }
      dispatch()
    },
    close() {
      if (closed) return
      closed = true
      discard()
      for (const lane of lanes) retire(lane)
      direct?.close()
    },
  }
}
