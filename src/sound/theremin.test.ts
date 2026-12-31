// theremin (TASKS L2.4, INSTRUMENTS.md 4.6, TECH_SPEC 9.2): Tone Synth with portamento into a Tone Vibrato,
// driven by note:on/off, note:bend and control volume. Tone is a fake: no real audio.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { GHOST_FADE_MS } from '../contracts/constants'
import { FakeContext, fakeFetch } from './fake-audio.test-helper'

const tone = vi.hoisted(() => {
  const state = { raw: null as unknown, synths: [] as FakeTone[], vibratos: [] as FakeTone[] }
  class FakeTone {
    readonly options: Record<string, unknown>
    readonly connect = vi.fn()
    readonly dispose = vi.fn()
    readonly triggerAttack = vi.fn()
    readonly triggerRelease = vi.fn()
    readonly setNote = vi.fn()
    constructor(options: Record<string, unknown>) {
      this.options = options
    }
  }
  return {
    state,
    getContext: vi.fn(() => ({ rawContext: state.raw })),
    Synth: vi.fn(function (options: Record<string, unknown>) {
      const s = new FakeTone(options)
      state.synths.push(s)
      return s
    }),
    Vibrato: vi.fn(function (options: Record<string, unknown>) {
      const v = new FakeTone(options)
      state.vibratos.push(v)
      return v
    }),
  }
})
vi.mock('tone', () => ({ getContext: tone.getContext, Synth: tone.Synth, Vibrato: tone.Vibrato }))

const { resetBufferCache } = await import('./buffers')
const { buildRack } = await import('./rack')
const { noteGain } = await import('./schedule')
const { RELEASE_MS } = await import('./voices')
const { THEREMIN_PORTAMENTO_S, THEREMIN_VIBRATO_DEPTH, THEREMIN_VIBRATO_HZ, midiToHz } =
  await import('./theremin')

const FADE_S = GHOST_FADE_MS / 1000
let net: ReturnType<typeof fakeFetch>

beforeEach(() => {
  resetBufferCache()
  net = fakeFetch()
  vi.stubGlobal('fetch', net.fn)
  tone.state.synths.length = 0
  tone.state.vibratos.length = 0
  tone.Synth.mockClear()
  tone.Vibrato.mockClear()
})
afterEach(() => vi.unstubAllGlobals())

async function rack() {
  const ctx = new FakeContext()
  tone.state.raw = ctx
  const r = await buildRack(ctx.asAudio())
  await r.load(['theremin'])
  return { ctx, r }
}

const on = (id: string, note: number, time = 1) =>
  ({ id, instrument: 'theremin', note, velocity: 0.8, time, source: 'gesture' }) as const

describe('midiToHz', () => {
  it('A4 69 is 440 Hz and an octave doubles', () => {
    expect(midiToHz(69)).toBe(440)
    expect(midiToHz(81)).toBeCloseTo(880)
    expect(midiToHz(60)).toBeCloseTo(261.6256, 3)
  })
})

