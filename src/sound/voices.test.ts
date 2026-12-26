import { describe, expect, it, vi } from 'vitest'
import { INSTRUMENTS } from '../contracts/instruments'
import { FakeContext } from './fake-audio.test-helper'
import { VEL_GAIN_FLOOR, noteGain } from './schedule'
import {
  VEL_LP_MAX_HZ,
  VEL_LP_MIN_HZ,
  VOICE_KIND,
  createSampleVoice,
  pickSample,
  velocityCutoff,
  velocityLayer,
} from './voices'

const grid = Array.from({ length: 101 }, (_, i) => i / 100)

describe('velocityLayer (INSTRUMENTS.md section 2)', () => {
  it('tabla and keys [0.5]: 2 layers, the threshold itself is the upper layer', () => {
    for (const id of ['tabla', 'keys'] as const) {
      const t = INSTRUMENTS[id].velocityLayers
      expect([0, 0.49, 0.5, 1].map((v) => velocityLayer(v, t))).toEqual([1, 1, 2, 2])
    }
  })

  it('drumkit [0.35, 0.7]: 3 layers', () => {
    const t = INSTRUMENTS.drumkit.velocityLayers
    expect([0, 0.34, 0.35, 0.69, 0.7, 1].map((v) => velocityLayer(v, t))).toEqual([
      1, 1, 2, 2, 3, 3,
    ])
  })

  it('guitar and sitar []: one layer', () => {
    for (const id of ['guitar', 'sitar'] as const) {
      expect(grid.every((v) => velocityLayer(v, INSTRUMENTS[id].velocityLayers) === 1)).toBe(true)
    }
  })
})

describe('velocity curves (TECH_SPEC 9.2)', () => {
  it('gain runs VEL_GAIN_FLOOR at 0 to 1 at 1 and never falls', () => {
    expect(noteGain(0)).toBeCloseTo(VEL_GAIN_FLOOR)
    expect(noteGain(1)).toBeCloseTo(1)
    const g = grid.map((v) => noteGain(v))
    for (let i = 1; i < g.length; i++) expect(g[i]).toBeGreaterThan(g[i - 1])
  })

  it('lowpass runs VEL_LP_MIN_HZ at 0 to VEL_LP_MAX_HZ at 1, exponentially, clamped outside 0-1', () => {
    expect(velocityCutoff(0)).toBeCloseTo(VEL_LP_MIN_HZ)
    expect(velocityCutoff(1)).toBeCloseTo(VEL_LP_MAX_HZ)
    expect(velocityCutoff(0.5)).toBeCloseTo(Math.sqrt(VEL_LP_MIN_HZ * VEL_LP_MAX_HZ))
    expect(velocityCutoff(-1)).toBeCloseTo(VEL_LP_MIN_HZ)
    expect(velocityCutoff(2)).toBeCloseTo(VEL_LP_MAX_HZ)
    const c = grid.map(velocityCutoff)
    for (let i = 1; i < c.length; i++) expect(c[i]).toBeGreaterThan(c[i - 1])
  })
})

describe('VOICE_KIND (TASKS L2.4)', () => {
  it('registers every playable instrument; pads are exactly the sets with fixed notes', () => {
    expect(Object.keys(VOICE_KIND).sort()).toEqual(Object.keys(INSTRUMENTS).sort())
    for (const def of Object.values(INSTRUMENTS)) {
      const fixed = def.lines.some((l) => l.note !== undefined)
      expect(VOICE_KIND[def.id] === 'pad', def.id).toBe(fixed)
      expect(VOICE_KIND[def.id] === 'synth', def.id).toBe(def.samples.length === 0)
    }
  })

  it('a pad set never falls through to the nearest-file path, a sampler set never to the pad path', () => {
    // A def with both kinds of file names: only its own kind's rule may pick.
    const mixed = {
      ...INSTRUMENTS.drumkit,
      samples: [...INSTRUMENTS.drumkit.samples, '037_v1.wav'],
    }
    expect(pickSample(mixed, 37, 0.1)).toBeNull()
    const keysWithPad = {
      ...INSTRUMENTS.keys,
      lines: [...INSTRUMENTS.keys.lines, { id: 'x', label: 'x', x0: 0, x1: 0, y: 0, note: 51 }],
      samples: [...INSTRUMENTS.keys.samples, 'x_v1.wav'],
    }
    expect(pickSample(keysWithPad, 51, 0.1)?.file).toBe('051_v1.wav')
  })
})

