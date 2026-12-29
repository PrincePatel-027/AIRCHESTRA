import DetectorWorker from './detector.worker?worker'
import type { HandLandmarkerResult } from '@mediapipe/tasks-vision'
import type { VisionLandmarker } from '../tracker'
import { createHandLandmarker } from '../landmarker'
import { labDetection } from './labDetection'

export async function directDetector(
  cpu: boolean,
  hover: () => boolean,
): Promise<VisionLandmarker> {
  const model = await createHandLandmarker(cpu)
  const detect = labDetection(model)
  return {
    close: () => model.close(),
    detectForVideo: (video, time) => detect(video, time, hover()),
  }
}

// A wedged WASM call must be terminable without reloading the page.
export function cpuDetector(hover: () => boolean): Promise<VisionLandmarker> {
  // Vite serves unbundled development workers as modules. The WASM loader needs a classic worker.
  if (import.meta.env.DEV) return directDetector(true, hover)
  return new Promise((resolve, reject) => {
    const worker = new DetectorWorker()
    let pending:
      { resolve: (value: HandLandmarkerResult) => void; reject: (error: Error) => void } | undefined
    let closed = false
    let previous: Promise<HandLandmarkerResult> | undefined
    const timer = window.setTimeout(
      () => close(new Error('Tracking worker startup timed out')),
      15000,
    )
    function close(error = new Error('Tracking worker stopped')) {
      if (closed) return
      closed = true
      clearTimeout(timer)
      worker.terminate()
      reject(error)
      pending?.reject(error)
      pending = undefined
    }
    worker.onerror = (e) => close(new Error(e.message))
    worker.onmessageerror = () => close(new Error('Unreadable tracking result'))
    worker.onmessage = ({ data }) => {
      if (data.error) return close(new Error(data.error))
      if (data === 'ready') {
        clearTimeout(timer)
        const detect = async (video: HTMLVideoElement, time: number) => {
          if (previous) await previous
          if (closed || pending) throw new Error('Tracking worker unavailable')
          const air = hover()
          const frame = await createImageBitmap(video)
          if (closed || pending) {
            frame.close()
            throw new Error('Tracking interrupted')
          }
          return new Promise<HandLandmarkerResult>((resolve, reject) => {
            pending = { resolve, reject }
            try {
              worker.postMessage({ frame, time, air }, [frame])
            } catch (err) {
              frame.close()
              close(new Error(String(err)))
            }
          })
        }
        resolve({
          close,
          detectForVideo(video, time) {
            const current = detect(video, time)
            previous = current
            return current.finally(() => {
              if (previous === current) previous = undefined
            })
          },
        })
      } else {
        pending?.resolve(data.result)
        pending = undefined
      }
    }
  })
}
