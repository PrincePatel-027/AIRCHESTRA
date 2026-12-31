// The rack with the real loader, buffer cache and voices; fetch and decode are fakes (TASKS L2.4-L2.6).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { GHOST_FADE_MS } from '../contracts/constants'
import { bus } from '../contracts/bus'
import { INSTRUMENTS } from '../contracts/instruments'
import type { NoteEvent, SoundStatus } from '../contracts/types'
import {
  FakeContext,
  FakeOfflineContext,
  fakeFetch,
  type FakeBuffer,
  type FakeNode,
} from './fake-audio.test-helper'

const tone = vi.hoisted(() => {
  const state: { global: { rawContext: unknown } } = { global: { rawContext: null } }
  return {
    state,
    getContext: vi.fn(() => state.global),
    OfflineContext: vi.fn(function (this: { rawContext: unknown }, raw: unknown) {
      this.rawContext = raw
    }),
  }
})
vi.mock('tone', () => ({ getContext: tone.getContext, OfflineContext: tone.OfflineContext }))

const { resetBufferCache, sampleUrl } = await import('./buffers')
const { buildRack } = await import('./rack')
const { BEND_SMOOTH_S } = await import('./schedule')
const { RELEASE_MS } = await import('./voices')
const { createInstruments, startSound } = await import('./index')

const FADE_S = GHOST_FADE_MS / 1000
let net: ReturnType<typeof fakeFetch>
const disposers: (() => void)[] = []

beforeEach(() => {
  resetBufferCache()
  net = fakeFetch()
  vi.stubGlobal('fetch', net.fn)
  vi.stubGlobal('OfflineAudioContext', FakeOfflineContext)
})
afterEach(() => {
  while (disposers.length) disposers.pop()?.()
  vi.unstubAllGlobals()
})

async function liveRack() {
  const ctx = new FakeContext()
  tone.state.global = { rawContext: ctx }
  const statuses: SoundStatus[] = []
  const rack = await buildRack(ctx.asAudio(), { onStatus: (s) => statuses.push(s) })
  disposers.push(() => rack.dispose())
  return { ctx, rack, statuses }
}

const note = (over: Partial<NoteEvent> = {}): NoteEvent => ({
  id: 'n1',
  instrument: 'keys',
  note: 49,
  velocity: 0.8,
  time: 1,
  source: 'keyboard',
  ...over,
})

/** The voice nodes built after the rack graph: source, filter, gain per voice. */
function voiceNodes(ctx: FakeContext, rackNodes: number) {
  const nodes = ctx.nodes.slice(rackNodes)
  const out: { source: FakeNode; filter: FakeNode; gain: FakeNode }[] = []
  for (let i = 0; i < nodes.length; i += 3)
    out.push({ source: nodes[i], filter: nodes[i + 1], gain: nodes[i + 2] })
  return out
}

const channelOf = (ctx: FakeContext, id: string) =>
  ctx.nodes[3 + Object.keys(INSTRUMENTS).indexOf(id)]
const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

describe('noteOn builds a sample voice into the instrument channel', () => {
  it('nearest file of the velocity layer, its detune, cutoff and gain, started at the clamped time', async () => {
    const { ctx, rack } = await liveRack()
    await rack.load(['keys'])
    const base = ctx.nodes.length
    ctx.currentTime = 2
    rack.noteOn(note({ time: 1, gain: 0.5 }))
    const [v] = voiceNodes(ctx, base)
    expect((v.source.buffer as FakeBuffer).name).toBe(sampleUrl('keys', '048_v2.wav'))
    expect(v.source.detune.value).toBe(100)
    expect(v.source.start).toHaveBeenCalledWith(2)
    expect(v.filter.frequency.value).toBeCloseTo(800 * 25 ** 0.8)
    expect(v.gain.gain.value).toBeCloseTo((0.1 + 0.9 * 0.64) * 0.5)
    expect(v.gain.connect).toHaveBeenCalledWith(channelOf(ctx, 'keys'))
  })

  it('a note of an instrument that is not loaded builds nothing', async () => {
    const { ctx, rack } = await liveRack()
    const base = ctx.nodes.length
    rack.noteOn(note())
    rack.noteOn(note({ instrument: 'theremin' }))
    expect(ctx.nodes).toHaveLength(base)
  })

  it('soft hits are darker and quieter than hard ones', async () => {
    const { ctx, rack } = await liveRack()
    await rack.load(['tabla'])
    const base = ctx.nodes.length
    rack.noteOn(note({ id: 'soft', instrument: 'tabla', note: 60, velocity: 0.2 }))
    rack.noteOn(note({ id: 'hard', instrument: 'tabla', note: 60, velocity: 0.9 }))
    const [soft, hard] = voiceNodes(ctx, base)
    expect((soft.source.buffer as FakeBuffer).name).toMatch(/na_v1\.wav$/)
    expect((hard.source.buffer as FakeBuffer).name).toMatch(/na_v2\.wav$/)
    expect(soft.filter.frequency.value).toBeLessThan(hard.filter.frequency.value)
    expect(soft.gain.gain.value).toBeLessThan(hard.gain.gain.value)
  })
})

