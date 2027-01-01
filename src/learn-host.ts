// Development composition root. Use the same physical mapper and clock as Studio.
import { bus } from './contracts/bus'
import { startKeyboard } from './ui/keyboard'
import { octave, letters } from './learn/keys'
import { enableCamera, practiceContext, keyboardOnly } from './learn/preview'

const keyMap = {
  keys: Object.fromEntries(octave.map(({ note }, i) => ['Key' + letters[i], { note }])),
}
const keyboard = startKeyboard({
  ctx: practiceContext(),
  target: window,
  instrument: 'keys',
  enabled: ['keys'],
  keyMap,
})
keyboardOnly()
document.addEventListener('visibilitychange', () => {
  if (document.hidden) keyboard.releaseAll(performance.now())
})
window.addEventListener('pagehide', (e) => {
  if (!e.persisted) keyboard.stop()
})
void import('./vision')
  .then(({ startVision, handTrackExpired }) => {
    enableCamera((video, ctx, lines) => {
      const stop = startVision(video, ctx, lines)
      bus.emit('instrument:select', { instrument: 'keys' })
      return stop
    }, handTrackExpired)
    document.querySelector<HTMLButtonElement>('#camera')!.disabled = false
  })
  .catch(() => {
    document.querySelector('#tracking')!.textContent = 'Camera unavailable. Use A S D F G H J K.'
  })
