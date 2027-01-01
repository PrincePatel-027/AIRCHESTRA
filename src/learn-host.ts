// Development composition root. Keep the production startup and L6 navigation unchanged.
import { bus } from './contracts/bus'
import { enableCamera } from './learn/preview'
import { startVision } from './vision'
import { expired } from './vision/hands'

enableCamera((video, ctx) => {
  const stop = startVision(video, ctx)
  bus.emit('instrument:select', { instrument: 'keys' })
  return stop
}, expired)