describe('the voice table reaches the voice nodes', () => {
  it('a note-scoped bend moves only that voice, on top of its own detune', async () => {
    const { ctx, rack } = await liveRack()
    await rack.load(['sitar'])
    const base = ctx.nodes.length
    rack.noteOn(note({ id: 'a', instrument: 'sitar', note: 49 }))
    rack.noteOn(note({ id: 'b', instrument: 'sitar', note: 60 }))
    rack.bend({ instrument: 'sitar', noteId: 'a', semitones: 1.5, time: 3 })
    const [a, b] = voiceNodes(ctx, base)
    expect(a.source.detune.setTargetAtTime).toHaveBeenCalledWith(100 + 150, 3, BEND_SMOOTH_S)
    expect(b.source.detune.setTargetAtTime).not.toHaveBeenCalled()
  })

  it('a pad voice ignores bends', async () => {
    const { ctx, rack } = await liveRack()
    await rack.load(['drumkit'])
    const base = ctx.nodes.length
    rack.noteOn(note({ instrument: 'drumkit', note: 38 }))
    rack.bend({ instrument: 'drumkit', semitones: 2, time: 1 })
    expect(voiceNodes(ctx, base)[0].source.detune.setTargetAtTime).not.toHaveBeenCalled()
  })

  it('a later cancel ramps the voice gain to 0 over GHOST_FADE_MS and stops the source after it', async () => {
    const { ctx, rack } = await liveRack()
    await rack.load(['keys'])
    const base = ctx.nodes.length
    rack.noteOn(note({ time: 1 }))
    rack.cancel({ id: 'n1', time: 1.2 })
    const [v] = voiceNodes(ctx, base)
    expect(v.gain.gain.setValueAtTime).toHaveBeenCalledWith(v.gain.gain.value, 1.2)
    expect(v.gain.gain.linearRampToValueAtTime).toHaveBeenCalledWith(0, 1.2 + FADE_S)
    expect(v.source.stop).toHaveBeenCalledWith(1.2 + FADE_S)
  })

  it('a cancel at the start stops the source at its start, so it never sounds', async () => {
    const { ctx, rack } = await liveRack()
    await rack.load(['keys'])
    const base = ctx.nodes.length
    rack.noteOn(note({ time: 1 }))
    rack.cancel({ id: 'n1', time: 1 })
    const [v] = voiceNodes(ctx, base)
    expect(v.source.stop).toHaveBeenCalledWith(1)
    expect(v.gain.gain.linearRampToValueAtTime).not.toHaveBeenCalled()
  })

  it('33 notes: the rack keeps 32 voices and fades the oldest over GHOST_FADE_MS (TECH_SPEC 12.6 MAX_VOICES)', async () => {
    const { ctx, rack } = await liveRack()
    await rack.load(['keys'])
    const base = ctx.nodes.length
    for (let i = 0; i < 32; i++) rack.noteOn(note({ id: `n${i}`, time: 1 + i * 0.01 }))
    ctx.currentTime = 2
    expect(voiceNodes(ctx, base).every((v) => v.source.stop.mock.calls.length === 0)).toBe(true)

    rack.noteOn(note({ id: 'n32', time: 2 }))
    const voices = voiceNodes(ctx, base)
    expect(voices).toHaveLength(33)
    const [oldest, ...rest] = voices
    expect(oldest.gain.gain.setValueAtTime).toHaveBeenCalledWith(oldest.gain.gain.value, 2)
    expect(oldest.gain.gain.linearRampToValueAtTime).toHaveBeenCalledWith(0, 2 + FADE_S)
    expect(oldest.source.stop).toHaveBeenCalledWith(2 + FADE_S)
    expect(rest.every((v) => v.source.stop.mock.calls.length === 0)).toBe(true)

    // The stolen note has left the table: its cancel is a no-op; the 32 kept voices still answer theirs.
    rack.cancel({ id: 'n0', time: 3 })
    expect(oldest.source.stop).toHaveBeenCalledTimes(1)
    rack.cancel({ id: 'n1', time: 3 })
    expect(rest[0].source.stop).toHaveBeenCalledWith(3 + FADE_S)
  })

  it('noteOff fades the voice over RELEASE_MS of its instrument', async () => {
    const { ctx, rack } = await liveRack()
    await rack.load(['keys'])
    const base = ctx.nodes.length
    rack.noteOn(note({ time: 1 }))
    rack.noteOff({ id: 'n1', time: 2 })
    const [v] = voiceNodes(ctx, base)
    const end = 2 + RELEASE_MS.keys / 1000
    expect(v.gain.gain.linearRampToValueAtTime).toHaveBeenCalledWith(0, end)
    expect(v.source.stop).toHaveBeenCalledWith(end)
  })

  it('a voice that ended on its own leaves the table: a later cancel touches nothing', async () => {
    const { ctx, rack } = await liveRack()
    await rack.load(['tabla'])
    const base = ctx.nodes.length
    rack.noteOn(note({ instrument: 'tabla', note: 62 }))
    const [v] = voiceNodes(ctx, base)
    v.source.onended?.()
    rack.cancel({ id: 'n1', time: 1.2 })
    expect(v.source.stop).not.toHaveBeenCalled()
  })
})

