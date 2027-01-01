import {
  FilesetResolver,
  HandLandmarker,
  type HandLandmarkerOptions,
} from '@mediapipe/tasks-vision'

const modelAssetPath = '/models/hand_landmarker.task'
const wasmPath = '/mediapipe/wasm'

const options = (delegate: 'GPU' | 'CPU', numHands: 1 | 2): HandLandmarkerOptions => ({
  baseOptions: { modelAssetPath, delegate },
  runningMode: 'VIDEO',
  numHands,
})

export async function createHandLandmarker(cpu = false, hands: 1 | 2 = 2): Promise<HandLandmarker> {
  const fileset = await FilesetResolver.forVisionTasks(wasmPath, false)
  if (cpu) return HandLandmarker.createFromOptions(fileset, options('CPU', hands))
  try {
    return await HandLandmarker.createFromOptions(fileset, options('GPU', hands))
  } catch (error) {
    console.error('HandLandmarker GPU delegate failed; retrying on CPU', error)
    return HandLandmarker.createFromOptions(fileset, options('CPU', hands))
  }
}
