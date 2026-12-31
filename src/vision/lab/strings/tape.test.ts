import { expect, it } from 'vitest'
import { SAMPLE_RATE } from '../../../contracts/constants'
import type { Strike } from './strings'
import { lengths, maxLayers, tape, type Marker } from './tape'

const marker: Strike = {
  wire: { id: 1, a: { x: 0.3, y: 0.2 }, b: { x: 0.8, y: 0.7 }, pitch: 61 },
  at: 0.45,
  speed: 0.6,
  direction: 1,
  fraction: 0,
}
function setup(rate = 1000) {
  const echoes: Marker[] = []
  const t = tape(rate, (s) => echoes.push(s))
  let frame = 0
  const run = (n: number, signal = 0) => {
    const output = new Float32Array(n)
    t.render(signal ? new Float32Array(n).fill(signal) : undefined, output)
    frame += n
    return output
  }
  const record = () => t.command({ command: 'record', seconds: lengths[0] }, frame)
  const hit = (s = marker) => t.command({ hit: s, frame }, frame)
  const command = (command: 'pause' | 'hide' | 'clear' | 'undo') => t.command({ command }, frame)
  return { run, record, hit, command, echoes, status: t.status }
}
it('waits for an actual pluck, including silence within a block, and records no preview twice', () => {
  const t = tape(1000, () => {})
  t.command({ command: 'record', seconds: lengths[0] }, 0)
  const output = new Float32Array(128)
  for (let i = 0; i < 50; i++) t.render(undefined, output)
  expect(t.status()).toMatchObject({ mode: 'armed', cursor: 0, written: 0 })
  const input = new Float32Array(128)
  input.fill(0.6, 38)
  t.render(input, output)
  expect(t.status()).toMatchObject({ mode: 'recording', cursor: 90, written: 90 })
  expect(output.every((v) => v === 0)).toBe(true)
})
it('closes a free-length first take and repeats the captured shape and sound without a live string', () => {
  const { run, record, hit, status, echoes } = setup()
  record()
  hit()
  run(43, 0.55)
  run(198)
  hit({ ...marker, at: 0.77 })
  run(45, 0.35)
  run(212)
  record()
  expect(status()).toMatchObject({ mode: 'playing', layers: 1, cursor: 0, length: 498 })
  const first = run(498),
    second = run(498)
  expect(first[25]).toBeCloseTo(0.55 * 0.88)
  expect(first[248]).toBeCloseTo(0.35 * 0.88)
  expect(first[360]).toBe(0)
  expect(first).toEqual(second)
  expect(echoes.map((s) => ('at' in s ? s.at : s.note))).toEqual([0.45, 0.77, 0.45, 0.77])
})
it('punches in at the current phase across a wrap, ignores old sound and undoes one layer', () => {
  const { run, record, status, command } = setup()
  record()
  run(65, 0.4)
  run(2435)
  const reference = run(2500)
  run(2280)
  record()
  run(120)
  expect(status()).toMatchObject({ mode: 'armed', cursor: 2400 })
  run(142, 0.22)
  run(2358)
  expect(status()).toMatchObject({ layers: 2, cursor: 2400, length: 2500 })
  const mixed = run(2500)
  expect(mixed[70]).toBeCloseTo((0.22 * 0.88) / Math.sqrt(2))
  expect(mixed[128]).toBeCloseTo(((0.4 + 0.22) * 0.88) / Math.sqrt(2))
  expect(mixed[152]).toBeCloseTo((0.4 * 0.88) / Math.sqrt(2))
  expect(mixed[930]).toBe(0)
  command('undo')
  run(100)
  expect(status().layers).toBe(1)
  expect(run(2500)).toEqual(reference)
  command('undo')
  expect(status().mode).toBe('idle')
})
it('does not feed playback or unarmed improvisation into later passes', () => {
  const { run, record, status } = setup()
  record()
  run(25, 0.6)
  run(2475)
  const clean = run(2500)
  expect(run(2500, 0.87)).toEqual(clean)
  record()
  run(5000)
  expect(status()).toMatchObject({ mode: 'armed', layers: 1 })
  record()
  expect(status().mode).toBe('playing')
  expect(run(2500)).toEqual(clean)
})
it('pauses the cursor, cancels an unfinished overdub on hide and clears pending echoes on exit', () => {
  const { record, run, hit, command, status, echoes } = setup()
  record()
  hit()
  run(2500, 0.45)
  run(80)
  command('pause')
  expect(
    run(700)
      .slice(10)
      .every((v) => v === 0),
  ).toBe(true)
  expect(status()).toMatchObject({ mode: 'paused', cursor: 80 })
  command('pause')
  run(30)
  record()
  run(400, 0.5)
  command('hide')
  expect(status()).toMatchObject({ mode: 'paused', layers: 1, cursor: 510 })
  command('pause')
  run(2500)
  expect(echoes).toHaveLength(2)
  command('clear')
  run(20)
  expect(run(5000).every((v) => v === 0)).toBe(true)
  expect(echoes).toHaveLength(2)
  expect(status()).toMatchObject({ mode: 'idle', length: 0, layers: 0 })
})
it('does not leave an empty, accidental or discarded take, and caps layers', () => {
  const { record, command, status, run } = setup()
  record()
  record()
  expect(status().mode).toBe('idle')
  record()
  run(85, 0.4)
  record()
  expect(status().mode).toBe('idle')
  record()
  run(680, 0.4)
  command('undo')
  expect(status().layers).toBe(0)
  for (let i = 0; i <= maxLayers; i++) {
    record()
    run(2500, 0.12)
  }
  expect(status()).toMatchObject({ mode: 'playing', layers: maxLayers })
})
it('keeps a four-bar period sample-aligned over five simulated minutes across uneven buffers', () => {
  const hits: Marker[] = []
  const t = tape(SAMPLE_RATE, (s) => hits.push(s))
  t.command({ command: 'record' }, 0)
  const size = t.status().length
  expect(size).toBe(lengths.at(-1)! * SAMPLE_RATE)
  t.command({ hit: marker, frame: 0 }, 0)
  const input = new Float32Array(197).fill(0.25)
  const output = new Float32Array(197)
  const total = size + 300 * SAMPLE_RATE
  let done = 0
  while (done < total) {
    const count = Math.min(total - done, output.length)
    t.render(
      done === 0 ? input : undefined,
      count === output.length ? output : output.subarray(0, count),
    )
    done += count
  }
  expect(t.status()).toMatchObject({ mode: 'playing', cursor: 0, length: size })
  expect(hits).toHaveLength((300 * SAMPLE_RATE) / size)
  t.render(undefined, output)
  expect(hits).toHaveLength((300 * SAMPLE_RATE) / size + 1)
  expect(output[120]).toBeCloseTo(0.25 * 0.88, 2)
})
