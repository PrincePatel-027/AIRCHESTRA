import { expect, it } from 'vitest'
import type { Channel } from './mix'
import { tape, type Marker, type Take } from './tape'

const frames = 4096
const unity: Channel = { name: 'Drum', volume: 1, muted: false, solo: false }
function fixture(...signals: number[]) {
  const echoed: number[] = []
  const layer = (value: number, id: number): Take => {
    const at = { x: 0.5, y: 0.5 }
    const hit: Marker = {
      pad: { id, center: at, radius: 0.1, sound: 'kick' },
      speed: 0.4,
      rim: false,
      at,
    }
    return {
      samples: new Float32Array(frames).fill(value),
      markers: new Map([[12, [hit]]]),
      count: 1,
    }
  }
  const t = tape(1000, (m) => {
    if ('pad' in m) echoed.push(m.pad.id)
  })
  t.restore(signals.map(layer), [])
  const adjust = (i: number, patch: Partial<Channel>) =>
    t.command({ adjust: i, mix: { ...unity, ...patch } }, 0)
  const play = () => t.command({ command: 'pause' }, 0)
  const run = (n = frames) => {
    const out = new Float32Array(n)
    t.render(undefined, out)
    return out
  }
  return { t, echoed, adjust, play, run }
}

it('only plays, meters and echoes audible takes, including grouped solos', () => {
  const { t, run, adjust, echoed, play } = fixture(0.25, 0.5, 0.8)
  adjust(0, { volume: 0.5, solo: true })
  adjust(1, { solo: true })
  play()
  const gain = 0.88 / Math.sqrt(3)
  expect(run()[15]).toBeCloseTo(0.625 * gain)
  expect(t.status(true).meters).toEqual([0.125, 0.5, 0])
  expect(t.status().meters).toEqual([0, 0, 0])
  expect(echoed).toEqual([0, 1])
  adjust(1, { muted: true })
  expect(run()[15]).toBeCloseTo(0.125 * gain)
  expect(echoed).toEqual([0, 1, 0])
  adjust(0, { volume: 0 })
  expect(run()[15]).toBeCloseTo(0.8 * gain)
  expect(echoed).toEqual([0, 1, 0, 2])
})

it('ramps quickly from the current level, even when a fader reverses mid-ramp', () => {
  const { run, adjust, play } = fixture(0.5)
  play()
  const full = run(28)[20]
  adjust(0, { muted: true })
  const half = run(2)
  expect(half[0]).toBeCloseTo(0.75 * full)
  expect(half[1]).toBeCloseTo(0.5 * full)
  adjust(0, {})
  const up = run(4)
  expect(up[0]).toBeGreaterThan(half[1])
  expect(up[0]).toBeLessThan(full)
  expect(up[3]).toEqual(full)
  adjust(0, { volume: 0 })
  expect(
    run(8)
      .slice(3)
      .every((v) => v === 0),
  ).toBe(true)
})
it('removes a middle take without moving the playhead or losing other settings', () => {
  const { t, run, play, adjust } = fixture(0.1, 0.4, 0.8)
  adjust(2, { volume: 0.25 })
  play()
  run(83)
  t.command({ remove: 1 }, 0)
  expect(t.status()).toMatchObject({ cursor: 83, layers: 2, mode: 'playing' })
  expect(run(20)[14]).toBeCloseTo((0.3 * 0.88) / Math.sqrt(2))
  play()
  t.command({ remove: 0 }, 0)
  expect(t.status()).toMatchObject({ cursor: 103, layers: 1, mode: 'paused' })
  play()
  expect(run(20)[12]).toBeCloseTo(0.2 * 0.88)
  t.command({ remove: 0 }, 0)
  expect(t.status()).toMatchObject({ cursor: 0, layers: 0, mode: 'idle', meters: [] })
})
it('freezes all mixer gains and membership when the WAV download starts', () => {
  const { t, adjust, run, play } = fixture(0.5, 0.25, 0.15)
  adjust(0, { muted: true })
  adjust(1, { volume: 0.4 })
  play()
  const original = run()
  const copy = new Float32Array(frames)
  const advance = t.mixdown(copy)!
  expect(advance()).toBe(false)
  adjust(0, { solo: true })
  t.command({ remove: 1 }, 0)
  expect(advance()).toBe(true)
  expect(copy[15]).toBeCloseTo((0.25 * 0.88) / Math.sqrt(3))
  expect(copy.slice(5)).toEqual(original.slice(5))
})
it('protects an ongoing recording from deletion and captures live input independently', () => {
  const { t, adjust, play } = fixture(0.5)
  play()
  t.command({ command: 'record' }, 0)
  t.command({ remove: 0 }, 0)
  adjust(0, { muted: true })
  t.render(new Float32Array(frames).fill(0.35), new Float32Array(frames))
  expect(t.status()).toMatchObject({ layers: 2, mode: 'playing' })
  const output = new Float32Array(frames)
  t.render(undefined, output)
  expect(output[16]).toBeCloseTo((0.35 * 0.88) / Math.sqrt(2))
})
