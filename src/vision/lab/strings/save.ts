import { MASTER_GAIN } from './sound'
import type { MixRequest, Status } from './tape'
import { stageWav } from './wav'

export function wavDownload(notify: (message: string) => void) {
  const group = document.getElementById('wav')!
  const button = document.getElementById('save-wav') as HTMLButtonElement
  const cycles = document.getElementById('cycles') as HTMLSelectElement
  const caption = button.querySelector('span')!
  let serial = 0
  let pending: { id: number; count: number; rate: number; timeout: number } | undefined
  function reset() {
    if (pending) clearTimeout(pending.timeout)
    pending = undefined
    button.disabled = cycles.disabled = false
    caption.textContent = 'Save WAV'
  }
  function error() {
    reset()
    notify('Could not export this loop. Try saving again.')
  }
  function start(node: AudioWorkletNode, s: Status) {
    if (pending || group.hidden || !s.layers || (s.mode !== 'playing' && s.mode !== 'paused'))
      return
    try {
      // Allocate the destination here so the audio thread never needs to
      // allocate or clone a whole multi-layer recording.
      const data: MixRequest = { request: ++serial, mix: new Float32Array(s.length) }
      pending = {
        id: serial,
        count: Number(cycles.value),
        rate: node.context.sampleRate,
        timeout: window.setTimeout(error, 10000),
      }
      button.disabled = cycles.disabled = true
      caption.textContent = 'Saving…'
      node.port.postMessage(data, [data.mix.buffer])
    } catch {
      error()
    }
  }
  function receive(request: number, mix: Float32Array | null) {
    if (!pending || pending.id !== request) return
    if (!mix) return error()
    const { count, rate } = pending
    try {
      const blob = stageWav(mix, rate, count, MASTER_GAIN)
      const a = document.createElement('a')
      const stamp = new Date().toISOString().replace(/[:.]/g, '-')
      a.download = 'Airchestra-' + stamp + '-' + count + 'x.wav'
      const url = URL.createObjectURL(blob)
      a.href = url
      document.body.append(a)
      try {
        a.click()
      } finally {
        a.remove()
        // Keep the URL alive until the browser has accepted the download.
        window.setTimeout(() => URL.revokeObjectURL(url), 30000)
      }
      reset()
      notify('WAV download started · ' + ((mix.length * count) / rate).toFixed(2) + ' s')
    } catch {
      error()
    }
  }
  return {
    button,
    start,
    receive,
    update(s: Status) {
      group.hidden = !s.layers || (s.mode !== 'paused' && s.mode !== 'playing')
    },
    close() {
      group.hidden = true
      reset()
    },
  }
}
