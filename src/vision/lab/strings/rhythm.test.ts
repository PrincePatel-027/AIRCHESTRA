import { expect, it } from 'vitest'
import { SAMPLE_RATE } from '../../../contracts/constants'
import { arrange, beatAt, clicks, defaults, leadIn, period, snap, type Rhythm } from './rhythm'
import { tape, type Marker, type Take } from './tape'

const hit: Marker = {
  wire: { id: 2, a: { x: 0.12, y: 0.14 }, b: { x: 0.83, y: 0.65 }, pitch: 66 },
  at: 0.4,
  speed: 1,
  direction: 1,
  fraction: 0,
}
const sync: Rhythm = { ...defaults, sync: true, bpm: 120, bars: 1 }
const rate = 1000
function setup(r: Rhythm = sync) {
  const cues: Marker[] = []
  const committed: Take[] = []
  const t = tape(
    rate,
    (m) => cues.push(m),
    (take) => committed.push(take),
  )
  const settings = (patch: Partial<Rhythm>) => t.command({ rhythm: { ...r, ...patch } }, 0)
  settings({})
  const run = (n: number, sample = 0) => {
    const out = new Float32Array(n)
    t.render(sample ? new Float32Array(n).fill(sample) : undefined, out)
    return out
  }
  const record = () => t.command({ command: 'record' }, 0)
  const mark = () => t.command({ hit, frame: 0 }, 0)
  function mix() {
    const out = new Float32Array(t.status().length)
    const advance = t.mixdown(out)!
    for (let i = 0; i < out.length; i += 2048) if (advance()) return out
    throw new Error('unfinished mix')
  }
  return { t, settings, run, record, mark, cues, committed, mix }
}

