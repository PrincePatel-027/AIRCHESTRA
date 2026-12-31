import { createStore, get, getMany, keys, promisifyRequest, set } from 'idb-keyval'
import { INSTRUMENTS } from '../../../contracts/instruments'
import { SAMPLE_RATE } from '../../../contracts/constants'
import { sounds, type Pad, type Sound } from './drums'
import { LIMIT, type Point, type Wire } from './strings'
import { lengths, maxLayers, type Take, type Marker } from './tape'
import { barOptions, beatsPerBar, validRhythm, period, type Rhythm } from './rhythm'
import { isChannel, levels, type Channel } from './mix'

// A standalone stage saves its own captured sound, not production Studio notes.
// Blob references let layout-only autosaves reuse completed audio buffers.
type OriginalLayer = { audio: Blob; markers: Take['markers'] }
export type Layer = OriginalLayer & { mix: Channel }
export type Layout = {
  wires: Wire[]
  pads: Pad[]
  nextWire: number
  nextPad: number
  order: ('wire' | 'pad')[]
  sound: Sound
  duration: number
  cycles: number
}
type Current = Layout & { rate: number; layers: Layer[] } & ({ v: 2 } | { v: 3; rhythm: Rhythm })
export type Project = Current | (Layout & { v: 1; rate: number; layers: OriginalLayer[] })
export type Meta = {
  id: string
  name: string
  revision: string
  updated: number
  count: number
  seconds: number
}
export type Document = { meta: Meta; data: Project }
export type Loaded = { meta: Meta; data: Current; takes: Take[]; peaks: number[] }
function channel(markers: Take['markers']): Channel {
  const names = new Set<string>()
  for (const events of markers.values())
    for (const hit of events)
      names.add(
        'instrument' in hit
          ? {
              keys: 'Piano',
              drumkit: 'Drums',
              tabla: 'Tabla',
              sitar: 'Sitar',
              guitar: 'Guitar',
              theremin: 'Theremin',
            }[hit.instrument]
          : 'pad' in hit
            ? sounds[hit.pad.sound]
            : 'Strings',
      )
  const name = names.size > 2 ? 'Mixed take' : [...names].join(' + ') || 'Take'
  return { name, volume: 1, solo: false, muted: false }
}
export function pack(take: Take): Layer {
  // A strum may schedule another visual hit just beyond a manual cut.
  const markers = new Map([...take.markers].filter(([frame]) => frame < take.samples.length))
  return { audio: new Blob([take.samples]), markers, mix: take.mix ?? channel(markers) }
}
export function describe(data: Project, name: string, id = crypto.randomUUID() as string): Meta {
  return {
    id,
    name,
    revision: crypto.randomUUID(),
    updated: Date.now(),
    count: data.layers.length,
    seconds:
      data.v === 3 && data.layers.length
        ? period(data.rate, data.rhythm) / data.rate
        : (data.layers[0]?.audio.size ?? 0) / 4 / data.rate,
  }
}
const index = 'stage:m:'
const body = 'stage:p:'
const recent = 'stage:last'
const store = createStore('airchestra', 'kv')
export class Conflict extends Error {}

function isMeta(m: Meta | undefined): m is Meta {
  return (
    !!m &&
    typeof m.id === 'string' &&
    typeof m.name === 'string' &&
    typeof m.revision === 'string' &&
    Number.isFinite(new Date(m.updated).getTime()) &&
    Number.isInteger(m.count) &&
    Number.isFinite(m.seconds)
  )
}

// Compare revisions inside the write transaction. An older tab must never
// silently replace a revision saved (or deleted) in another window.
async function transaction(meta: Meta, revision: string | undefined, data?: Project) {
  let conflict = false
  let failure: unknown
  await store('readwrite', (os) => {
    const read = os.get(index + meta.id)
    read.onsuccess = () => {
      if (revision === undefined ? read.result !== undefined : read.result?.revision !== revision) {
        conflict = true
        return
      }
      try {
        if (data) {
          os.put(data, body + meta.id)
          os.put(meta, index + meta.id)
          os.put(meta.id, recent)
        } else {
          os.delete(body + meta.id)
          os.delete(index + meta.id)
          const last = os.get(recent)
          last.onsuccess = () => {
            if (last.result === meta.id) os.delete(recent)
          }
        }
      } catch (e) {
        // Synchronous clone/storage errors must also roll back earlier writes.
        failure = e
        os.transaction.abort()
      }
    }
    return promisifyRequest(os.transaction).catch((e) => {
      throw failure ?? e
    })
  })
  if (conflict) throw new Conflict()
}
export const library = {
  remember: (id: string) => set(recent, id, store),
  async last() {
    const id = await get<string>(recent, store)
    return id ? get<Meta>(index + id, store) : undefined
  },
  async list() {
    const ids = (await keys(store)).filter((k) => typeof k === 'string' && k.startsWith(index))
    return (await getMany<Meta>(ids, store)).filter(isMeta).sort((a, b) => b.updated - a.updated)
  },
  async load(id: string) {
    const [meta, data] = await getMany<Meta | Project>([index + id, body + id], store)
    if (!meta || !('id' in meta) || meta.id !== id || !data || !('v' in data))
      throw new Error('Missing project')
    return unpack({ meta, data })
  },
  save: (doc: Document, revision?: string) => transaction(doc.meta, revision, doc.data),
  remove: (meta: Meta) => transaction(meta, meta.revision),
}

