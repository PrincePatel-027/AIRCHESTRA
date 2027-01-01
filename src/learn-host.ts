// Screen practice remains usable even if the optional vision module fails to load.
import { bus } from './contracts/bus'
import { enableCamera } from './learn/preview'

void import('./vision')
  .then(({ startVision, handTrackExpired }) => {
    enableCamera((video, ctx) => {
      const stop = startVision(video, ctx)
      bus.emit('instrument:select', { instrument: 'keys' })
      return stop
    }, handTrackExpired)
    document.querySelector<HTMLButtonElement>('#camera')!.disabled = false
  })
  .catch(() => {
    document.querySelector('#tracking')!.textContent = 'Camera unavailable. Use the screen keys.'
  })
