import { HandLandmarker } from '@mediapipe/tasks-vision'
import wasmLoaderPath from '@mediapipe/tasks-vision/wasm/vision_wasm_module_internal.js?url'
import wasmBinaryPath from '@mediapipe/tasks-vision/wasm/vision_wasm_module_internal.wasm?url'

type Setup = { backend: 'auto' | 'CPU'; hands: 1 | 2 }
type Request = Setup | { frame: VideoFrame; timestamp: number }
let detector: HandLandmarker
async function init({ backend, hands }: Setup) {
  const canvas = new OffscreenCanvas(1, 1)
  const gl = canvas.getContext('webgl2')
  if (!gl) throw Error('Worker WebGL2 unavailable')
  const ext = gl.getExtension('WEBGL_debug_renderer_info')
  const renderer = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : ''
  const software = /swiftshader|llvmpipe|software|basic render/i.test(renderer)
  const delegate = backend === 'auto' ? (software ? 'CPU' : 'GPU') : backend
  detector = await HandLandmarker.createFromOptions(
    { wasmLoaderPath, wasmBinaryPath },
    {
      baseOptions: { delegate, modelAssetPath: '/models/hand_landmarker.task' },
      runningMode: 'VIDEO',
      numHands: hands,
      canvas,
    },
  )
  self.postMessage({ ready: delegate })
}
self.onmessage = async ({ data }: MessageEvent<Request>) => {
  try {
    if ('backend' in data) {
      await init(data)
      return
    }
    const start = performance.now()
    const result = detector.detectForVideo(data.frame, data.timestamp)
    self.postMessage({
      landmarks: result.landmarks,
      handedness: result.handedness,
      ms: performance.now() - start,
    })
  } catch (error) {
    self.postMessage({ error: String(error) })
  } finally {
    if ('frame' in data) data.frame.close()
  }
}
