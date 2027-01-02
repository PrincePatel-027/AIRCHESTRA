import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { INSTRUMENTS } from '../contracts/instruments'
import type { SoundStatus } from '../contracts/types'
import { FakeContext, FakeOfflineContext } from './fake-audio.test-helper'

const tone = vi.hoisted(() => {
  const state: { global: { rawContext: unknown } } = { global: { rawContext: null } }
  return {
    state,
    getContext: vi.fn(() => state.global),
    OfflineContext: vi.fn(function (this: { rawContext: unknown }, raw: unknown) {
      this.rawContext = raw
    }),
    Context: vi.fn(),
    start: vi.fn(),
  }
})
vi.mock('tone', () => ({
  getContext: tone.getContext,
  OfflineContext: tone.OfflineContext,
  Context: tone.Context,
  start: tone.start,
}))

const loader = vi.hoisted(() => ({
  loadInstrumentSet: vi.fn<(id: string, ctx: unknown) => Promise<void>>(async () => undefined),
}))
vi.mock('./loader', () => loader)

const { buildRack, CEILING, CONTROL_SMOOTH_S, ceilingCurve } = await import('./rack')
const { createInstruments } = await import('./index')

beforeEach(() => {
  vi.stubGlobal('OfflineAudioContext', FakeOfflineContext)
  tone.getContext.mockClear()
  tone.OfflineContext.mockClear()
  loader.loadInstrumentSet.mockReset()
  loader.loadInstrumentSet.mockResolvedValue(undefined)
})
afterEach(() => {
  vi.unstubAllGlobals()
})

describe('createInstruments: context', () => {
  it('uses the global Tone context when its rawContext is ctx (live, or inside Tone.Offline)', async () => {
    const ctx = new FakeContext()
    tone.state.global = { rawContext: ctx }
    const rack = await buildRack(ctx.asAudio())
    expect(rack.tone).toBe(tone.state.global)
    expect(rack.context).toBe(ctx)
    expect(tone.OfflineContext).not.toHaveBeenCalled()
    expect(tone.Context).not.toHaveBeenCalled()
    expect(tone.start).not.toHaveBeenCalled()
  })

  it('wraps a plain OfflineAudioContext with new Tone.OfflineContext(ctx) when the global differs', async () => {
    tone.state.global = { rawContext: new FakeContext() }
    const offline = new FakeOfflineContext()
    const rack = await createInstruments(offline.asAudio())
    expect(tone.OfflineContext).toHaveBeenCalledTimes(1)
    expect(tone.OfflineContext).toHaveBeenCalledWith(offline)
    expect(rack.context).toBe(offline)
    expect((rack as unknown as { tone: { rawContext: unknown } }).tone.rawContext).toBe(offline)
    expect(tone.Context).not.toHaveBeenCalled()
    expect(tone.start).not.toHaveBeenCalled()
  })

  it('refuses a live context Tone was not set to, instead of creating a new Tone.Context', async () => {
    tone.state.global = { rawContext: new FakeContext() }
    await expect(buildRack(new FakeContext().asAudio())).rejects.toThrow(/Tone.setContext/)
    expect(tone.Context).not.toHaveBeenCalled()
  })

  it.each([
    ['live', () => new FakeContext()],
    ['offline', () => new FakeOfflineContext()],
  ])(
    'builds every node on the given %s ctx: channels -> master -> limiter -> output -> destination',
    async (_, make) => {
      const ctx = make()
      tone.state.global = { rawContext: ctx instanceof FakeOfflineContext ? null : ctx }
      const other = new FakeContext()
      const rack = await buildRack(ctx.asAudio())

      expect(other.nodes).toHaveLength(0)
      expect(ctx.nodes.every((n) => n.owner === ctx)).toBe(true)
      const playable = Object.keys(INSTRUMENTS).length
      expect(ctx.nodes.filter((n) => n.kind === 'gain')).toHaveLength(playable + 2)
      const [output, limiter, master, ...rest] = ctx.nodes
      const channels = rest.slice(0, playable)
      const [ceiling] = ctx.of('shaper')
      expect(rack.output).toBe(output)
      expect(output.connect).toHaveBeenCalledWith(ctx.destination)
      expect(limiter.kind).toBe('compressor')
      expect(limiter.connect).toHaveBeenCalledTimes(1)
      expect(limiter.connect).toHaveBeenCalledWith(ceiling)
      expect(ceiling.connect).toHaveBeenCalledTimes(1)
      expect(ceiling.connect).toHaveBeenCalledWith(output)
      expect(ceiling.oversample).toBe('none')
      expect(ceiling.curve).toEqual(ceilingCurve())
      // TECH_SPEC 9.2: threshold -3 dB, knee 0, ratio 20, attack 3 ms, release 250 ms (literal, not LIMITER).
      expect(limiter.threshold.value).toBe(-3)
      expect(limiter.knee.value).toBe(0)
      expect(limiter.ratio.value).toBe(20)
      expect(limiter.attack.value).toBe(0.003)
      expect(limiter.release.value).toBe(0.25)
      expect(master.connect).toHaveBeenCalledWith(limiter)
      for (const channel of channels) expect(channel.connect).toHaveBeenCalledWith(master)
    },
  )
})

