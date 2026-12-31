// guitar (TASKS L2.4, INSTRUMENTS.md 4.4): nearest sampled note every 3 semitones from 40 to 76, one layer.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { INSTRUMENTS } from '../contracts/instruments'
import { FakeContext, fakeFetch, type FakeBuffer } from './fake-audio.test-helper'

const live = vi.hoisted(() => ({ ctx: null as unknown }))
vi.mock('tone', () => ({ getContext: () => ({ rawContext: live.ctx }) }))

const { resetBufferCache, sampleUrl } = await import('./buffers')
const { buildRack } = await import('./rack')
const { pickSample } = await import('./voices')

const guitar = INSTRUMENTS.guitar
const pad3 = (n: number) => String(n).padStart(3, '0')
const rootOf = (m: number) => Math.min(76, Math.max(40, 40 + 3 * Math.round((m - 40) / 3)))

describe('guitar note -> file (INSTRUMENTS.md 4.4)', () => {
  it('every voicing note 40-71 plays the nearest file, one layer at any velocity, within a semitone', () => {
    for (let m = 40; m <= 71; m++) {
      const root = rootOf(m)
      for (const v of [0, 0.35, 0.5, 0.7, 1]) {
        expect(pickSample(guitar, m, v)).toEqual({
          file: `${pad3(root)}_v1.wav`,
          cents: 100 * (m - root),
          bendable: true,
        })
      }
      expect(Math.abs(m - root)).toBeLessThanOrEqual(1)
    }
  })

  it('the 13 sampled notes reach all 13 listed files exactly once', () => {
    const picked = Array.from({ length: 13 }, (_, i) => pickSample(guitar, 40 + 3 * i, 1)?.file)
    expect(picked.sort()).toEqual([...guitar.samples].sort())
  })
})

describe('guitar on the rack', () => {
  beforeEach(() => {
    resetBufferCache()
    vi.stubGlobal('fetch', fakeFetch().fn)
  })
  afterEach(() => vi.unstubAllGlobals())

  it('a C major chord-1 strum (48 52 55 60 64 67) plays one voice per string at its own crossing time', async () => {
    const ctx = new FakeContext()
    live.ctx = ctx
    const rack = await buildRack(ctx.asAudio())
    await rack.load(['guitar'])
    const chord = [48, 52, 55, 60, 64, 67]
    chord.forEach((m, i) =>
      rack.noteOn({
        id: `s${6 - i}`,
        instrument: 'guitar',
        note: m,
        velocity: 0.7,
        time: 1 + i * 0.01,
        source: 'gesture',
      }),
    )
    const sources = ctx.of('source')
    expect(sources.map((s) => (s.buffer as FakeBuffer).name)).toEqual(
      ['049', '052', '055', '061', '064', '067'].map((r) => sampleUrl('guitar', `${r}_v1.wav`)),
    )
    expect(sources.map((s) => s.detune.value)).toEqual([-100, 0, 0, -100, 0, 0])
    expect(sources.map((s) => s.start.mock.calls[0][0])).toEqual(chord.map((_, i) => 1 + i * 0.01))
    rack.dispose()
  })
})
