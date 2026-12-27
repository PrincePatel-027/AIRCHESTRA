import { createHandLandmarker } from '../landmarker'

const model = createHandLandmarker(true)
model.then(
  () => self.postMessage('ready'),
  (err) => self.postMessage({ error: String(err) }),
)
self.onmessage = async ({
  data: { frame, time },
}: MessageEvent<{ frame: ImageBitmap; time: number }>) => {
  try {
    const result = (await model).detectForVideo(frame, time)
    self.postMessage({ result })
  } catch (err) {
    self.postMessage({ error: String(err) })
  } finally {
    frame.close()
  }
}