describe('bus routing on the live rack (closes PR #3 gap: rack -> table)', () => {
  it('note:on, note:bend, note:cancel and note:off reach the voice nodes', async () => {
    const ctx = new FakeContext()
    tone.state.global = { rawContext: ctx }
    const rack = await startSound(ctx.asAudio())
    disposers.push(() => rack.dispose())
    await rack.load(['sitar'])
    const base = ctx.nodes.length

    bus.emit('note:on', note({ id: 'a', instrument: 'sitar', note: 48 }))
    bus.emit('note:on', note({ id: 'b', instrument: 'sitar', note: 51 }))
    const [a, b] = voiceNodes(ctx, base)
    expect(a.source.start).toHaveBeenCalledWith(1)
    bus.emit('note:bend', { instrument: 'sitar', noteId: 'a', semitones: -1, time: 1.1 })
    expect(a.source.detune.setTargetAtTime).toHaveBeenCalledWith(-100, 1.1, BEND_SMOOTH_S)
    bus.emit('note:cancel', { id: 'a', time: 1.3 })
    expect(a.gain.gain.linearRampToValueAtTime).toHaveBeenCalledWith(0, 1.3 + FADE_S)
    bus.emit('note:off', { id: 'b', time: 1.5 })
    expect(b.source.stop).toHaveBeenCalledWith(1.5 + RELEASE_MS.sitar / 1000)
  })
})

