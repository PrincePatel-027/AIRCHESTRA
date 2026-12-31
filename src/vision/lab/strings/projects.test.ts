import { expect, it } from 'vitest'
import { SAMPLE_RATE } from '../../../contracts/constants'
import { percussion, type DrumHit } from './drums'
import { describe, pack, unpack, type Layer, type Project } from './projects'
import { strings } from './strings'
import { lengths, tape, type Marker } from './tape'

const frames = 16384
const hit: DrumHit = {
  pad: { id: 2, center: { x: 0.33, y: 0.67 }, radius: 0.1, sound: 'kick' },
  at: { x: 0.36, y: 0.68 },
  speed: 0.72,
  rim: false,
}
function session(layers: Layer[] = []) {
  const data: Project = {
    v: 1,
    rate: SAMPLE_RATE,
    nextWire: 0,
    wires: [],
    pads: [hit.pad],
    nextPad: 3,
    order: ['pad'],
    duration: lengths[0],
    sound: 'snare',
    cycles: 2,
    layers,
  }
  return { data, meta: describe(data, 'Session') }
}
function recorder() {
  const layers: Layer[] = []
  const echoes: Marker[] = []
  const t = tape(
    SAMPLE_RATE,
    (m) => echoes.push(m),
    (take) => {
      const copy = structuredClone(take, { transfer: [take.samples.buffer] })
      layers.push(pack(copy))
    },
  )
  const record = () => t.command({ command: 'record', seconds: lengths[0] }, 0)
  function play(n: number, level: number) {
    t.command({ hit, frame: 0 }, 0)
    t.render(new Float32Array(n).fill(level), new Float32Array(n))
  }
  function mix() {
    const out = new Float32Array(frames)
    const step = t.mixdown(out)!
    for (let i = 0; i < frames; i += 2048) if (step()) return out
    throw new Error('Mix did not finish')
  }
  return { t, layers, echoes, record, play, mix }
}

it('restores the exact mix paused, preserves hit cues and undoes only the overdub', async () => {
  const r = recorder()
  r.record()
  r.play(frames, 0.2)
  r.record()
  const first = r.mix()
  r.record()
  r.play(frames, 0.5)
  const both = r.mix()
  expect(both[150]).toBeGreaterThan(first[150])
  const saved = session(r.layers)
  // Recorded drum cues survive removing the drum itself.
  saved.data.pads = []
  saved.data.order = []
  const doc = await unpack(saved)
  const reopened = recorder()
  reopened.t.restore(doc.takes, doc.peaks)
  const silence = new Float32Array(128).fill(1)
  reopened.t.render(undefined, silence)
  expect(silence.every((x) => x === 0)).toBe(true)
  expect(reopened.t.status()).toMatchObject({
    mode: 'paused',
    layers: 2,
    cursor: 0,
    length: frames,
  })
  expect(Math.max(...reopened.t.status().peaks)).toBeGreaterThan(0)
  expect(reopened.mix().every((v, i) => v === both[i])).toBe(true)
  reopened.t.command({ command: 'pause' }, 0)
  reopened.t.render(undefined, silence)
  expect(reopened.echoes).toEqual([hit, hit])
  reopened.t.command({ command: 'undo' }, 0)
  expect(reopened.mix().every((v, i) => v === first[i])).toBe(true)
  reopened.record()
  reopened.play(frames, 0.8)
  expect(reopened.t.status().layers).toBe(2)
})

it('omits future visual markers from a manually shortened take', async () => {
  const r = recorder()
  r.record()
  r.play(frames, 0.5)
  r.t.command({ hit, frame: 128 }, 0)
  r.record()
  const doc = await unpack(session(r.layers))
  expect(doc.takes[0].samples.length).toBe(frames)
  expect([...doc.takes[0].markers.keys()]).toEqual([0])
})

it('never saves a cancelled or interrupted recording', () => {
  const r = recorder()
  r.record()
  r.play(100, 0.1)
  r.record()
  r.record()
  r.play(frames, 0.8)
  r.t.command({ command: 'hide' }, 0)
  expect(r.layers).toHaveLength(0)
})

it('restores an instruments-only stage without reusing old cue identifiers', async () => {
  const saved = session()
  const scene = strings(() => {})
  const kit = percussion(() => {})
  const seed = () => scene.seed({ x: 0.15, y: 0.5 }, { x: 0.6, y: 0.7 })
  seed()
  seed()
  scene.undo()
  const { wires, next } = scene.snapshot()
  Object.assign(saved.data, { wires, nextWire: next, order: ['pad', 'wire'] })
  scene.clear()
  const { data, takes } = await unpack(saved)
  expect(takes).toHaveLength(0)
  scene.restore(data.wires, data.nextWire)
  kit.restore(data.pads, data.nextPad)
  expect(data.order).toEqual(['pad', 'wire'])
  seed()
  kit.add(data.sound)
  expect(scene.wires.map((w) => w.id)).toEqual([0, 2])
  expect(kit.pads.map((p) => [p.id, p.sound])).toEqual([
    [2, 'kick'],
    [3, 'snare'],
  ])
})

