import {
  FilesetResolver,
  HandLandmarker,
  type HandLandmarkerOptions,
} from '@mediapipe/tasks-vision'

const modelAssetPath = '/models/hand_landmarker.task'
const wasmPath = '/mediapipe/wasm'

const options = (delegate: 'GPU' | 'CPU'): HandLandmarkerOptions => ({
  baseOptions: { modelAssetPath, delegate },
  runningMode: 'VIDEO',
  numHands: 2,
})

export async function createHandLandmarker(cpuOnly = false): Promise<HandLandmarker> {
  const fileset = await FilesetResolver.forVisionTasks(wasmPath, false)
  if (cpuOnly) return HandLandmarker.createFromOptions(fileset, options('CPU'))
  try {
    return await HandLandmarker.createFromOptions(fileset, options('GPU'))
  } catch (error) {
    console.error('HandLandmarker GPU delegate failed; retrying on CPU', error)
    return HandLandmarker.createFromOptions(fileset, options('CPU'))
  }
}