describe('lazy load and the shared buffer cache (TASKS L2.6)', () => {
  it('fetches each file of the set once, from public/samples/<id>/<file> as INSTRUMENTS lists', async () => {
    const { rack } = await liveRack()
    await rack.load(['drumkit'])
    const urls = net.fn.mock.calls.map((c) => c[0])
    expect(urls).toEqual(INSTRUMENTS.drumkit.samples.map((f) => `/samples/drumkit/${f}`))
    expect(urls).toContain('/samples/drumkit/hat_closed_v3.wav')
    await rack.load(['drumkit'])
    expect(net.fn).toHaveBeenCalledTimes(24)
  })

  it('only the instruments asked for load', async () => {
    const { rack } = await liveRack()
    await rack.load(['tabla'])
    expect(net.fn.mock.calls.every((c) => String(c[0]).startsWith('/samples/tabla/'))).toBe(true)
  })

  it('an offline rack reuses the buffers the live rack decoded, without fetching again', async () => {
    const live = new FakeContext()
    tone.state.global = { rawContext: live }
    const liveRack = await startSound(live.asAudio())
    disposers.push(() => liveRack.dispose())
    await liveRack.load(['keys'])
    const fetched = net.fn.mock.calls.length

    const offline = new FakeOfflineContext()
    const offRack = await createInstruments(offline.asAudio())
    await offRack.load(['keys', 'tabla'])
    // keys came from the cache; only tabla was fetched, and decoded on the live context.
    expect(net.fn.mock.calls.length - fetched).toBe(INSTRUMENTS.tabla.samples.length)
    expect(offline.decodeAudioData).not.toHaveBeenCalled()

    const base = offline.nodes.length
    offRack.noteOn(note())
    const [v] = voiceNodes(offline, base)
    expect(v.source.owner).toBe(offline)
    expect((v.source.buffer as FakeBuffer).decodedBy).toBe(live)
  })

  it('with no live rack, an offline rack decodes on its own context', async () => {
    const offline = new FakeOfflineContext()
    tone.state.global = { rawContext: null }
    const rack = await createInstruments(offline.asAudio())
    await rack.load(['guitar'])
    expect(offline.decodeAudioData).toHaveBeenCalledTimes(INSTRUMENTS.guitar.samples.length)
  })

  it('once the live rack is disposed, a later offline rack decodes on its own context', async () => {
    const live = new FakeContext()
    tone.state.global = { rawContext: live }
    ;(await startSound(live.asAudio())).dispose()
    const offline = new FakeOfflineContext()
    const rack = await createInstruments(offline.asAudio())
    await rack.load(['tabla'])
    expect(live.decodeAudioData).not.toHaveBeenCalled()
    expect(offline.decodeAudioData).toHaveBeenCalledTimes(INSTRUMENTS.tabla.samples.length)
  })

  it('a 200 text/html answer (Vite fallback for a missing file) is "sample not found", not a decode error', async () => {
    const { ctx, rack, statuses } = await liveRack()
    const bad = sampleUrl('keys', '060_v2.wav')
    net.html.add(bad)
    await expect(rack.load(['keys'])).rejects.toThrow(/sample not found: .*060_v2\.wav/)
    expect(statuses).toEqual([
      { instrument: 'keys', state: 'loading' },
      {
        instrument: 'keys',
        state: 'error',
        error: `sound: sample not found: ${bad} (answered text/html, not audio)`,
      },
    ])
    // The HTML body never reached decodeAudioData.
    expect(ctx.decodeAudioData).toHaveBeenCalledTimes(INSTRUMENTS.keys.samples.length - 1)

    // Same retry behaviour as a 404: once the file is there, a re-load goes loading -> ready.
    net.html.clear()
    await rack.load(['keys'])
    expect(statuses.slice(2)).toEqual([
      { instrument: 'keys', state: 'loading' },
      { instrument: 'keys', state: 'ready' },
    ])
  })

  it('a failed file is evicted: the retry refetches only it and goes loading -> ready', async () => {
    const { rack, statuses } = await liveRack()
    const bad = sampleUrl('keys', '060_v2.wav')
    net.failing.add(bad)
    await expect(rack.load(['keys'])).rejects.toThrow(
      /sample not found: .*060_v2\.wav \(HTTP 404\)/,
    )
    expect(statuses).toEqual([
      { instrument: 'keys', state: 'loading' },
      { instrument: 'keys', state: 'error', error: `sound: sample not found: ${bad} (HTTP 404)` },
    ])

    net.failing.clear()
    await rack.load(['keys'])
    expect(statuses.slice(2)).toEqual([
      { instrument: 'keys', state: 'loading' },
      { instrument: 'keys', state: 'ready' },
    ])
    const calls = net.fn.mock.calls.map((c) => c[0])
    expect(calls.filter((u) => u === bad)).toHaveLength(2)
    expect(calls).toHaveLength(INSTRUMENTS.keys.samples.length + 1)
  })

  it('a failed decode is evicted too', async () => {
    const { ctx, rack } = await liveRack()
    ctx.decodeAudioData.mockRejectedValueOnce(new Error('EncodingError'))
    await expect(rack.load(['sitar'])).rejects.toThrow('EncodingError')
    await expect(rack.load(['sitar'])).resolves.toBeUndefined()
    expect(net.fn).toHaveBeenCalledTimes(INSTRUMENTS.sitar.samples.length + 1)
  })

  it('a ready instrument keeps sounding, and its voice keeps playing, when another fails', async () => {
    const ctx = new FakeContext()
    tone.state.global = { rawContext: ctx }
    const rack = await startSound(ctx.asAudio())
    disposers.push(() => rack.dispose())
    const statuses: SoundStatus[] = []
    disposers.push(bus.on('sound:status', (s) => statuses.push(s)))
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    try {
      bus.emit('instrument:select', { instrument: 'tabla' })
      await settle()
      const base = ctx.nodes.length
      bus.emit('note:on', note({ id: 't1', instrument: 'tabla', note: 60, time: 5 }))

      net.failing.add(sampleUrl('drumkit', 'kick_v1.wav'))
      bus.emit('instrument:select', { instrument: 'drumkit' })
      await settle()
      expect(statuses.at(-1)).toMatchObject({ instrument: 'drumkit', state: 'error' })

      const [t1] = voiceNodes(ctx, base)
      expect(t1.source.stop).not.toHaveBeenCalled()
      expect(t1.gain.gain.linearRampToValueAtTime).not.toHaveBeenCalled()
      const before = ctx.nodes.length
      bus.emit('note:on', note({ id: 't2', instrument: 'tabla', note: 61 }))
      expect(ctx.nodes.length - before).toBe(3)
      expect(statuses.filter((s) => s.instrument === 'tabla').map((s) => s.state)).toEqual([
        'loading',
        'ready',
      ])
    } finally {
      warn.mockRestore()
    }
  })
})