it('rejects unsupported schemas, invalid layouts and inconsistent audio lengths', async () => {
  const r = recorder()
  r.record()
  r.play(frames, 0.3)
  r.record()
  const a = session(r.layers)
  await expect(unpack({ ...a, data: { ...a.data, v: 4 } as unknown as Project })).rejects.toThrow()
  await expect(unpack({ ...a, data: { ...a.data, order: ['wire'] } })).rejects.toThrow()
  await expect(unpack({ ...a, data: { ...a.data, rate: 44100 } })).rejects.toThrow()
  const b = { ...r.layers[0], audio: new Blob([new Float32Array(frames - 1)]) }
  await expect(unpack(session([...r.layers, b]))).rejects.toThrow()
})

it('rejects invalid cue positions and nonfinite samples before restore', async () => {
  const samples = new Float32Array(frames)
  const layer = pack({ samples, markers: new Map(), count: 0 })
  layer.markers.set(-1, [hit])
  await expect(unpack(session([layer]))).rejects.toThrow()
  samples[20] = NaN
  await expect(unpack(session([pack({ samples, markers: new Map(), count: 0 })]))).rejects.toThrow()
})

it('opens a previous stage with its original samples and upgrades only the saved copy', async () => {
  const r = recorder()
  r.record()
  r.play(frames, 0.35)
  r.record()
  const { audio, markers } = r.layers[0]
  const a = session()
  const data: Project = { ...a.data, v: 1, layers: [{ audio, markers }] }
  const opened = await unpack({ data, meta: describe(data, 'Old take') })
  expect(data.v).toBe(1)
  expect(data.layers[0]).not.toHaveProperty('mix')
  expect(opened.data.v).toBe(2)
  expect(opened.data.layers[0].mix).toEqual({ name: 'Kick', volume: 1, muted: false, solo: false })
  const t = recorder()
  t.t.restore(opened.takes, opened.peaks)
  const original = r.mix()
  expect(t.mix().every((x, i) => x === original[i])).toBe(true)
})

it('round trips mix settings and rejects a damaged channel before loading', async () => {
  const r = recorder()
  r.record()
  r.play(frames, 0.6)
  r.record()
  const a = session(r.layers)
  const mix = { name: 'Low drum', volume: 0.5, muted: false, solo: true }
  const data: Project = { ...a.data, v: 2, layers: [{ ...r.layers[0], mix }] }
  const doc = await unpack({ meta: a.meta, data })
  expect(doc.takes[0].mix).toEqual(mix)
  const t = recorder()
  t.t.restore(doc.takes, doc.peaks)
  expect(t.mix()[64]).toBeCloseTo(r.mix()[64] / 2)
  for (const patch of [
    { volume: NaN },
    { volume: 1.1 },
    { volume: -1 },
    { name: ' ' },
    { muted: true },
    { solo: 3 },
  ]) {
    data.layers[0].mix = { ...mix, ...patch } as typeof mix
    await expect(unpack({ data, meta: a.meta })).rejects.toThrow()
  }
})

it('keeps each sync source at its recorded length and validates the playback clock', async () => {
  const rhythm = { sync: true, bars: 1, bpm: 113, click: false, strength: 0.6 }
  const layers = [120, 150].map((bpm) =>
    pack({
      samples: new Float32Array((SAMPLE_RATE * 60 * 4) / bpm).fill(0.2),
      markers: new Map([[100, [hit]]]),
      count: 1,
    }),
  )
  const data: Project = { ...session().data, v: 3, layers, rhythm }
  const meta = describe(data, 'Overdubs')
  const doc = await unpack({ data, meta })
  expect(doc.takes.map((t) => t.samples.length)).toEqual([96000, 76800])
  expect(doc.data).toMatchObject({ v: 3, rhythm })
  const length = Math.round((SAMPLE_RATE * 60 * 4) / 113)
  expect(meta.seconds).toBe(length / SAMPLE_RATE)
  const t = recorder()
  t.t.restore(doc.takes, doc.peaks, rhythm)
  expect(t.t.status()).toMatchObject({ mode: 'paused', length, layers: 2 })
  for (const patch of [
    { bpm: 59 },
    { bpm: 181 },
    { bars: 4 },
    { sync: false },
    { strength: Infinity },
    { click: 'yes' },
  ]) {
    await expect(
      unpack({ meta, data: { ...data, rhythm: { ...rhythm, ...patch } as typeof rhythm } }),
    ).rejects.toThrow()
  }
  data.layers[1].audio = new Blob([new Float32Array(76799)])
  await expect(unpack({ meta, data })).rejects.toThrow()
})
it('retains sample triggers through reload and refuses malformed pitched events', async () => {
  const marker: Marker = { instrument: 'keys', note: 60 }
  const sample = pack({
    samples: new Float32Array(frames),
    markers: new Map([[12, [marker]]]),
    count: 1,
  })
  const doc = session([sample])
  expect((await unpack(doc)).takes[0].markers.get(12)).toEqual([marker])
  marker.note = NaN
  await expect(unpack(doc)).rejects.toThrow()
})
