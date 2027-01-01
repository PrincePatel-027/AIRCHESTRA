import { afterEach, expect, it, vi } from 'vitest'
import type { InstrumentRack } from '../contracts/api'
import { bus } from '../contracts/bus'
import { SAMPLE_RATE } from '../contracts/constants'
import type { Track } from '../contracts/types'
import { encodeWav } from './wav'
import { exportAudio } from './export-audio'

const tone = vi.hoisted(() => ({ Offline: vi.fn(), getContext: vi.fn(), setContext: vi.fn() }))
vi.mock('tone', () => tone)
afterEach(() => {
  vi.resetAllMocks()
  vi.unstubAllGlobals()
})

it('matches the §7.5 mono golden bytes and saturates interleaved stereo', async () => {
  const mono = await encodeWav([Float32Array.of(0, 0.5, -0.5, 1, -1)], 48000).arrayBuffer()
  expect(mono.byteLength).toBe(54)
  expect(new DataView(mono).getUint32(4, true)).toBe(46)
  expect([...new Uint8Array(mono, 44)]).toEqual([0, 0, 0, 64, 0, 192, 255, 127, 0, 128])
  const stereo = await encodeWav(
    [Float32Array.of(-2, 0), Float32Array.of(2, -0.5)],
    48000,
  ).arrayBuffer()
  expect([...new Uint8Array(stereo, 44)]).toEqual([0, 128, 255, 127, 0, 0, 0, 192])
})

function setup() {
  const note = {
    id: 'hit',
    note: 60,
    offset: 0.25,
    recordedOffset: 0.25,
    velocity: 0.8,
    duration: 0.5,
    bends: [{ at: 0.125, semitones: 1 }],
  }
  const track: Track = {
    id: 'a',
    name: 'A',
    instrument: 'keys',
    muted: false,
    volume: 0.4,
    quantize: 0,
    notes: [note, { ...note, id: 'outside', offset: 2 }],
  }
  const audio = new Blob(['fixture'])
  const buffer = {} as AudioBuffer
  const tracks: Track[] = [
    track,
    { ...track, id: 'b', instrument: 'tabla', muted: true },
    {
      ...track,
      id: 'v',
      instrument: 'vocal',
      notes: [],
      clip: { audio, duration: 0.2, offset: 0.1 },
    },
  ]
  const clips = {
    peek: vi.fn(() => buffer),
    prefetch: vi.fn(async (): Promise<AudioBuffer | undefined> => buffer),
  }
  const rack = {
    load: vi.fn(),
    noteOn: vi.fn(),
    noteOff: vi.fn(),
    bend: vi.fn(),
    playAudio: vi.fn(),
    dispose: vi.fn(),
  }
  const createInstruments = vi.fn(async () => rack as unknown as InstrumentRack)
  // One 4/4 bar at 120 BPM = 2s. Two cycles + 2s tail = 6s.
  const render = (loops = 2) =>
    exportAudio({ tracks, loops, loopDuration: 2, clips, createInstruments })
  const channel = new Float32Array(SAMPLE_RATE * 6)
  channel[12000] = 0.5
  const output = { getChannelData: (i: number) => (i ? new Float32Array(channel.length) : channel) }
  const rawContext = {}
  tone.Offline.mockImplementation(async (callback) => {
    await callback({ rawContext })
    return output
  })
  return { tracks, rack, clips, buffer, render, output, createInstruments, rawContext }
}

it('renders only the audible tracks, including bends, releases and cached clips, without live bus traffic', async () => {
  const { render, rack, buffer, createInstruments, rawContext } = setup()
  const live = vi.fn()
  const off = bus.on('note:on', live)
  try {
    const wav = await render()
    expect(live).not.toHaveBeenCalled()
    expect(wav.type).toBe('audio/wav')
    const bytes = new DataView(await wav.arrayBuffer())
    expect(bytes.byteLength).toBe(44 + 6 * 48000 * 4)
    expect(bytes.getUint16(22, true)).toBe(2)
    expect(bytes.getUint32(24, true)).toBe(48000)
    expect(bytes.getUint16(34, true)).toBe(16)
    expect(bytes.getInt16(44 + 12000 * 4, true)).toBe(16384)
    expect(tone.Offline).toHaveBeenCalledWith(expect.any(Function), 6, 2, 48000)
    expect(createInstruments).toHaveBeenCalledWith(rawContext)
    expect(rack.load).toHaveBeenCalledWith(['keys'])
    expect(rack.noteOn.mock.calls.map(([e]) => [e.time, e.gain])).toEqual([
      [0.25, 0.4],
      [2.25, 0.4],
    ])
    expect(rack.noteOff.mock.calls.map(([e]) => e.time)).toEqual([0.75, 2.75])
    expect(rack.bend.mock.calls.map(([e]) => e.time)).toEqual([0.375, 2.375])
    expect(rack.playAudio.mock.calls).toEqual([
      [buffer, 0.1, 0.4],
      [buffer, 2.1, 0.4],
    ])
    expect(rack.dispose).toHaveBeenCalledOnce()
  } finally {
    off()
  }
})