describe('pickSample (INSTRUMENTS.md sections 4 and 6)', () => {
  it('pads play the pad file of the layer at their own pitch, and never bend', () => {
    expect(pickSample(INSTRUMENTS.tabla, 60, 0.2)).toEqual({
      file: 'na_v1.wav',
      cents: 0,
      bendable: false,
    })
    expect(pickSample(INSTRUMENTS.tabla, 60, 0.9)?.file).toBe('na_v2.wav')
    expect(pickSample(INSTRUMENTS.tabla, 65, 0.9)?.file).toBe('dha_v2.wav') // extraNotes
    expect(pickSample(INSTRUMENTS.drumkit, 36, 0.8)?.file).toBe('kick_v3.wav')
    expect(pickSample(INSTRUMENTS.drumkit, 42, 0.4)?.file).toBe('hat_closed_v2.wav')
  })

  it('a note no pad or file has is null', () => {
    expect(pickSample(INSTRUMENTS.drumkit, 37, 1)).toBeNull()
    expect(pickSample(INSTRUMENTS.theremin, 60, 1)).toBeNull()
  })

  it('pitched sets play the nearest sampled note of the layer, detuned by 100 * (note - root)', () => {
    expect(pickSample(INSTRUMENTS.keys, 48, 0.2)).toEqual({
      file: '048_v1.wav',
      cents: 0,
      bendable: true,
    })
    expect(pickSample(INSTRUMENTS.keys, 49, 0.2)).toEqual({
      file: '048_v1.wav',
      cents: 100,
      bendable: true,
    })
    expect(pickSample(INSTRUMENTS.keys, 50, 0.8)).toEqual({
      file: '051_v2.wav',
      cents: -100,
      bendable: true,
    })
    expect(pickSample(INSTRUMENTS.keys, 100, 0.8)).toEqual({
      file: '096_v2.wav',
      cents: 400,
      bendable: true,
    })
    expect(pickSample(INSTRUMENTS.sitar, 84, 0.5)).toEqual({
      file: '084_v1.wav',
      cents: 0,
      bendable: true,
    })
    expect(pickSample(INSTRUMENTS.guitar, 41, 1)).toEqual({
      file: '040_v1.wav',
      cents: 100,
      bendable: true,
    })
  })
})

describe('createSampleVoice (TECH_SPEC 9.2 voices.ts)', () => {
  function build(bendable: boolean) {
    const ctx = new FakeContext()
    const destination = ctx.createGain()
    const buffer = {} as AudioBuffer
    const onEnded = vi.fn()
    const voice = createSampleVoice(ctx.asAudio(), {
      id: 'n1',
      instrument: 'sitar',
      buffer,
      start: 2,
      level: 0.4,
      cutoffHz: 1200,
      cents: -300,
      bendable,
      releaseS: 0.25,
      destination: destination as unknown as AudioNode,
      onEnded,
    })
    const [source] = ctx.of('source')
    const [filter] = ctx.of('filter')
    const gain = ctx.of('gain')[1]
    return { ctx, destination, buffer, onEnded, voice, source, filter, gain }
  }

  it('builds source -> lowpass -> gain -> channel on ctx, with its own pitch, cutoff and level', () => {
    const { ctx, destination, buffer, voice, source, filter, gain } = build(true)
    expect(ctx.nodes).toHaveLength(4)
    expect(source.buffer).toBe(buffer)
    expect(source.detune.value).toBe(-300)
    expect(source.connect).toHaveBeenCalledWith(filter)
    expect(filter.type).toBe('lowpass')
    expect(filter.frequency.value).toBe(1200)
    expect(filter.connect).toHaveBeenCalledWith(gain)
    expect(gain.gain.value).toBe(0.4)
    expect(gain.connect).toHaveBeenCalledWith(destination)
    expect(source.start).toHaveBeenCalledWith(2)
    expect(voice.gain).toBe(gain.gain)
    expect(voice.detune).toBe(source.detune)
    expect(voice.cents).toBe(-300)
    expect(voice.releaseS).toBe(0.25)
    voice.stop(3)
    expect(source.stop).toHaveBeenCalledWith(3)
  })

  it('a pad voice exposes no detune, so a bend cannot reach it', () => {
    expect(build(false).voice.detune).toBeUndefined()
  })

  it('on ended, disconnects its nodes and tells the rack', () => {
    const { onEnded, source, filter, gain } = build(true)
    expect(onEnded).not.toHaveBeenCalled()
    source.onended?.()
    for (const n of [source, filter, gain]) expect(n.disconnect).toHaveBeenCalled()
    expect(onEnded).toHaveBeenCalledTimes(1)
  })
})
