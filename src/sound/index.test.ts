import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { bus } from '../contracts/bus'
import type { SoundStatus } from '../contracts/types'
import { FakeContext } from './fake-audio.test-helper'

const tone = vi.hoisted(() => {
  const state: { global: { rawContext: unknown } } = { global: { rawContext: null } }
  return {
    state,
    getContext: vi.fn(() => state.global),
    OfflineContext: vi.fn(),
    Context: vi.fn(),
    start: vi.fn(),
  }
})
vi.mock('tone', () => ({
  getContext: tone.getContext,
  OfflineContext: tone.OfflineContext,
  Context: tone.Context,
  start: tone.start,
}))

const loader = vi.hoisted(() => ({
  loadInstrumentSet: vi.fn<(id: string, ctx: unknown) => Promise<void>>(async () => undefined),
}))
vi.mock('./loader', () => loader)

const audioContextCtor = vi.fn()
let sound: typeof import('./index')

beforeAll(async () => {
  vi.stubGlobal('AudioContext', audioContextCtor)
  vi.stubGlobal('OfflineAudioContext', audioContextCtor)
  // Before startSound runs, nothing is built and nothing listens.
  sound = await import('./index')
  bus.emit('instrument:select', { instrument: 'tabla' })
})

const disposers: (() => void)[] = []
afterEach(() => {
  while (disposers.length) disposers.pop()?.()
  loader.loadInstrumentSet.mockReset()
  loader.loadInstrumentSet.mockResolvedValue(undefined)
})

async function live() {
  const ctx = new FakeContext()
  tone.state.global = { rawContext: ctx }
  const rack = await sound.startSound(ctx.asAudio())
  disposers.push(() => rack.dispose())
  const statuses: SoundStatus[] = []
  disposers.push(bus.on('sound:status', (s) => statuses.push(s)))
  return { ctx, rack, statuses }
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

describe('module import', () => {
  it('has no top-level side effects: no Tone context, no AudioContext, no subscriptions', () => {
    expect(tone.getContext).not.toHaveBeenCalled()
    expect(tone.Context).not.toHaveBeenCalled()
    expect(tone.start).not.toHaveBeenCalled()
    expect(audioContextCtor).not.toHaveBeenCalled()
    expect(loader.loadInstrumentSet).not.toHaveBeenCalled()
  })
})

describe('startSound', () => {
  it('builds the live rack on ctx', async () => {
    const { ctx, rack } = await live()
    expect(rack.context).toBe(ctx)
    expect(rack.output).toBe(ctx.nodes[0])
    expect(tone.Context).not.toHaveBeenCalled()
    expect(tone.start).not.toHaveBeenCalled()
  })

  it('routes control events to the rack (the matching channel gain moves)', async () => {
    const { ctx } = await live()
    bus.emit('control', { instrument: 'tabla', param: 'volume', value: 0.5, time: 1 })
    const moved = ctx.nodes.filter((n) => n.gain.setTargetAtTime.mock.calls.length > 0)
    expect(moved).toHaveLength(1)
    expect(moved[0].gain.setTargetAtTime.mock.calls[0][0]).toBe(0.5)
  })

  it('subscribes note:on/off/cancel/bend: a cancel or bend of an unknown note is harmless', async () => {
    const { ctx } = await live()
    const before = ctx.nodes.length
    expect(() => {
      bus.emit('note:on', {
        id: 'a',
        instrument: 'keys',
        note: 60,
        velocity: 0.8,
        time: 0,
        source: 'keyboard',
      })
      bus.emit('note:off', { id: 'a', time: 0.1 })
      bus.emit('note:cancel', { id: 'unknown', time: 0 })
      bus.emit('note:bend', { instrument: 'sitar', noteId: 'unknown', semitones: 2, time: 0 })
      bus.emit('note:bend', { instrument: 'sitar', semitones: 2, time: 0 })
    }).not.toThrow()
    expect(ctx.nodes).toHaveLength(before)
  })

  it('instrument:select loads that instrument with loading then ready', async () => {
    const { ctx, statuses } = await live()
    bus.emit('instrument:select', { instrument: 'keys' })
    await settle()
    expect(loader.loadInstrumentSet).toHaveBeenCalledWith('keys', ctx)
    expect(statuses).toEqual([
      { instrument: 'keys', state: 'loading' },
      { instrument: 'keys', state: 'ready' },
    ])
  })

  it('a double select while loading shares one load', async () => {
    const { statuses } = await live()
    bus.emit('instrument:select', { instrument: 'drumkit' })
    bus.emit('instrument:select', { instrument: 'drumkit' })
    await settle()
    expect(loader.loadInstrumentSet).toHaveBeenCalledTimes(1)
    expect(statuses.map((s) => s.state)).toEqual(['loading', 'ready'])
  })

  it('a load rejection becomes sound:status error, not an unhandled rejection, and a re-select retries', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const unhandled = vi.fn()
    process.on('unhandledRejection', unhandled)
    try {
      const { statuses } = await live()
      loader.loadInstrumentSet.mockRejectedValueOnce(new Error('fetch failed'))
      bus.emit('instrument:select', { instrument: 'tabla' })
      await settle()
      expect(statuses).toEqual([
        { instrument: 'tabla', state: 'loading' },
        { instrument: 'tabla', state: 'error', error: 'fetch failed' },
      ])

      bus.emit('instrument:select', { instrument: 'tabla' })
      await settle()
      expect(loader.loadInstrumentSet).toHaveBeenCalledTimes(2)
      expect(statuses.slice(2)).toEqual([
        { instrument: 'tabla', state: 'loading' },
        { instrument: 'tabla', state: 'ready' },
      ])
      expect(unhandled).not.toHaveBeenCalled()
    } finally {
      process.off('unhandledRejection', unhandled)
      warn.mockRestore()
    }
  })

  it('dispose unsubscribes the rack from the bus', async () => {
    const { rack } = await live()
    rack.dispose()
    bus.emit('instrument:select', { instrument: 'keys' })
    await settle()
    expect(loader.loadInstrumentSet).not.toHaveBeenCalled()
  })

  it('createInstruments never emits sound:status', async () => {
    const ctx = new FakeContext()
    tone.state.global = { rawContext: ctx }
    const statuses: SoundStatus[] = []
    disposers.push(bus.on('sound:status', (s) => statuses.push(s)))
    const rack = await sound.createInstruments(ctx.asAudio())
    await rack.load(['keys'])
    expect(statuses).toEqual([])
  })
})
