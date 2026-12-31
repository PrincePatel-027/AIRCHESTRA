import { tape, type Action, type MixRequest } from './tape'

// These globals belong to AudioWorkletGlobalScope, outside the page's DOM lib.
declare const sampleRate: number, currentFrame: number
declare class AudioWorkletProcessor {
  readonly port: MessagePort
}
declare function registerProcessor(name: string, processor: typeof AudioWorkletProcessor): void

class StringLoop extends AudioWorkletProcessor {
  private readonly engine = tape(sampleRate, (echo) => this.port.postMessage({ echo }))
  private nextUpdate = 0
  private job?: { data: MixRequest; advance: () => boolean }
  constructor() {
    super()
    this.port.onmessage = ({ data }: MessageEvent<Action | MixRequest>) => {
      if ('request' in data) {
        const advance = this.engine.mixdown(data.mix)
        if (advance) this.job = { data, advance }
        else this.port.postMessage({ request: data.request, mix: null })
        return
      }
      if ('command' in data && data.command === 'clear') this.job = undefined
      this.engine.command(data, currentFrame)
      if (!('hit' in data)) this.report()
    }
  }
  private report() {
    this.port.postMessage(this.engine.status())
    this.nextUpdate = currentFrame + sampleRate / 30
  }
  process(inputs: Float32Array[][], outputs: Float32Array[][]) {
    this.engine.render(inputs[0]?.[0], outputs[0][0])
    if (this.job?.advance()) {
      const { data } = this.job
      this.job = undefined
      this.port.postMessage(data, [data.mix.buffer])
    }
    if (currentFrame >= this.nextUpdate && this.engine.active()) this.report()
    return true
  }
}
registerProcessor('airchestra-strings', StringLoop)
