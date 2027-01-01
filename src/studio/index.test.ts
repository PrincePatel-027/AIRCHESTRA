import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { InstrumentRack } from '../contracts/api'
import { bus } from '../contracts/bus'
import {
  DEFAULT_BPM,
  DEFAULT_KEY,
  DEFAULT_LOOP_BARS,
  DEFAULT_MIRROR_HANDS,
  DEFAULT_SCALE,
  DEFAULT_TIME_SIG,
  MAX_TRACKS,
} from '../contracts/constants'
import type { Project, TransportState } from '../contracts/types'
import { createStudio } from './index'
import * as storage from './storage'

// Every Tone entry point a studio module could use to reach a context, a clock or a node.
// Reading any other export of this mock throws, so a top-level use of one fails the import.
const tone = vi.hoisted(() => ({
  getTransport: vi.fn(),
  getContext: vi.fn(),
  Offline: vi.fn(),
  setContext: vi.fn(),
  start: vi.fn(),
  now: vi.fn(),
  Context: vi.fn(),
  Gain: vi.fn(),
  Oscillator: vi.fn(),
}))
vi.mock('tone', () => tone)

// Counted after the imports above ran and before any test calls createStudio.
const toneCallsAtImport = Object.values(tone).reduce((sum, fn) => sum + fn.mock.calls.length, 0)

function makeStudio() {
  const raw = {
    currentTime: 3,
    destination: {},
    createGain: vi.fn(() => ({ gain: { value: 1 }, connect: vi.fn(), disconnect: vi.fn() })),
    decodeAudioData: vi.fn(async (data: ArrayBuffer) => ({ duration: data.byteLength })),
    createOscillator: vi.fn(() => ({
      frequency: { value: 0 },
      connect: vi.fn(),
      start: vi.fn(),
      stop: vi.fn(),
    })),
  }
  const ctx = raw as unknown as AudioContext
  const repeats: ((time: number) => void)[] = []
  const clock = {
    context: { rawContext: ctx },
    start: vi.fn(),
    stop: vi.fn(),
    scheduleRepeat: vi.fn((callback: (time: number) => void) => {
      repeats.push(callback)
      return 1
    }),
    clear: vi.fn(),
  }
  tone.getTransport.mockReturnValue(clock)
  // The shape of the L0 rack stub in src/sound/index.ts; L3 cannot import src/sound/.
  const rack = {
    context: ctx,
    output: ctx.destination,
    load: vi.fn(async () => undefined),
    noteOn: vi.fn(),
    noteOff: vi.fn(),
    cancel: vi.fn(),
    bend: vi.fn(),
    control: vi.fn(),
    playAudio: vi.fn(),
    dispose: vi.fn(),
  } satisfies InstrumentRack
  const createInstruments = vi.fn(async () => rack)
  const studio = createStudio(ctx, { rack, createInstruments })
  return { raw, ctx, clock, rack, createInstruments, studio, repeats }
}

let states: TransportState[] = []
let projects: Project[] = []
let unsubscribe: VoidFunction[] = []

beforeEach(() => {
  vi.clearAllMocks()
  states = []
  projects = []
  unsubscribe = [
    bus.on('transport:state', (state) => states.push(state)),
    bus.on('project:changed', (project) => projects.push(project)),
  ]
})

afterEach(() => {
  for (const off of unsubscribe) off()
  vi.restoreAllMocks()
})