function valid(condition: boolean) {
  if (!condition) throw new Error('Unsupported or damaged Air Stage project')
}
function point(p: Point) {
  return (
    Number.isFinite(p.x) && Number.isFinite(p.y) && p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1
  )
}
function wire(w: Wire, max: number) {
  return (
    Number.isSafeInteger(w.id) &&
    w.id >= 0 &&
    w.id < max &&
    point(w.a) &&
    point(w.b) &&
    Number.isFinite(w.pitch) &&
    w.pitch >= 40 &&
    w.pitch <= 86
  )
}
function pad(p: Pad, max: number) {
  return (
    Number.isSafeInteger(p.id) &&
    p.id >= 0 &&
    p.id < max &&
    point(p.center) &&
    Number.isFinite(p.radius) &&
    p.radius > 0 &&
    p.radius <= 0.25 &&
    Object.hasOwn(sounds, p.sound)
  )
}
function marker(m: Marker, d: Layout) {
  if ('instrument' in m)
    return (
      Object.hasOwn(INSTRUMENTS, m.instrument) &&
      Number.isInteger(m.note) &&
      m.note >= 0 &&
      m.note <= 127
    )
  return (
    Number.isFinite(m.speed) &&
    ('pad' in m
      ? pad(m.pad, d.nextPad) && point(m.at) && typeof m.rim === 'boolean'
      : wire(m.wire, d.nextWire) &&
        Number.isFinite(m.at) &&
        Number.isFinite(m.direction) &&
        Number.isFinite(m.fraction))
  )
}

// Validate the entire candidate before touching a running performance.
export async function unpack({ meta, data: d }: Document): Promise<Loaded> {
  valid(
    (d.v === 1 || d.v === 2 || d.v === 3) &&
      d.rate === SAMPLE_RATE &&
      Array.isArray(d.layers) &&
      d.layers.length <= maxLayers,
  )
  valid(isMeta(meta) && d.layers.length === meta.count)
  valid(
    Number.isSafeInteger(d.nextWire) &&
      d.nextWire >= 0 &&
      Number.isSafeInteger(d.nextPad) &&
      d.nextPad >= 0,
  )
  valid(
    Array.isArray(d.wires) &&
      Array.isArray(d.pads) &&
      Array.isArray(d.order) &&
      d.wires.length <= LIMIT &&
      d.pads.length <= 6 &&
      new Set(d.wires.map((w) => w.id)).size === d.wires.length &&
      new Set(d.pads.map((p) => p.id)).size === d.pads.length &&
      d.wires.every((w) => wire(w, d.nextWire)) &&
      d.pads.every((p) => pad(p, d.nextPad)),
  )
  valid(
    d.order.length === d.wires.length + d.pads.length &&
      d.order.filter((x) => x === 'wire').length === d.wires.length &&
      d.order.filter((x) => x === 'pad').length === d.pads.length,
  )
  valid(
    lengths.includes(d.duration) &&
      [1, 2, 4, 8].includes(d.cycles) &&
      Object.hasOwn(sounds, d.sound),
  )
  const rhythm = d.v === 3 ? d.rhythm : undefined
  if (d.v === 3)
    valid(
      validRhythm(d.rhythm) &&
        d.rhythm.sync &&
        d.rhythm.bars === barOptions[lengths.indexOf(d.duration)],
    )
  const first = (d.layers[0]?.audio.size ?? 0) / 4
  const peaks = Array<number>(64).fill(0)
  // Upgrade in memory. Opening a project never rewrites its source record.
  const counts: number[] = []
  const layers = d.layers.map(({ audio, markers }, index) => {
    const frames = audio.size / 4
    valid(Number.isInteger(frames) && audio instanceof Blob)
    if (rhythm) {
      // Overdubs may have been captured at different tempos. Validate the
      // original period against the same bar count and a supported source BPM.
      const source = {
        ...rhythm,
        bpm: Math.round((d.rate * 60 * rhythm.bars * beatsPerBar) / frames),
      }
      valid(validRhythm(source) && period(d.rate, source) === frames)
    } else valid(frames >= d.rate * 0.25 && frames <= d.rate * lengths.at(-1)! && first === frames)
    valid(markers instanceof Map && markers.size <= 2048)
    let count = 0
    for (const [pos, events] of markers) {
      count += events.length
      valid(
        Number.isInteger(pos) &&
          pos >= 0 &&
          pos < frames &&
          count <= 2048 &&
          Array.isArray(events) &&
          events.every((m) => marker(m, d)),
      )
    }
    counts.push(count)
    const mix = d.v === 1 ? channel(markers) : d.layers[index].mix
    valid(isChannel(mix))
    return { audio, markers, mix }
  })
  const gains = levels(layers)
  const takes = await Promise.all(
    layers.map(async ({ audio, markers, mix }, index) => {
      const samples = new Float32Array(await audio.arrayBuffer())
      const frames = samples.length
      for (let i = 0; i < frames; i++) {
        valid(Number.isFinite(samples[i]))
        const bin = Math.floor((i * peaks.length) / frames)
        peaks[bin] = Math.max(peaks[bin], Math.abs(samples[i]) * gains[index])
      }
      return { markers, count: counts[index], samples, mix }
    }),
  )
  return { meta, data: d.v === 3 ? { ...d, layers } : { ...d, v: 2, layers }, takes, peaks }
}
