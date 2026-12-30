import { tape, type Action } from './tape'

// These globals belong to AudioWorkletGlobalScope, outside the page's DOM lib.
declare const sampleRate: number, currentFrame: number
declare class AudioWorkletProcessor {
  readonly port: MessagePort
}
declare function registerProcessor(name: string, processor: typeof AudioWorkletProcessor): void

class StringLoop extends AudioWorkletProcessor {
  private readonly engine = tape(sampleRate, (echo) => this.port.postMessage({ echo }))
  private nextUpdate = 0
  constructor() {
    super()
    this.port.onmessage = ({ data }: MessageEvent<Action>) => {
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
    if (currentFrame >= this.nextUpdate && this.engine.active()) this.report()
    return true
  }
}
registerProcessor('airchestra-strings', StringLoop)
