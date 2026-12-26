// tabla (TASKS L2.4, INSTRUMENTS.md 4.1): every stroke and dha plays its own file per layer, at its own pitch.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { INSTRUMENTS } from '../contracts/instruments'
import type { SoundStatus } from '../contracts/types'
import { FakeContext, fakeFetch, type FakeBuffer } from './fake-audio.test-helper'

const live = vi.hoisted(() => ({ ctx: null as unknown }))
vi.mock('tone', () => ({ getContext: () => ({ rawContext: live.ctx }) }))

const { resetBufferCache, sampleUrl } = await import('./buffers')
const { buildRack } = await import('./rack')
const { pickSample } = await import('./voices')

const tabla = INSTRUMENTS.tabla
// INSTRUMENTS.md 4.1: stroke numbers and the dha extra note.
const STROKES = { na: 60, tin: 61, ta: 62, ge: 63, ke: 64, dha: 65 } as const

describe('tabla note -> file (INSTRUMENTS.md 4.1)', () => {
  it('each stroke and dha plays <id>_v1 below 0.5 and <id>_v2 from 0.5, never detuned', () => {
    for (const [id, midi] of Object.entries(STROKES)) {
      expect(pickSample(tabla, midi, 0.49)).toEqual({
        file: `${id}_v1.wav`,
        cents: 0,
        bendable: false,
      })
      expect(pickSample(tabla, midi, 0.5)).toEqual({
        file: `${id}_v2.wav`,
        cents: 0,
        bendable: false,
      })
    }
  })

  it('the strokes and their layers reach every listed file exactly once', () => {
    const picked = Object.values(STROKES).flatMap((m) =>
      [0.1, 0.9].map((v) => pickSample(tabla, m, v)?.file),
    )
    expect(picked.sort()).toEqual([...tabla.samples].sort())
  })

  it('a note that is not a stroke is silent, not the nearest stroke', () => {
    for (const m of [59, 66, 72]) expect(pickSample(tabla, m, 1)).toBeNull()
  })
})

describe('tabla on the rack', () => {
  let net: ReturnType<typeof fakeFetch>
  beforeEach(() => {
    resetBufferCache()
    net = fakeFetch()
    vi.stubGlobal('fetch', net.fn)
  })
  afterEach(() => vi.unstubAllGlobals())

  async function rack() {
    const ctx = new FakeContext()
    live.ctx = ctx
    const statuses: SoundStatus[] = []
    const r = await buildRack(ctx.asAudio(), { onStatus: (s) => statuses.push(s) })
    return { ctx, r, statuses }
  }

  it('ge played hard sounds ge_v2.wav and a bend leaves its pitch alone', async () => {
    const { ctx, r } = await rack()
    await r.load(['tabla'])
    r.noteOn({ id: 'g', instrument: 'tabla', note: 63, velocity: 0.9, time: 1, source: 'keyboard' })
    r.bend({ instrument: 'tabla', semitones: 2, time: 1.1 })
    r.bend({ instrument: 'tabla', noteId: 'g', semitones: 2, time: 1.1 })
    const [source] = ctx.of('source')
    expect((source.buffer as FakeBuffer).name).toBe(sampleUrl('tabla', 'ge_v2.wav'))
    expect(source.detune.value).toBe(0)
    expect(source.detune.setTargetAtTime).not.toHaveBeenCalled()
    r.dispose()
  })

  it('a missing file gives sound:status error and later notes stay silent, without throwing', async () => {
    const { ctx, r, statuses } = await rack()
    net.failing.add(sampleUrl('tabla', 'dha_v2.wav'))
    await expect(r.load(['tabla'])).rejects.toThrow(/sample not found: .*dha_v2\.wav \(HTTP 404\)/)
    expect(statuses.at(-1)).toMatchObject({ instrument: 'tabla', state: 'error' })
    expect(() =>
      r.noteOn({ id: 'd', instrument: 'tabla', note: 65, velocity: 1, time: 0, source: 'loop' }),
    ).not.toThrow()
    expect(ctx.of('source')).toHaveLength(0)
    r.dispose()
  })
})
