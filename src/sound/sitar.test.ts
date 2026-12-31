// sitar (TASKS L2.4, INSTRUMENTS.md 4.5): nearest sampled note every 3 semitones from 48 to 84, one layer;
// each note bent by its own note:bend (meend).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { INSTRUMENTS } from '../contracts/instruments'
import { FakeContext, fakeFetch, type FakeBuffer } from './fake-audio.test-helper'

const live = vi.hoisted(() => ({ ctx: null as unknown }))
vi.mock('tone', () => ({ getContext: () => ({ rawContext: live.ctx }) }))

const { resetBufferCache, sampleUrl } = await import('./buffers')
const { buildRack } = await import('./rack')
const { BEND_SMOOTH_S } = await import('./schedule')
const { pickSample } = await import('./voices')

const sitar = INSTRUMENTS.sitar
const pad3 = (n: number) => String(n).padStart(3, '0')
const rootOf = (m: number) => Math.min(84, Math.max(48, 48 + 3 * Math.round((m - 48) / 3)))

describe('sitar note -> file (INSTRUMENTS.md 4.5)', () => {
  it('every note 48-83 plays the nearest file, one layer at any velocity, within a semitone', () => {
    for (let m = 48; m <= 83; m++) {
      const root = rootOf(m)
      for (const v of [0, 0.5, 1]) {
        expect(pickSample(sitar, m, v)).toEqual({
          file: `${pad3(root)}_v1.wav`,
          cents: 100 * (m - root),
          bendable: true,
        })
      }
    }
  })

  it('the 13 sampled notes reach all 13 listed files exactly once', () => {
    const picked = Array.from({ length: 13 }, (_, i) => pickSample(sitar, 48 + 3 * i, 1)?.file)
    expect(picked.sort()).toEqual([...sitar.samples].sort())
  })
})

describe('sitar meend on the rack', () => {
  beforeEach(() => {
    resetBufferCache()
    vi.stubGlobal('fetch', fakeFetch().fn)
  })
  afterEach(() => vi.unstubAllGlobals())

  async function twoNotes() {
    const ctx = new FakeContext()
    live.ctx = ctx
    const rack = await buildRack(ctx.asAudio())
    await rack.load(['sitar'])
    // A loop note still ringing while a live pluck starts: two sitar voices at once.
    rack.noteOn({ id: 'loop', instrument: 'sitar', note: 55, velocity: 1, time: 1, source: 'loop' })
    rack.noteOn({
      id: 'live',
      instrument: 'sitar',
      note: 59,
      velocity: 1,
      time: 1,
      source: 'gesture',
    })
    const [loop, pluck] = ctx.of('source')
    return { rack, loop, pluck }
  }

  it('a bend with the note id moves only that note, on top of the detune that reaches it', async () => {
    const { rack, loop, pluck } = await twoNotes()
    expect((pluck.buffer as FakeBuffer).name).toBe(sampleUrl('sitar', '060_v1.wav'))
    expect(pluck.detune.value).toBe(-100)
    rack.bend({ instrument: 'sitar', noteId: 'live', semitones: 0.75, time: 1.2 })
    rack.bend({ instrument: 'sitar', noteId: 'live', semitones: 1.5, time: 1.25 })
    expect(pluck.detune.setTargetAtTime.mock.calls).toEqual([
      [-100 + 75, 1.2, BEND_SMOOTH_S],
      [-100 + 150, 1.25, BEND_SMOOTH_S],
    ])
    expect(loop.detune.setTargetAtTime).not.toHaveBeenCalled()
    rack.dispose()
  })

  it('a bend after the note ended, or for another note id, moves nothing', async () => {
    const { rack, loop, pluck } = await twoNotes()
    pluck.onended?.()
    rack.bend({ instrument: 'sitar', noteId: 'live', semitones: 1, time: 2 })
    rack.bend({ instrument: 'sitar', noteId: 'gone', semitones: 1, time: 2 })
    expect(pluck.detune.setTargetAtTime).not.toHaveBeenCalled()
    expect(loop.detune.setTargetAtTime).not.toHaveBeenCalled()
    rack.dispose()
  })
})
