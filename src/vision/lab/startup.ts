import { CAMERA_HEIGHT, CAMERA_WIDTH, FALLBACK_FPS } from '../../contracts/constants'
import type { VisionLandmarker } from '../tracker'

export async function openCamera(devices: MediaDevices, active: () => boolean, deviceId = '') {
  const source = deviceId ? { deviceId: { exact: deviceId } } : {}
  try {
    return await devices.getUserMedia({
      video: {
        ...source,
        width: CAMERA_WIDTH,
        height: CAMERA_HEIGHT,
        frameRate: { ideal: FALLBACK_FPS },
      },
      audio: false,
    })
  } catch (error) {
    if (!active() || !(error instanceof DOMException) || error.name !== 'OverconstrainedError')
      throw error
    return devices.getUserMedia({ video: deviceId ? source : true, audio: false })
  }
}

type Load = () => Promise<VisionLandmarker>
export function cpuLoader(
  worker: Load,
  direct: Load,
  active: () => boolean,
  compatibility: boolean,
) {
  let useDirect = compatibility
  return {
    direct: () => useDirect,
    async load() {
      if (!useDirect) {
        try {
          return await worker()
        } catch (error) {
          if (!active()) throw error
          console.warn('Tracking worker unavailable. Using CPU compatibility mode.', error)
          useDirect = true
        }
      }
      return direct()
    },
  }
}