it('derives all beat boundaries from the period, including non-integral tempos', () => {
  for (const bpm of [60, 83, 113, 127, 179, 180])
    for (const bars of [1, 2, 4]) {
      const length = period(SAMPLE_RATE, { ...sync, bpm, bars })
      expect(length).toBe(Math.round((SAMPLE_RATE * 60 * 4 * bars) / bpm))
      expect(leadIn(0, length, bars, true)).toBeCloseTo(length / bars, -1)
      for (let b = 0; b < bars * 4; b++) {
        const start = Math.round((b * length) / (bars * 4))
        expect(beatAt(start, length, bars)).toBe(b)
        expect(beatAt(start - 1, length, bars)).toBe(b - 1)
      }
      for (const cursor of [0, 171, Math.floor(length * 0.48), length - 3]) {
        const lead = leadIn(cursor, length, bars, false)
        const down = (lead + cursor) % length
        expect(lead).toBeGreaterThanOrEqual(Math.floor(length / bars / 4))
        expect(
          Math.abs(down - (Math.round((down * bars) / length) * length) / bars),
        ).toBeLessThanOrEqual(0.5)
      }
    }
})
it('sounds a short accent and three different beat clicks exactly on the monitor grid', () => {
  const length = period(SAMPLE_RATE, sync)
  const tone = clicks(SAMPLE_RATE)
  const bar = Float32Array.from({ length }, (_, i) => tone(i, length, 1))
  const beat = length / 4
  expect(bar.slice(0, 240)).not.toEqual(bar.slice(beat, beat + 240))
  expect(bar.slice(beat, beat + 240)).toEqual(bar.slice(beat * 3, beat * 3 + 240))
  expect(bar.slice(240, beat).every((n) => n === 0)).toBe(true)
  expect(Math.max(...bar.slice(0, 240))).toBeGreaterThan(0.15)
})
it('counts one bar, keeps a silent pickup and records a fixed period without the guide', () => {
  const { t, run, record, mark, committed, mix, cues } = setup()
  record()
  expect(t.status()).toMatchObject({ mode: 'armed', lead: 2000, length: 2000 })
  mark()
  expect(run(2000, 0.9).some((v) => v !== 0)).toBe(true)
  run(187)
  mark()
  run(48, 0.6)
  t.command({ hit, frame: 2000 }, 235)
  run(2000 - 235)
  expect(t.status()).toMatchObject({ mode: 'playing', layers: 1, cursor: 0 })
  expect([...committed[0].markers.keys()]).toEqual([187])
  expect(committed[0].samples.slice(0, 187).every((v) => v === 0)).toBe(true)
  expect(committed[0].samples.slice(235).every((v) => v === 0)).toBe(true)
  expect(mix()[190]).toBeCloseTo(0.6 * 0.88)
  expect(mix()[502]).toBe(0)
  expect(run(187)[2]).not.toBe(0)
  expect(cues).toHaveLength(0)
  run(1)
  expect(cues).toHaveLength(1)
})
it('cancels count-in and empty takes, and drops an interrupted overdub without changing audio', () => {
  const { t, run, record, mix, committed } = setup()
  record()
  run(10)
  record()
  expect(t.status()).toMatchObject({ mode: 'idle', length: 0, lead: 0 })
  record()
  run(4000)
  expect(t.status().mode).toBe('idle')
  expect(committed).toHaveLength(0)
  record()
  run(2000)
  run(2000, 0.3)
  const original = mix()
  record()
  run(1000)
  t.command({ command: 'hide' }, 0)
  expect(t.status()).toMatchObject({ mode: 'paused', lead: 0, layers: 1 })
  expect(mix()).toEqual(original)
})
it('starts at the next bar across a wrap, keeps rests, and rejects tempo edits during capture', () => {
  const { t, run, record, settings, committed, mark } = setup({ ...sync, bars: 2, click: false })
  record()
  run(2000)
  run(4000, 0.2)
  run(1940)
  record()
  expect(t.status().lead).toBe(2060)
  settings({ bpm: 70 })
  run(2060)
  expect(t.status()).toMatchObject({ cursor: 0, length: 4000 })
  run(333)
  mark()
  run(3667, 0.1)
  expect([...committed[1].markers.keys()]).toEqual([333])
  run(125)
  record()
  run(1875)
  run(250)
  mark()
  run(3750, 0.25)
  expect(t.status()).toMatchObject({ layers: 3, cursor: 2000 })
  expect([...committed[2].markers.keys()]).toEqual([2250])
  expect(committed[2].samples[2340]).toBeCloseTo(0.25)
  expect(committed[2].samples[2120]).toBe(0)
})
it('moves sample attacks and visual cues from original positions, and handles collisions and wrap', () => {
  const samples = new Float32Array(2000)
  const markers = new Map<number, Marker[]>()
  for (const at of [223, 275, 1980]) {
    markers.set(at, [hit])
    samples[at + 4] = 0.3
  }
  const take = { markers, count: 3, samples }
  const grid = arrange(take, 2000, { ...sync, strength: 1 }, rate)
  expect(grid.markers.get(250)).toHaveLength(2)
  expect(grid.markers.get(0)).toEqual([hit])
  expect(grid.read(254)).toBeCloseTo(0.6)
  expect(grid.read(4)).toBeCloseTo(0.3)
  expect(grid.read(227)).toBe(0)
  expect(snap(223, 2000, 2000, 1, 0.5)).toBe(237)
  expect(snap(1980, 2000, 2000, 1, 0.5)).toBe(1990)
  const raw = arrange(take, 2000, sync, rate)
  expect(raw.read(227)).toBeCloseTo(0.3)
  expect([...raw.markers.keys()]).toEqual([223, 275, 1980])
})
it('preserves phase and native attack pitch, freezes an export, and restores original samples', () => {
  const { t, settings, run, record, mark, mix, committed } = setup({
    ...sync,
    click: false,
    bars: 2,
  })
  record()
  run(2000)
  run(440)
  mark()
  const audio = Float32Array.from({ length: 3560 }, (_, i) => Math.sin(i * 0.7))
  t.render(audio, new Float32Array(audio.length))
  run(1000)
  const original = mix()
  const exportData = new Float32Array(4000)
  const advance = t.mixdown(exportData)!
  expect(advance()).toBe(false)
  settings({ bpm: 150, strength: 1 })
  expect(t.status()).toMatchObject({ cursor: 800, length: 3200, mode: 'playing' })
  expect(advance()).toBe(true)
  expect(exportData).toEqual(original)
  const aligned = mix()
  for (let i = 5; i < 112; i++) expect(aligned[400 + i]).toBeCloseTo(audio[i] * 0.88)
  expect(committed[0].samples[450]).toBe(audio[10])
  settings({})
  expect(t.status().cursor).toBe(1000)
  expect(mix()).toEqual(original)
})