/** What a WaveShaperNode does with one input sample (Web Audio spec): inputs beyond -1..1 take the end values,
 *  inputs between curve points are linearly interpolated. */
function shape(curve: Float32Array, x: number): number {
  const v = ((curve.length - 1) * (x + 1)) / 2
  if (v <= 0) return curve[0]
  if (v >= curve.length - 1) return curve[curve.length - 1]
  const k = Math.floor(v)
  return curve[k] + (curve[k + 1] - curve[k]) * (v - k)
}

describe('output ceiling after the limiter', () => {
  it('holds every input, including the 1.064 the dev page rendered, at or below CEILING <= 1.0', () => {
    const curve = ceilingCurve()
    expect(CEILING).toBeLessThanOrEqual(1)
    for (const x of [1.064, 1.5, 4, 100, 0.99, -0.99, -1.064, -4]) {
      expect(Math.abs(shape(curve, x))).toBeLessThanOrEqual(CEILING + 1e-6)
    }
    expect(shape(curve, 1.064)).toBeCloseTo(CEILING, 6)
    expect(shape(curve, -1.064)).toBeCloseTo(-CEILING, 6)
  })

  it('passes a signal below the ceiling through unchanged', () => {
    const curve = ceilingCurve()
    for (const x of [0, 0.001, -0.25, 0.5, -0.9, 0.97]) expect(shape(curve, x)).toBeCloseTo(x, 6)
  })
})

describe('rack behaviour', () => {
  async function liveRack(onStatus?: (s: SoundStatus) => void) {
    const ctx = new FakeContext()
    tone.state.global = { rawContext: ctx }
    const rack = await buildRack(ctx.asAudio(), { onStatus })
    return { ctx, rack }
  }

  it('control volume moves only that instrument channel, clamped in value and time', async () => {
    const { ctx, rack } = await liveRack()
    ctx.currentTime = 5
    const channels = ctx.nodes.slice(3)
    const ids = Object.keys(INSTRUMENTS)
    rack.control({ instrument: 'keys', param: 'volume', value: 1.5, time: 2 })
    const keys = channels[ids.indexOf('keys')]
    expect(keys.gain.setTargetAtTime).toHaveBeenCalledWith(1, 5, CONTROL_SMOOTH_S)
    rack.control({ instrument: 'keys', param: 'volume', value: 0.4, time: 7 })
    expect(keys.gain.setTargetAtTime).toHaveBeenLastCalledWith(0.4, 7, CONTROL_SMOOTH_S)
    const others = channels.filter((c) => c !== keys)
    for (const c of others) expect(c.gain.setTargetAtTime).not.toHaveBeenCalled()
  })

  it('cancel, bend and noteOff of an unknown note do nothing and build no node', async () => {
    const { ctx, rack } = await liveRack()
    const before = ctx.nodes.length
    expect(() => rack.cancel({ id: 'nope', time: 0 })).not.toThrow()
    expect(() =>
      rack.bend({ instrument: 'sitar', noteId: 'nope', semitones: 1, time: 0 }),
    ).not.toThrow()
    expect(() => rack.noteOff({ id: 'nope', time: 0 })).not.toThrow()
    expect(ctx.nodes).toHaveLength(before)
  })

  it('load reports loading then ready, and a repeat is cheap', async () => {
    const statuses: SoundStatus[] = []
    const { rack } = await liveRack((s) => statuses.push(s))
    await rack.load(['tabla'])
    await rack.load(['tabla'])
    expect(loader.loadInstrumentSet).toHaveBeenCalledTimes(1)
    expect(statuses).toEqual([
      { instrument: 'tabla', state: 'loading' },
      { instrument: 'tabla', state: 'ready' },
    ])
  })

  it('a failed instrument does not stop another loading, and its retry loads again', async () => {
    const statuses: SoundStatus[] = []
    const { rack } = await liveRack((s) => statuses.push(s))
    loader.loadInstrumentSet.mockImplementation(async (id: string) => {
      if (id === 'keys') throw new Error('decode failed')
    })
    await expect(rack.load(['keys', 'tabla'])).rejects.toThrow('decode failed')
    expect(statuses).toContainEqual({ instrument: 'tabla', state: 'ready' })
    expect(statuses).toContainEqual({ instrument: 'keys', state: 'error', error: 'decode failed' })

    loader.loadInstrumentSet.mockResolvedValue(undefined)
    await rack.load(['keys', 'tabla'])
    expect(statuses.at(-1)).toEqual({ instrument: 'keys', state: 'ready' })
    // tabla stayed ready: loaded once; keys twice.
    expect(loader.loadInstrumentSet.mock.calls.map((c) => c[0])).toEqual(['keys', 'tabla', 'keys'])
  })

  it('a rack built without onStatus (offline) emits nothing and still loads', async () => {
    const offline = new FakeOfflineContext()
    tone.state.global = { rawContext: null }
    const rack = await createInstruments(offline.asAudio())
    await expect(rack.load(['drumkit'])).resolves.toBeUndefined()
    expect(loader.loadInstrumentSet).toHaveBeenCalledWith('drumkit', offline)
  })

  it('dispose disconnects the graph', async () => {
    const { ctx, rack } = await liveRack()
    rack.dispose()
    for (const n of ctx.nodes) expect(n.disconnect).toHaveBeenCalled()
  })
})
