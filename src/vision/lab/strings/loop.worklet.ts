import { tape, type Action, type MixRequest, type Restore } from './tape'

// These globals belong to AudioWorkletGlobalScope, outside the page's DOM lib.
declare const sampleRate: number, currentFrame: number
declare class AudioWorkletProcessor {
  readonly port: MessagePort
}
declare function registerProcessor(name: string, processor: typeof AudioWorkletProcessor): void

class StringLoop extends AudioWorkletProcessor {
  private session = 0
  private readonly engine = tape(
    sampleRate,
    (echo) => this.port.postMessage({ echo, session: this.session }),
    (take) => this.port.postMessage({ take, session: this.session }, [take.samples.buffer]),
  )
  private nextUpdate = 0
  private job?: { data: MixRequest; advance: () => boolean }
  constructor() {
    super()
    this.port.onmessage = ({ data }: MessageEvent<Action | MixRequest | Restore>) => {
      if ('restore' in data) {
        this.job = undefined
        this.session = data.session
        this.engine.restore(data.restore, data.peaks, data.rhythm)
        this.report()
        return
      }
      if ('request' in data) {
        const advance = this.engine.mixdown(data.mix)
        if (advance) this.job = { data, advance }
        else this.port.postMessage({ request: data.request, mix: null, session: this.session })
        return
      }
      if ('command' in data && data.command === 'clear') this.job = undefined
      this.engine.command(data, currentFrame)
      if (!('hit' in data)) this.report('command' in data && data.command === 'record')
    }
  }
  private report(arming = false) {
    const status = this.engine.status(true)
    const captureAt = arming && status.lead ? (currentFrame + status.lead) / sampleRate : undefined
    this.port.postMessage({ ...status, captureAt, session: this.session })
    this.nextUpdate = currentFrame + sampleRate / 30
  }
  process(inputs: Float32Array[][], outputs: Float32Array[][]) {
    const active = this.engine.active()
    this.engine.render(inputs[0]?.[0], outputs[0][0])
    if (this.job?.advance()) {
      const { data } = this.job
      this.job = undefined
      this.port.postMessage({ ...data, session: this.session }, [data.mix.buffer])
    }
    if (active && (!this.engine.active() || currentFrame >= this.nextUpdate)) this.report()
    return true
  }
}
registerProcessor('airchestra-strings', StringLoop)
