// drumkit (TASKS L2.4, INSTRUMENTS.md 4.2): exact note per pad, three layers, no repitching.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { INSTRUMENTS } from '../contracts/instruments'
import { FakeContext, fakeFetch, type FakeBuffer } from './fake-audio.test-helper'

const live = vi.hoisted(() => ({ ctx: null as unknown }))
vi.mock('tone', () => ({ getContext: () => ({ rawContext: live.ctx }) }))

const { resetBufferCache, sampleUrl } = await import('./buffers')
const { buildRack } = await import('./rack')
const { pickSample } = await import('./voices')

const drumkit = INSTRUMENTS.drumkit
// INSTRUMENTS.md 4.2, General MIDI notes.
const PADS = {
  crash: 49,
  hat_open: 46,
  hat_closed: 42,
  snare: 38,
  kick: 36,
  tom_high: 48,
  tom_mid: 45,
  tom_floor: 43,
} as const

describe('drumkit note -> file (INSTRUMENTS.md 4.2)', () => {
  it('each GM note plays its own pad: v1 below 0.35, v2 from 0.35, v3 from 0.7, never detuned', () => {
    for (const [id, midi] of Object.entries(PADS)) {
      const at = (v: number) => pickSample(drumkit, midi, v)
      expect(at(0.34)).toEqual({ file: `${id}_v1.wav`, cents: 0, bendable: false })
      expect(at(0.35)).toEqual({ file: `${id}_v2.wav`, cents: 0, bendable: false })
      expect(at(0.69)?.file).toBe(`${id}_v2.wav`)
      expect(at(0.7)).toEqual({ file: `${id}_v3.wav`, cents: 0, bendable: false })
    }
  })

  it('the pads and their layers reach all 24 listed files exactly once', () => {
    const picked = Object.values(PADS).flatMap((m) =>
      [0.1, 0.5, 0.9].map((v) => pickSample(drumkit, m, v)?.file),
    )
    expect(picked).toHaveLength(24)
    expect(picked.sort()).toEqual([...drumkit.samples].sort())
  })

  it('no repitching: a GM note between pads is silent instead of a detuned neighbour', () => {
    for (let m = 30; m <= 60; m++) {
      const pick = pickSample(drumkit, m, 0.8)
      if (Object.values(PADS).includes(m as never)) expect(pick?.cents).toBe(0)
      else expect(pick).toBeNull()
    }
  })
})

describe('drumkit on the rack', () => {
  beforeEach(() => {
    resetBufferCache()
    vi.stubGlobal('fetch', fakeFetch().fn)
  })
  afterEach(() => vi.unstubAllGlobals())

  it('every pad hit plays its own file at playback rate 1 and detune 0, and bends do not reach it', async () => {
    const ctx = new FakeContext()
    live.ctx = ctx
    const rack = await buildRack(ctx.asAudio())
    await rack.load(['drumkit'])
    for (const [id, midi] of Object.entries(PADS))
      rack.noteOn({
        id,
        instrument: 'drumkit',
        note: midi,
        velocity: 1,
        time: 1,
        source: 'keyboard',
      })
    rack.bend({ instrument: 'drumkit', semitones: -3, time: 1.05 })
    const sources = ctx.of('source')
    expect(sources.map((s) => (s.buffer as FakeBuffer).name)).toEqual(
      Object.keys(PADS).map((id) => sampleUrl('drumkit', `${id}_v3.wav`)),
    )
    for (const s of sources) {
      expect(s.detune.value).toBe(0)
      expect(s.playbackRate.value).toBe(1)
      expect(s.detune.setTargetAtTime).not.toHaveBeenCalled()
    }
    rack.dispose()
  })
})
