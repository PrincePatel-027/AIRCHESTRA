import type { Seconds } from './types'

// The only way to turn a performance.now() timestamp into audio time.
// Returns the context time whose sound is HEARD at wall-clock perfMs. Output latency is already
// included (getOutputTimestamp is measured at the output device): schedule the result as it is.
export function perfToAudio(ctx: AudioContext, perfMs: number): Seconds {
  const ts = ctx.getOutputTimestamp()
  if (ts.contextTime !== undefined && ts.performanceTime !== undefined && ts.performanceTime > 0) {
    return ts.contextTime + (perfMs - ts.performanceTime) / 1000
  }
  // Until the context has output audio, Chrome returns { contextTime: 0, performanceTime: 0 }.
  // This fallback has no output-latency term, so it applies only for the first moments after start.
  return ctx.currentTime + (perfMs - performance.now()) / 1000
}

// Display and bench only. Never subtract it from a scheduled time.
// The bench logs ctx.outputLatency and ctx.baseLatency as separate columns, because outputLatency is 0
// in browsers that do not implement it and the sum can double-count on some audio stacks.
export function outputLatency(ctx: AudioContext): Seconds {
  return (ctx.outputLatency || 0) + ctx.baseLatency
}
