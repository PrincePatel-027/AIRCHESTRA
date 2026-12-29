import { createHandLandmarker } from '../landmarker'
import { labDetection } from './labDetection'

const model = createHandLandmarker(true).then(labDetection)
model.then(
  () => self.postMessage('ready'),
  (err) => self.postMessage({ error: String(err) }),
)
self.onmessage = async ({
  data: { frame, time, air },
}: MessageEvent<{ frame: ImageBitmap; time: number; air: boolean }>) => {
  try {
    const detect = await model
    const result = await detect(frame, time, air)
    self.postMessage({ result })
  } catch (err) {
    self.postMessage({ error: String(err) })
  } finally {
    frame.close()
  }
}