describe('theremin on the rack', () => {
  it('loads without fetching (no samples) and builds no Tone node until it plays', async () => {
    await rack()
    expect(net.fn).not.toHaveBeenCalled()
    expect(tone.Synth).not.toHaveBeenCalled()
    expect(tone.Vibrato).not.toHaveBeenCalled()
  })

  it('builds one Synth with portamento into one Vibrato on the rack Tone context, into a voice gain', async () => {
    const { ctx, r } = await rack()
    const base = ctx.nodes.length
    r.noteOn(on('a', 60))
    r.noteOff({ id: 'a', time: 2 })
    r.noteOn(on('b', 62, 3))
    expect(tone.state.synths).toHaveLength(1)
    expect(tone.state.vibratos).toHaveLength(1)
    const [synth] = tone.state.synths
    const [vibrato] = tone.state.vibratos
    expect(synth.options).toMatchObject({
      context: r.tone,
      portamento: THEREMIN_PORTAMENTO_S,
      envelope: { release: RELEASE_MS.theremin / 1000 },
    })
    expect(THEREMIN_PORTAMENTO_S).toBe(0.05)
    expect(vibrato.options).toEqual({
      context: r.tone,
      frequency: THEREMIN_VIBRATO_HZ,
      depth: THEREMIN_VIBRATO_DEPTH,
    })
    expect([THEREMIN_VIBRATO_HZ, THEREMIN_VIBRATO_DEPTH]).toEqual([5.5, 0.1])
    const voiceGain = ctx.nodes[base]
    expect(synth.connect).toHaveBeenCalledWith(vibrato)
    expect(vibrato.connect).toHaveBeenCalledWith(voiceGain)
    expect(voiceGain.connect).toHaveBeenCalledWith(ctx.nodes[3 + 5]) // theremin channel
  })

  it('note:on attacks the base note at the clamped time, with the velocity curve in the voice gain', async () => {
    const { ctx, r } = await rack()
    const base = ctx.nodes.length
    ctx.currentTime = 1.5
    r.noteOn(on('a', 60, 1))
    const [synth] = tone.state.synths
    expect(synth.triggerAttack).toHaveBeenCalledWith(midiToHz(60), 1.5, 1)
    expect(ctx.nodes[base].gain.setValueAtTime).toHaveBeenCalledWith(noteGain(0.8), 1.5)
  })

  it('note:bend glides the frequency to base + semitones through setNote (portamento), unsnapped', async () => {
    const { r } = await rack()
    r.noteOn(on('a', 60))
    r.bend({ instrument: 'theremin', noteId: 'a', semitones: 3.3, time: 1.2 })
    r.bend({ instrument: 'theremin', noteId: 'a', semitones: -12, time: 1.3 })
    const [synth] = tone.state.synths
    expect(synth.setNote.mock.calls).toEqual([
      [midiToHz(63.3), 1.2],
      [midiToHz(48), 1.3],
    ])
  })

  it('note:off fades the voice gain over RELEASE_MS.theremin and releases the synth after it', async () => {
    const { ctx, r } = await rack()
    const base = ctx.nodes.length
    r.noteOn(on('a', 60))
    r.noteOff({ id: 'a', time: 2 })
    const g = ctx.nodes[base].gain
    const end = 2 + RELEASE_MS.theremin / 1000
    expect(g.linearRampToValueAtTime).toHaveBeenCalledWith(0, end)
    expect(tone.state.synths[0].triggerRelease).toHaveBeenCalledWith(end)
  })

  it('a cancel at the start silences the voice gain from the start; a later one fades over GHOST_FADE_MS', async () => {
    const { ctx, r } = await rack()
    const base = ctx.nodes.length
    r.noteOn(on('a', 60, 1))
    r.cancel({ id: 'a', time: 0.9 })
    const g = ctx.nodes[base].gain
    expect(g.setValueAtTime.mock.calls).toEqual([
      [noteGain(0.8), 1],
      [0, 1],
    ])
    expect(g.linearRampToValueAtTime).not.toHaveBeenCalled()
    r.noteOn(on('b', 60, 2))
    r.cancel({ id: 'b', time: 2.2 })
    expect(g.linearRampToValueAtTime).toHaveBeenCalledWith(0, 2.2 + FADE_S)
    expect(tone.state.synths[0].triggerRelease).toHaveBeenLastCalledWith(2.2 + FADE_S)
  })

  it('a new note takes the synth over: the old note:off no longer releases it', async () => {
    const { r } = await rack()
    r.noteOn(on('a', 60, 1))
    r.noteOn(on('b', 64, 1.5))
    r.noteOff({ id: 'a', time: 1.6 })
    const [synth] = tone.state.synths
    expect(synth.triggerAttack.mock.calls.map((c) => c[0])).toEqual([midiToHz(60), midiToHz(64)])
    expect(synth.triggerRelease).not.toHaveBeenCalled()
  })

  it('control volume moves the theremin channel; dispose frees the Tone nodes', async () => {
    const { ctx, r } = await rack()
    r.noteOn(on('a', 60))
    r.control({ instrument: 'theremin', param: 'volume', value: 0.3, time: 1.1 })
    expect(ctx.nodes[3 + 5].gain.setTargetAtTime).toHaveBeenCalledWith(0.3, 1.1, 0.02)
    r.dispose()
    expect(tone.state.synths[0].dispose).toHaveBeenCalled()
    expect(tone.state.vibratos[0].dispose).toHaveBeenCalled()
  })

  it('a theremin note before load is silent and builds nothing', async () => {
    const ctx = new FakeContext()
    tone.state.raw = ctx
    const r = await buildRack(ctx.asAudio())
    r.noteOn(on('a', 60))
    expect(tone.Synth).not.toHaveBeenCalled()
  })
})