it('flushes a final-cycle note:off into the WAV tail without live bus traffic', async () => {
  const { tracks, rack, render, rawContext } = setup()
  tracks[0].notes = [
    {
      id: 'tail',
      note: 60,
      offset: 1.75,
      recordedOffset: 1.75,
      velocity: 0.8,
      duration: 0.5,
    },
  ]
  const channel = new Float32Array(SAMPLE_RATE * 4) // one 2 s loop + the 2 s export tail
  channel[100] = 0.25 // non-silent render, so the fallback does not run
  const output = { getChannelData: () => channel }
  tone.Offline.mockImplementation(async (callback) => {
    await callback({ rawContext })
    return output
  })
  const liveOff = vi.fn()
  const off = bus.on('note:off', liveOff)
  try {
    await render(1)
  } finally {
    off()
  }

  expect(rack.noteOn.mock.calls.map(([e]) => e.time)).toEqual([1.75])
  // The onset window ends at 2.0, but the due release is 2.25 in the export tail.
  expect(rack.noteOff.mock.calls.map(([e]) => e.time)).toEqual([2.25])
  expect(liveOff).not.toHaveBeenCalled()
})

it.each(['silence', 'exception'])(
  'retries %s on a native offline context and releases both racks',
  async (mode) => {
    const { render, rack, output } = setup()
    const live = {}
    let current = live
    tone.getContext.mockImplementation(() => current)
    tone.setContext.mockImplementation((c) => {
      current = c
    })
    tone.Offline.mockImplementation(async (cb) => {
      current = {}
      await cb({ rawContext: {} })
      if (mode === 'exception') throw new Error('render failed')
      return { getChannelData: () => new Float32Array(6 * 48000) }
    })
    vi.stubGlobal(
      'OfflineAudioContext',
      class {
        constructor(config: unknown) {
          expect(config).toEqual({ numberOfChannels: 2, sampleRate: 48000, length: 288000 })
          expect(current).toBe(live)
        }
        async startRendering() {
          return output
        }
      },
    )
    await expect(render()).resolves.toBeInstanceOf(Blob)
    expect(rack.dispose).toHaveBeenCalledTimes(2)
    expect(rack.noteOn).toHaveBeenCalledTimes(4)
  },
)

it('rejects invalid counts and undecodable clips before rendering', async () => {
  const { render, clips } = setup()
  for (const count of [0, -1, 1.1, Infinity, Number.MAX_SAFE_INTEGER])
    await expect(render(count)).rejects.toThrow()
  clips.prefetch.mockResolvedValue(undefined)
  await expect(render()).rejects.toThrow(/clip/)
  expect(tone.Offline).not.toHaveBeenCalled()
})

it('freezes mix choices before awaiting clips and rejects an overlapping Tone render', async () => {
  const { tracks, rack, render } = setup()
  const pending = render()
  tracks[0].muted = true
  tracks[0].volume = 0.1
  await expect(render()).rejects.toThrow(/already/)
  await pending
  expect(rack.noteOn.mock.calls.map(([event]) => event.gain)).toEqual([0.4, 0.4])
})

it('propagates failure of both renders, releases resources and permits retry', async () => {
  const { render, rack } = setup()
  vi.stubGlobal('OfflineAudioContext', class {})
  rack.load.mockRejectedValue(new Error('missing sample'))
  await expect(render()).rejects.toThrow('missing sample')
  expect(rack.dispose).toHaveBeenCalledTimes(2)
  rack.load.mockResolvedValue(undefined)
  await expect(render()).resolves.toBeInstanceOf(Blob)
})

it('accepts an intentionally silent mix and skips muted clip decoding', async () => {
  const { tracks, render, clips, rack, output } = setup()
  tracks.forEach((t) => {
    t.muted = true
  })
  output.getChannelData(0).fill(0)
  const data = await (await render()).arrayBuffer()
  expect(new Uint8Array(data, 44).every((byte) => byte === 0)).toBe(true)
  expect(clips.prefetch).not.toHaveBeenCalled()
  expect(rack.noteOn).not.toHaveBeenCalled()
  expect(tone.Offline).toHaveBeenCalledOnce()
})

it('advances the offline clock before scheduling later attacks beyond the rack capacity', async () => {
  const { tracks, render, rack, output } = setup()
  const first = tracks[0].notes[0]
  tracks[0].notes = Array.from({ length: 20 }, (_, i) => ({
    ...first,
    id: String(i),
    offset: i / 10 + 0.025,
  }))
  const batches: number[] = []
  let finish: (result: typeof output) => void
  vi.stubGlobal(
    'OfflineAudioContext',
    class {
      async suspend() {
        batches.push(rack.noteOn.mock.calls.length)
      }
      startRendering() {
        return new Promise<typeof output>((resolve) => {
          finish = resolve
        })
      }
      async resume() {
        if (rack.noteOn.mock.calls.length === 40) finish(output)
      }
    },
  )
  await render()
  expect(tone.Offline).not.toHaveBeenCalled()
  expect(batches).toEqual(Array.from({ length: 39 }, (_, i) => i + 1))
  expect(rack.noteOn).toHaveBeenCalledTimes(40)
  expect(rack.noteOff).toHaveBeenCalledTimes(40)
  expect(Math.max(...rack.noteOff.mock.calls.map(([e]) => e.time))).toBeCloseTo(4.425, 9)
  expect(rack.dispose).toHaveBeenCalledOnce()
})