describe('createStudio', () => {
  it('builds no Tone node, context or clock when the studio modules are imported', () => {
    expect(toneCallsAtImport).toBe(0)
  })

  it('captures the Tone Transport once and never creates or starts a context', () => {
    const h = makeStudio()
    h.studio.setMetronome(true)
    h.studio.play()
    h.studio.setBpm(90)
    h.studio.stop()

    expect(tone.getTransport).toHaveBeenCalledTimes(1)
    for (const fn of [
      tone.getContext,
      tone.setContext,
      tone.start,
      tone.now,
      tone.Context,
      tone.Gain,
      tone.Oscillator,
    ]) {
      expect(fn).not.toHaveBeenCalled()
    }
    expect(h.clock.start).toHaveBeenCalledTimes(1)
    expect(h.clock.stop).toHaveBeenCalledTimes(1)
  })

  it('refuses a Tone Transport that is not on the app context', () => {
    const h = makeStudio()
    tone.getTransport.mockReturnValue({ ...h.clock, context: { rawContext: {} } })

    expect(() =>
      createStudio(h.ctx, { rack: h.rack, createInstruments: h.createInstruments }),
    ).toThrow('not on the app AudioContext')
  })

  it('starts with the default transport and an in-memory project', () => {
    const h = makeStudio()

    expect(h.studio.getTransport()).toEqual({
      playing: false,
      recording: false,
      bpm: DEFAULT_BPM,
      timeSig: DEFAULT_TIME_SIG,
      loopBars: DEFAULT_LOOP_BARS,
      key: DEFAULT_KEY,
      scale: DEFAULT_SCALE,
      mirrorHands: DEFAULT_MIRROR_HANDS,
      loopStart: 3, // ctx.currentTime when the studio was created
      // CONTRACTS loopDuration; 4 bars x 4 beats x 0.625 s = 10 s with today's defaults.
      loopDuration:
        (DEFAULT_LOOP_BARS * DEFAULT_TIME_SIG[0] * (4 / DEFAULT_TIME_SIG[1]) * 60) / DEFAULT_BPM,
    })
    expect(h.studio.getProject()).toMatchObject({
      bpm: DEFAULT_BPM,
      key: DEFAULT_KEY,
      scale: DEFAULT_SCALE,
      timeSig: DEFAULT_TIME_SIG,
      loopBars: DEFAULT_LOOP_BARS,
      mirrorHands: DEFAULT_MIRROR_HANDS,
      tracks: [],
    })
    expect(h.studio.getStorageStatus()).toEqual({ state: 'opening' })
    expect(states).toHaveLength(0)
    expect(projects).toHaveLength(0)
  })

  it('routes transport and track calls, emitting each event once', () => {
    const h = makeStudio()

    h.studio.setMirrorHands(true)
    expect(states.map((s) => [s.mirrorHands, s.loopStart])).toEqual([[true, 3]])
    expect(h.studio.getProject().mirrorHands).toBe(true)

    h.studio.setKey('G', 'yaman')
    h.studio.setTimeSig([3, 4])
    h.studio.setLoopBars(2)
    expect(states).toHaveLength(4)
    expect(h.studio.getTransport()).toEqual(states.at(-1))
    expect(h.studio.getTransport()).toMatchObject({ key: 'G', scale: 'yaman', loopBars: 2 })

    projects = []
    const track = h.studio.addTrack('tabla', 'Theka')
    if (!track) throw new Error('addTrack returned null below MAX_TRACKS')
    h.studio.armTrack(track.id) // no payload carries the armed track, so nothing is emitted
    h.studio.setMuted(track.id, true)
    h.studio.setVolume(track.id, 0.5)
    h.studio.renameTrack(track.id, 'Bols')
    expect(projects).toHaveLength(4)
    expect(h.studio.getProject().tracks).toMatchObject([
      { id: track.id, instrument: 'tabla', name: 'Bols', muted: true, volume: 0.5 },
    ])

    h.studio.removeTrack(track.id)
    expect(h.studio.getProject().tracks).toEqual([])
    expect(projects).toHaveLength(5)
    expect(projects.at(-1)).toBe(h.studio.getProject())
    expect(states).toHaveLength(4) // track calls never emit transport:state

    for (let i = 0; i < MAX_TRACKS; i++) expect(h.studio.addTrack('keys')).not.toBeNull()
    expect(h.studio.addTrack('keys')).toBeNull()
  })

  it('records, overdubs and undoes one take at a time through the Studio', () => {
    const h = makeStudio()
    const track = h.studio.addTrack('keys')
    if (!track) throw new Error('addTrack returned null below MAX_TRACKS')
    h.studio.armTrack(track.id)
    const notesOf = () => h.studio.getProject().tracks[0]?.notes.map((n) => n.id)
    const keyOn = (id: string, time: number) =>
      bus.emit('note:on', {
        id,
        instrument: 'keys',
        note: 60,
        velocity: 0.5,
        time,
        source: 'keyboard',
      })
    states = []

    h.studio.setRecording(true) // stopped: it also starts playing; ctx time 3 + 0.1 start delay
    expect(states).toHaveLength(1)
    expect(states[0]).toMatchObject({ playing: true, recording: true, loopStart: 3.1 })
    keyOn('a', 4.1) // loop time 4.1 - 3.1 = 1.0
    keyOn('b', 4.6)
    h.studio.setRecording(false)
    keyOn('not-recorded', 5)
    h.studio.setRecording(true)
    keyOn('c', 5.1) // loop time 2.0
    h.studio.setRecording(false)
    expect(notesOf()).toEqual(['a', 'b', 'c'])
    expect(h.studio.getProject().tracks[0]?.notes.map((n) => n.offset)).toEqual([1, 1.5, 2])

    projects = []
    h.studio.undoLastTake(track.id)
    expect(notesOf()).toEqual(['a', 'b'])
    expect(projects).toHaveLength(1)
    h.studio.undoLastTake(track.id)
    expect(notesOf()).toEqual([])
    h.studio.undoLastTake(track.id) // nothing left: no event
    expect(projects).toHaveLength(2)
    expect(() => h.studio.undoLastTake('missing')).toThrow('no track with id missing')
  })

  it('stops recording when the transport stops, and stop ends the take', () => {
    const h = makeStudio()
    const track = h.studio.addTrack('keys')
    if (!track) throw new Error('addTrack returned null below MAX_TRACKS')
    h.studio.armTrack(track.id)
    h.studio.setRecording(true)
    bus.emit('note:on', {
      id: 'a',
      instrument: 'keys',
      note: 60,
      velocity: 0.5,
      time: 4,
      source: 'gesture',
    })

    h.studio.stop()

    expect(h.studio.getTransport()).toMatchObject({ playing: false, recording: false })
    h.studio.undoLastTake(track.id)
    expect(h.studio.getProject().tracks[0]?.notes).toEqual([])
  })

  it('adds notes as one take and rejects a vocal track or repeated ids', () => {
    const h = makeStudio()
    const keys = h.studio.addTrack('keys')
    const vocal = h.studio.addTrack('vocal')
    if (!keys || !vocal) throw new Error('addTrack returned null below MAX_TRACKS')
    const note = (id: string, offset: number) => ({
      id,
      note: 60,
      velocity: 1,
      offset,
      recordedOffset: offset,
    })
    projects = []

    h.studio.addNotes(keys.id, [note('h1', 0), note('h2', 0.5)])
    h.studio.addNotes(keys.id, [])

    expect(projects).toHaveLength(1)
    expect(h.studio.getProject().tracks[0]?.notes.map((n) => n.id)).toEqual(['h1', 'h2'])
    expect(() => h.studio.addNotes(keys.id, [note('h1', 1)])).toThrow('unique')
    expect(() => h.studio.addNotes(keys.id, [note('x', 1), note('x', 2)])).toThrow('unique')
    expect(() => h.studio.addNotes(vocal.id, [note('v', 0)])).toThrow('holds a clip')
    h.studio.undoLastTake(keys.id)
    expect(h.studio.getProject().tracks[0]?.notes).toEqual([])
  })

  it('quantizes from the recorded offset at the current bpm and emits once', () => {
    const h = makeStudio()
    const track = h.studio.addTrack('keys')
    if (!track) throw new Error('addTrack returned null below MAX_TRACKS')
    // 96 bpm: a sixteenth is 60 / 96 / 4 = 0.15625 s. 0.3125 / 0.15625 = 2 is on the grid; 0.25 is
    // 1.6 sixteenths, so it rounds to 2 and snaps to 0.3125 (0.0625 later).
    h.studio.addNotes(track.id, [
      { id: 'a', note: 60, velocity: 1, offset: 0.25, recordedOffset: 0.25 },
      { id: 'b', note: 62, velocity: 1, offset: 0.3125, recordedOffset: 0.3125 },
    ])
    projects = []

    h.studio.quantize(track.id, 0.5)

    const half = h.studio.getProject().tracks[0]
    expect(projects).toHaveLength(1)
    expect(half?.quantize).toBe(0.5)
    expect(half?.notes.map((n) => n.offset)).toEqual([0.28125, 0.3125]) // 0.25 + 0.5 x 0.0625
    h.studio.quantize(track.id, 0)
    expect(h.studio.getProject().tracks[0]?.notes.map((n) => n.offset)).toEqual([0.25, 0.3125])
    expect(h.studio.getProject().tracks[0]?.quantize).toBe(0)
    expect(() => h.studio.quantize(track.id, 2)).toThrow(RangeError)
    expect(() => h.studio.quantize('missing', 1)).toThrow('no track with id missing')
    expect(projects).toHaveLength(2)
  })

  it('plays the stored notes each cycle through the transport windows, honouring mute and volume', () => {
    const h = makeStudio()
    const ons: { id: string; time: number; gain?: number; source: string }[] = []
    unsubscribe.push(bus.on('note:on', (e) => ons.push(e)))
    const track = h.studio.addTrack('keys')
    if (!track) throw new Error('addTrack returned null below MAX_TRACKS')
    // 96 bpm: a beat is 0.625 s, the 4-bar loop is 10 s. play() at ctx time 3 starts at 3.1.
    h.studio.addNotes(track.id, [
      { id: 'a', note: 60, velocity: 1, offset: 1.5, recordedOffset: 1.5 },
    ])
    h.studio.setVolume(track.id, 0.5)
    h.studio.play()
    const [tick] = h.repeats

    tick?.(4.4) // window [3.1, 4.5): the note is at 3.1 + 1.5 = 4.6, not yet
    tick?.(4.55) // window [4.5, 4.65): it is
    h.studio.setMuted(track.id, true)
    tick?.(14.55) // window [4.65, 14.65) holds the cycle-1 note at 14.6, but the track is muted
    h.studio.setMuted(track.id, false)
    h.studio.setVolume(track.id, 1)
    tick?.(24.55) // window [14.65, 24.65) holds the cycle-2 note at 24.6

    expect(ons.map((e) => [e.id, e.gain, e.source])).toEqual([
      [`loop:${track.id}:a:0`, 0.5, 'loop'],
      [`loop:${track.id}:a:2`, 1, 'loop'],
    ])
    expect(ons[0]?.time).toBeCloseTo(4.6, 9)
    expect(ons[1]?.time).toBeCloseTo(24.6, 9)
  })

  it('stores a vocal clip, keeps the raw take when none is passed, and decodes it once', async () => {
    const h = makeStudio()
    const vocal = h.studio.addTrack('vocal')
    const keys = h.studio.addTrack('keys')
    if (!vocal || !keys) throw new Error('addTrack returned null below MAX_TRACKS')
    const blob = (size: number) => new Blob([new Uint8Array(size)], { type: 'audio/wav' })
    const raw = { audio: blob(4), offset: 0, duration: 1 }
    const corrected = { audio: blob(6), offset: 0, duration: 1 }
    projects = []

    h.studio.setClip(vocal.id, raw, raw)
    h.studio.setClip(vocal.id, corrected) // pitch correction returns a new clip; the raw take stays

    expect(projects).toHaveLength(2)
    expect(h.studio.getProject().tracks[0]).toMatchObject({ clip: corrected, rawClip: raw })
    expect(() => h.studio.setClip(keys.id, raw)).toThrow('only a vocal track')
    expect(() => h.studio.setClip('missing', raw)).toThrow('no track with id missing')
    await vi.waitFor(() => expect(h.raw.decodeAudioData).toHaveBeenCalledTimes(2))
  })

  it('rescales stored notes, raw timing and bends but leaves vocal audio in seconds', () => {
    const { studio: s } = makeStudio()
    s.setBpm(120)
    const keys = s.addTrack('keys')!
    const vocal = s.addTrack('vocal')!
    const clip = { audio: new Blob(['sample']), offset: 0.4, duration: 1 }
    s.setClip(vocal.id, clip, clip)
    s.addNotes(keys.id, [
      {
        id: 'a',
        note: 60,
        velocity: 1,
        offset: 0.25,
        recordedOffset: 0.3,
        duration: 0.5,
        bends: [{ at: 0.125, semitones: 1 }],
      },
    ])
    const before = s.getProject()
    s.setBpm(60)
    expect(s.getProject().tracks[0].notes[0]).toMatchObject({
      offset: 0.5,
      recordedOffset: 0.6,
      duration: 1,
      bends: [{ at: 0.25, semitones: 1 }],
    })
    expect(before.tracks[0].notes[0].duration).toBe(0.5)
    expect(s.getProject().tracks[1]).toMatchObject({ clip, rawClip: clip })
  })

  it('switches sessions, clears arming and undo and isolates instrument failures', async () => {
    const { studio: s, rack } = makeStudio()
    const first = s.getProject().id
    const keys = s.addTrack('keys')!
    s.addTrack('tabla')
    s.addTrack('keys')
    s.armTrack(keys.id)
    s.addNotes(keys.id, [{ id: 'take', note: 60, velocity: 1, offset: 0, recordedOffset: 0 }])
    s.setRecording(true)
    s.setMirrorHands(true)
    s.newProject('Second')
    expect(s.getTransport()).toMatchObject({ playing: false, recording: false, mirrorHands: false })
    expect(s.getProject().tracks).toHaveLength(0)
    const second = s.getProject().id
    expect(await s.listProjects()).toHaveLength(2)
    expect(s.getStorageStatus().state).toBe('memory')
    rack.load.mockRejectedValueOnce(new Error('failed set'))
    await s.loadProject(first)
    expect(rack.load.mock.calls).toEqual([[['keys']], [['tabla']]])
    expect(s.getTransport().mirrorHands).toBe(true)
    s.undoLastTake(keys.id)
    expect(s.getProject().tracks[0].notes).toHaveLength(1)
    await s.deleteProject(second)
    expect(await s.listProjects()).toHaveLength(1)
    await expect(s.exportAudio(0)).rejects.toThrow(RangeError)
    s.setExportCanvas({} as HTMLCanvasElement)
    const video = await s.exportVideo(1)
    expect([video.type, video.size]).toEqual(['video/webm', 0])
  })

  it.each(['memory', 'quota'])('exports the active unsaved notes in %s mode', async (state) => {
    const db: storage.Database = {
      get: async () => {
        if (state === 'memory') throw new Error('denied')
        return undefined
      },
      setMany: async () => {
        throw new DOMException('disk full', 'QuotaExceededError')
      },
      keys: async () => [],
      getMany: async () => [],
      delMany: async () => undefined,
    }
    const store = storage.createStorage(db)
    vi.spyOn(storage, 'createStorage').mockReturnValueOnce(store)
    const h = makeStudio()
    const s = h.studio
    await s.listProjects()
    expect(s.getStorageStatus().state).toBe(state)
    s.setLoopBars(1)
    s.setBpm(120)
    const t = s.addTrack('keys')!
    s.addNotes(t.id, [{ id: 'x', note: 62, offset: 0.125, recordedOffset: 0.125, velocity: 0.8 }])
    tone.Offline.mockImplementationOnce(async (cb) => {
      await cb({ rawContext: {} })
      const channel = new Float32Array(4 * 48000)
      channel[6000] = 0.75
      return { getChannelData: () => channel }
    })
    const file = await s.exportAudio(1)
    expect(h.rack.noteOn).toHaveBeenCalledWith(expect.objectContaining({ note: 62, time: 0.125 }))
    expect(new DataView(await file.arrayBuffer()).getInt16(44 + 6000 * 4, true)).toBe(24575)
    expect(s.getProject().tracks[0].notes).toHaveLength(1)
  })
})
