// keys (TASKS L2.4, INSTRUMENTS.md 4.3): nearest sampled note every 3 semitones from 48 to 96, two layers.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_KEY, DEFAULT_SCALE } from '../contracts/constants'
import { INSTRUMENTS, degreeToMidi } from '../contracts/instruments'
import { FakeContext, fakeFetch, type FakeBuffer } from './fake-audio.test-helper'

const live = vi.hoisted(() => ({ ctx: null as unknown }))
vi.mock('tone', () => ({ getContext: () => ({ rawContext: live.ctx }) }))

const { resetBufferCache, sampleUrl } = await import('./buffers')
const { buildRack } = await import('./rack')
const { pickSample } = await import('./voices')

const keys = INSTRUMENTS.keys
const pad3 = (n: number) => String(n).padStart(3, '0')
/** The sampled note nearest `m` on the 48, 51, ... 96 grid (spacing 3, so never a tie). */
const rootOf = (m: number) => Math.min(96, Math.max(48, 48 + 3 * Math.round((m - 48) / 3)))

describe('keys note -> file (INSTRUMENTS.md 4.3)', () => {
  it('every note 48-96 plays the nearest file of its layer, detuned by at most one semitone', () => {
    for (let m = 48; m <= 96; m++) {
      const root = rootOf(m)
      expect(pickSample(keys, m, 0.49)).toEqual({
        file: `${pad3(root)}_v1.wav`,
        cents: 100 * (m - root),
        bendable: true,
      })
      expect(pickSample(keys, m, 0.5)?.file).toBe(`${pad3(root)}_v2.wav`)
      expect(Math.abs(100 * (m - root))).toBeLessThanOrEqual(100)
    }
  })

  it('the 17 sampled notes and 2 layers reach all 34 listed files exactly once', () => {
    const picked = Array.from({ length: 17 }, (_, i) => 48 + 3 * i).flatMap((m) =>
      [0.1, 0.9].map((v) => pickSample(keys, m, v)?.file),
    )
    expect(picked.sort()).toEqual([...keys.samples].sort())
  })

  it('pad degrees 0-14 of the default key sound degreeToMidi through the nearest file', () => {
    for (let k = 0; k < 15; k++) {
      const m = degreeToMidi(DEFAULT_KEY, DEFAULT_SCALE, k)
      expect(pickSample(keys, m, 0.8)?.cents).toBe(100 * (m - rootOf(m)))
    }
  })
})

describe('keys on the rack', () => {
  beforeEach(() => {
    resetBufferCache()
    vi.stubGlobal('fetch', fakeFetch().fn)
  })
  afterEach(() => vi.unstubAllGlobals())

  it('E4 (64) plays 063_v2.wav detuned +100 cents; soft and hard layers differ', async () => {
    const ctx = new FakeContext()
    live.ctx = ctx
    const rack = await buildRack(ctx.asAudio())
    await rack.load(['keys'])
    rack.noteOn({
      id: 'h',
      instrument: 'keys',
      note: 64,
      velocity: 0.9,
      time: 1,
      source: 'keyboard',
    })
    rack.noteOn({
      id: 's',
      instrument: 'keys',
      note: 64,
      velocity: 0.2,
      time: 1,
      source: 'keyboard',
    })
    const [hard, soft] = ctx.of('source')
    expect((hard.buffer as FakeBuffer).name).toBe(sampleUrl('keys', '063_v2.wav'))
    expect((soft.buffer as FakeBuffer).name).toBe(sampleUrl('keys', '063_v1.wav'))
    expect(hard.detune.value).toBe(100)
    rack.dispose()
  })
})
