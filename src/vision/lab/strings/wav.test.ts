import { expect, it } from 'vitest'
import { SAMPLE_RATE } from '../../../contracts/constants'
import { encodeWav, stageWav } from './wav'
import { tape, lengths, maxLayers } from './tape'
import { MASTER_GAIN } from './sound'

const word = (v: DataView, offset: number) => v.getUint16(offset, true)
const size = (v: DataView, offset: number) => v.getUint32(offset, true)
const text = (v: DataView, offset: number, length: number) =>
  new TextDecoder().decode(new Uint8Array(v.buffer, offset, length))
it('matches the TECH_SPEC §7.5 golden vector', async () => {
  const blob = encodeWav([Float32Array.of(0, 0.5, -0.5, 1, -1)], SAMPLE_RATE)
  expect(blob.type).toBe('audio/wav')
  const v = new DataView(await blob.arrayBuffer())
  expect(v.byteLength).toBe(54)
  expect(size(v, 4)).toBe(46)
  expect([...new Uint8Array(v.buffer, 44)]).toEqual([0, 0, 0, 64, 0, 192, 255, 127, 0, 128])
})
it('writes interleaved little-endian stereo and repeats exact cycles with no extra frames', async () => {
  const left = Float32Array.of(-2, 0.25),
    right = Float32Array.of(1.8, -0.125)
  const v = new DataView(await encodeWav([left, right], SAMPLE_RATE, 4).arrayBuffer())
  expect(text(v, 0, 4)).toBe('RIFF')
  expect(text(v, 8, 8)).toBe('WAVEfmt ')
  expect(size(v, 16)).toBe(16)
  expect(word(v, 20)).toBe(1)
  expect(word(v, 22)).toBe(2)
  expect(size(v, 24)).toBe(SAMPLE_RATE)
  expect(size(v, 28)).toBe(SAMPLE_RATE * 4)
  expect(word(v, 32)).toBe(4)
  expect(word(v, 34)).toBe(16)
  expect(text(v, 36, 4)).toBe('data')
  expect(size(v, 40)).toBe(32)
  expect(size(v, 4)).toBe(v.byteLength - 8)
  expect(v.byteLength).toBe(76)
  for (let i = 44; i < v.byteLength; i += 8)
    expect([0, 2, 4, 6].map((j) => v.getInt16(i + j, true))).toEqual([-32768, 32767, 8192, -4096])
})
it('preserves the monitor level and protects peaks without hard clipping loud chords', async () => {
  const render = async (a: number[]) =>
    new DataView(await stageWav(Float32Array.from(a), SAMPLE_RATE, 1, MASTER_GAIN).arrayBuffer())
  const quiet = await render([0.25, -0.25])
  expect(quiet.getInt16(44, true)).toBe(Math.round(32767 * MASTER_GAIN * 0.25))
  expect(quiet.getInt16(46, true)).toBe(quiet.getInt16(44, true))
  const loud = await render([2, -1])
  expect(loud.getInt16(44, true)).toBe(32767)
  expect(loud.getInt16(48, true)).toBe(-16384)
})
it('rejects incomplete, nonfinite, empty and malformed audio', () => {
  const a = Float32Array.of(0.1, 0.2)
  expect(() => encodeWav([a, Float32Array.of(1)], SAMPLE_RATE)).toThrow()
  expect(() => encodeWav([], SAMPLE_RATE)).toThrow()
  expect(() => encodeWav([a], SAMPLE_RATE, 1.2)).toThrow()
  expect(() => encodeWav([a], SAMPLE_RATE, 9)).toThrow()
  expect(() => encodeWav([Float32Array.of(NaN)], SAMPLE_RATE)).toThrow()
  expect(() => stageWav(new Float32Array(64), SAMPLE_RATE, 1, MASTER_GAIN)).toThrow()
})

function session() {
  const engine = tape(1000, () => {
    throw new Error('Unexpected marker')
  })
  const render = (n: number, x = 0) => {
    const out = new Float32Array(n)
    engine.render(x ? new Float32Array(n).fill(x) : undefined, out)
    return out
  }
  const record = () => engine.command({ command: 'record', seconds: lengths[0] }, 0)
  const copy = () => {
    const target = new Float32Array(engine.status().length)
    const next = engine.mixdown(target)!
    for (let i = 0; i < 10; i++) if (next()) return target
    throw new Error('Mix did not complete')
  }
  return { engine, render, record, copy }
}
it('cannot export while empty, waiting, recording, or using an outdated length', () => {
  const { engine, render, record } = session()
  const out = new Float32Array(2500)
  expect(engine.mixdown(out)).toBeUndefined()
  record()
  expect(engine.mixdown(out)).toBeUndefined()
  render(510, 0.3)
  expect(engine.mixdown(out)).toBeUndefined()
  record()
  expect(engine.mixdown(out)).toBeUndefined()
  expect(engine.mixdown(new Float32Array(510))).toBeDefined()
  record()
  expect(engine.mixdown(new Float32Array(510))).toBeUndefined()
})
it('exports a manually ended period from frame zero while paused, ignoring live playing', () => {
  const { engine, record, render, copy } = session()
  record()
  render(64, 0.45)
  render(531)
  record()
  const expected = render(595)
  render(347, 0.98)
  engine.command({ command: 'pause' }, 0)
  const before = engine.status()
  expect(copy()).toEqual(expected)
  expect(engine.status()).toEqual(before)
})
it('keeps wrapped overdubs in phase and snapshots the layers before a simultaneous undo', () => {
  const { engine, record, render, copy } = session()
  record()
  render(140, 0.6)
  render(2360)
  const first = copy()
  render(2310)
  record()
  render(300, 0.25)
  render(2200)
  render(190)
  const expected = render(2500)
  expect(expected[50]).toBeCloseTo((0.85 * 0.88) / Math.sqrt(2))
  expect(expected[2400]).toBeCloseTo((0.25 * 0.88) / Math.sqrt(2))
  const out = new Float32Array(2500)
  const next = engine.mixdown(out)!
  expect(next()).toBe(false)
  engine.command({ command: 'undo' }, 0)
  expect(next()).toBe(true)
  expect(out).toEqual(expected)
  expect(copy()).toEqual(first)
})
it('matches a full rendered cycle at the layer limit and leaves playback untouched', () => {
  const { engine, record, render, copy } = session()
  for (let i = 0; i < maxLayers; i++) {
    record()
    render(2500, (i + 1) / 32)
  }
  const before = engine.status()
  const mixed = copy()
  expect(engine.status()).toEqual(before)
  expect(render(2500)).toEqual(mixed)
})
