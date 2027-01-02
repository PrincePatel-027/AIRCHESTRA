// The instrument rack: master bus, limiter and one channel per instrument (TASKS L2.1, TECH_SPEC 9.2).
import type { InstrumentRack } from '../contracts/api'
import { INSTRUMENTS } from '../contracts/instruments'
import type { InstrumentId, PlayableInstrumentId, SoundStatus } from '../contracts/types'
import { loadInstrumentSet, type SampleSet } from './loader'
import { createVoiceTable, noteGain, startAt } from './schedule'
import { createTheremin, type Theremin } from './theremin'
import { toneContextFor, type ToneContext } from './tone-context'
import { RELEASE_MS, createSampleVoice, pickSample, velocityCutoff } from './voices'

// Lane parameters, TECH_SPEC 12.6 and 9.2 (start values, not shared constants).
export const CONTROL_SMOOTH_S = 0.02
export const LIMITER = { threshold: -3, knee: 0, ratio: 20, attack: 0.003, release: 0.25 } as const
/** Hard output ceiling after the limiter (linear, about -0.18 dBFS). The DynamicsCompressorNode alone does not
 *  hold 1.0: Chromium adds automatic makeup gain (about +1.4 dB at these settings) and the 3 ms attack lets
 *  onsets through, so a hot mix peaked at 1.064 offline (browser check of the L2 dev page). */
export const CEILING = 0.98

/** WaveShaper curve over input -1..1: identity inside +-ceiling, flat at +-ceiling outside it. A WaveShaper
 *  holds inputs beyond +-1 at the end values, so no input can leave +-ceiling. */
export function ceilingCurve(ceiling: number = CEILING, points = 1025): Float32Array<ArrayBuffer> {
  const curve = new Float32Array(points)
  for (let i = 0; i < points; i++) {
    const x = (i / (points - 1)) * 2 - 1
    curve[i] = Math.max(-ceiling, Math.min(ceiling, x))
  }
  return curve
}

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

  // Graph: channel -> master -> limiter -> ceiling -> output -> destination. Native nodes, all on ctx.
  const output = ctx.createGain()
  output.connect(ctx.destination)
  const limiter = ctx.createDynamicsCompressor()
  limiter.threshold.value = LIMITER.threshold
  limiter.knee.value = LIMITER.knee
  limiter.ratio.value = LIMITER.ratio
  limiter.attack.value = LIMITER.attack
  limiter.release.value = LIMITER.release
  const master = ctx.createGain()
  master.connect(limiter)

  const channels = new Map<InstrumentId, GainNode>()
  for (const id of Object.keys(INSTRUMENTS) as PlayableInstrumentId[]) {
    const channel = ctx.createGain()
    channel.connect(master)
    channels.set(id, channel)
  }

  // Built after the channels so the output, limiter, master, channel node order stays as before.
  // oversample 'none': the up/down-sampling filters of '2x'/'4x' can ring past the ceiling again.
  const ceiling = ctx.createWaveShaper()
  ceiling.curve = ceilingCurve()
  ceiling.oversample = 'none'
  limiter.connect(ceiling)
  ceiling.connect(output)

  // One promise per instrument: in flight or ready. A rejected one is evicted so a retry loads again.
  const loads = new Map<InstrumentId, Promise<void>>()
  // Ready sets, kept until dispose; a later failure of another instrument never touches them.
  const sets = new Map<InstrumentId, SampleSet>()
  const at = (time: number) => startAt(time, ctx.currentTime)
  const voices = createVoiceTable(() => ctx.currentTime)
  // Built on the first theremin note, so a rack that never plays it builds no Tone node.
  let theremin: Theremin | null = null
  let thereminId: string | null = null

  function loadOne(id: InstrumentId): Promise<void> {
    const existing = loads.get(id)
    if (existing) return existing
    onStatus?.({ instrument: id, state: 'loading' })
    const pending = loadInstrumentSet(id, ctx).then(
      (set) => {
        sets.set(id, set)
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
    noteOn(e) {
      // A note of an instrument that is not ready, or whose set has no file for the note, stays silent.
      // voices.add() steals the oldest voice past MAX_VOICES (TECH_SPEC 9.2).
      if (e.instrument === 'vocal') return
      const set = sets.get(e.instrument)
      if (e.instrument === 'theremin') {
        const channel = channels.get('theremin')
        if (!set || !channel) return
        theremin ??= createTheremin(ctx, tone, channel)
        // Monophonic: the new note takes the synth over (and glides to it); the old one leaves the table so
        // its later note:off cannot release the new note.
        if (thereminId !== null) voices.remove(thereminId)
        thereminId = e.id
        voices.add(theremin.play(e, at(e.time), noteGain(e.velocity, e.gain)))
        return
      }
      const pick = set && pickSample(INSTRUMENTS[e.instrument], e.note, e.velocity)
      const buffer = pick && set.get(pick.file)
      const channel = channels.get(e.instrument)
      if (!pick || !buffer || !channel) return
      voices.add(
        createSampleVoice(ctx, {
          id: e.id,
          instrument: e.instrument,
          buffer,
          start: at(e.time),
          level: noteGain(e.velocity, e.gain),
          cutoffHz: velocityCutoff(e.velocity),
          cents: pick.cents,
          bendable: pick.bendable,
          releaseS: RELEASE_MS[e.instrument] / 1000,
          destination: channel,
          onEnded: () => voices.remove(e.id),
        }),
      )
    },
    noteOff(e) {
      voices.release(e)
    },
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
    playAudio(buffer, time, gain) {
      // Vocal clips (TASKS L2.4, CONTRACTS InstrumentRack.playAudio): buffer -> gain -> master, from the clamped
      // time. Not a note, so not in the voice table: no note:off, cancel or bend reaches it.
      const source = ctx.createBufferSource()
      source.buffer = buffer
      const level = ctx.createGain()
      level.gain.value = Math.min(1, Math.max(0, gain))
      source.connect(level)
      level.connect(master)
      source.onended = () => {
        source.disconnect()
        level.disconnect()
      }
      source.start(at(time))
    },
    dispose() {
      for (const channel of channels.values()) channel.disconnect()
      master.disconnect()
      limiter.disconnect()
      ceiling.disconnect()
      output.disconnect()
      theremin?.dispose()
      theremin = null
      channels.clear()
      loads.clear()
      sets.clear()
      voices.clear()
    },
  }
}
