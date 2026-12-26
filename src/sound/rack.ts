// The instrument rack: master bus, limiter and one channel per instrument (TASKS L2.1, TECH_SPEC 9.2).
import type { InstrumentRack } from '../contracts/api'
import { INSTRUMENTS } from '../contracts/instruments'
import type { InstrumentId, PlayableInstrumentId, SoundStatus } from '../contracts/types'
import { loadInstrumentSet } from './loader'
import { createVoiceTable, startAt } from './schedule'
import { toneContextFor, type ToneContext } from './tone-context'

// Lane parameters, TECH_SPEC 12.6 and 9.2 (start values, not shared constants).
export const CONTROL_SMOOTH_S = 0.02
export const LIMITER = { threshold: -3, knee: 0, ratio: 20, attack: 0.003, release: 0.25 } as const

export interface RackOptions {
  /** Live rack only: receives sound:status. An offline rack is built without it and emits nothing. */
  onStatus?: (status: SoundStatus) => void
}

export interface Rack extends InstrumentRack {
  /** Tone context every Tone node of this rack is built on (L2.4 theremin). */
  readonly tone: ToneContext
}

export async function buildRack(ctx: BaseAudioContext, options: RackOptions = {}): Promise<Rack> {
  const tone = toneContextFor(ctx)
  const { onStatus } = options

  // Graph: channel -> master -> limiter -> output -> destination. Native nodes, all on ctx.
  const output = ctx.createGain()
  output.connect(ctx.destination)
  const limiter = ctx.createDynamicsCompressor()
  limiter.threshold.value = LIMITER.threshold
  limiter.knee.value = LIMITER.knee
  limiter.ratio.value = LIMITER.ratio
  limiter.attack.value = LIMITER.attack
  limiter.release.value = LIMITER.release
  limiter.connect(output)
  const master = ctx.createGain()
  master.connect(limiter)

  const channels = new Map<InstrumentId, GainNode>()
  for (const id of Object.keys(INSTRUMENTS) as PlayableInstrumentId[]) {
    const channel = ctx.createGain()
    channel.connect(master)
    channels.set(id, channel)
  }

  // One promise per instrument: in flight or ready. A rejected one is evicted so a retry loads again.
  const loads = new Map<InstrumentId, Promise<void>>()
  const at = (time: number) => startAt(time, ctx.currentTime)
  const voices = createVoiceTable(() => ctx.currentTime)

  function loadOne(id: InstrumentId): Promise<void> {
    const existing = loads.get(id)
    if (existing) return existing
    onStatus?.({ instrument: id, state: 'loading' })
    const pending = loadInstrumentSet(id, ctx).then(
      () => {
        onStatus?.({ instrument: id, state: 'ready' })
      },
      (error: unknown) => {
        loads.delete(id)
        onStatus?.({
          instrument: id,
          state: 'error',
          error: error instanceof Error ? error.message : String(error),
        })
        throw error
      },
    )
    loads.set(id, pending)
    return pending
  }

  return {
    context: ctx,
    output,
    tone,
    async load(instruments) {
      // Every instrument settles on its own; one failure does not stop the others loading.
      const results = await Promise.allSettled(instruments.map(loadOne))
      const failed = results.find((r): r is PromiseRejectedResult => r.status === 'rejected')
      if (failed) throw failed.reason
    },
    // shortcut: no voice is built yet (TASKS L2.4). The voice factory will start at startAt(e.time, now) with
    // noteGain(e.velocity, e.gain) and voices.add() it; it must also drop ended voices from the table.
    noteOn() {},
    // shortcut: release fades over RELEASE_MS need the voices (TASKS L2.4).
    noteOff() {},
    cancel(e) {
      voices.cancel(e)
    },
    bend(e) {
      voices.bend(e)
    },
    control(e) {
      const channel = channels.get(e.instrument)
      if (!channel) return
      // shortcut: 'filter' has no target until the voices exist (L2.4-L2.5).
      if (e.param === 'volume') {
        const value = Math.min(1, Math.max(0, e.value))
        channel.gain.setTargetAtTime(value, at(e.time), CONTROL_SMOOTH_S)
      }
    },
    // shortcut: vocal clip playback is TASKS L2.4.
    playAudio() {},
    dispose() {
      for (const channel of channels.values()) channel.disconnect()
      master.disconnect()
      limiter.disconnect()
      output.disconnect()
      channels.clear()
      loads.clear()
      voices.clear()
    },
  }
}
