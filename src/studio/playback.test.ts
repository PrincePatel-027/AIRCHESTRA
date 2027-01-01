import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { bus } from '../contracts/bus'
import type {
  NoteEvent,
  NoteOff,
  PitchBend,
  Project,
  Track,
  TrackNote,
  VocalClip,
} from '../contracts/types'
import { createPlayback } from './playback'

// Loop under test: loopStart 12.0 s, 2 bars of 4/4 at 120 bpm, so loopDuration is 4.0 s and
// cycle 0 is [12, 16), cycle 1 is [16, 20). Every time is a multiple of 0.125: exact arithmetic.
const LOOP_START = 12
const LOOP_DURATION = 4
const STEP = 0.125 // one window; PLAYBACK_WINDOW_S is 0.1 s, any width works for the maths

const note = (id: string, offset: number, extra: Partial<TrackNote> = {}): TrackNote => ({
  id,
  note: 60,
  velocity: 0.75,
  offset,
  recordedOffset: offset,
  ...extra,
})

const track = (id: string, extra: Partial<Track> = {}): Track => ({
  id,
  name: id,
  instrument: 'keys',
  notes: [],
  quantize: 0,
  muted: false,
  volume: 1,
  ...extra,
})

function makeHarness(tracks: Track[]) {
  const project: { current: Project } = {
    current: {
      id: 'p1',
      name: 'Test',
      bpm: 120,
      key: 'C',
      scale: 'major',
      timeSig: [4, 4],
      loopBars: 2,
      mirrorHands: false,
      tracks,
      createdAt: 0,
      updatedAt: 0,
    },
  }
  const loop = { loopStart: LOOP_START, loopDuration: LOOP_DURATION }
  const buffers = new Map<Blob, AudioBuffer>()
  const clips = {
    peek: vi.fn((blob: Blob) => buffers.get(blob)),
    prefetch: vi.fn(async (blob: Blob) => buffers.get(blob)),
  }
  const rack = { playAudio: vi.fn() }
  const playback = createPlayback({ project, loop: () => loop, clips, rack })
  // Runs contiguous windows [from, from + STEP) ... up to `to`, like Tone's repeat would.
  const run = (from: number, to: number, between?: (windowStart: number) => void) => {
    for (let start = from; start < to; start += STEP) {
      between?.(start)
      playback.window(start, start + STEP)
    }
  }
  const setTrack = (id: string, patch: Partial<Track>) => {
    project.current = {
      ...project.current,
      tracks: project.current.tracks.map((t) => (t.id === id ? { ...t, ...patch } : t)),
    }
  }
  return { project, loop, buffers, clips, rack, playback, run, setTrack }
}

let ons: NoteEvent[] = []
let offs: NoteOff[] = []
let bends: PitchBend[] = []
let unsubscribe: VoidFunction[] = []

beforeEach(() => {
  ons = []
  offs = []
  bends = []
  unsubscribe = [
    bus.on('note:on', (e) => ons.push(e)),
    bus.on('note:off', (e) => offs.push(e)),
    bus.on('note:bend', (e) => bends.push(e)),
  ]
})

afterEach(() => {
  for (const off of unsubscribe) off()
})

describe('playback', () => {
  it('emits each note once per cycle as a loop note:on with the track volume as gain', () => {
    const h = makeHarness([
      track('t1', { volume: 0.5, notes: [note('n1', 1.5, { note: 64, velocity: 0.25 })] }),
    ])

    h.run(12, 18) // cycle 0 = [12, 16), cycle 1 = [16, 20): notes at 12 + 1.5 and 16 + 1.5

    expect(ons.map((e) => [e.id, e.time])).toEqual([
      ['loop:t1:n1:0', 13.5],
      ['loop:t1:n1:1', 17.5],
    ])
    for (const e of ons) {
      expect(e).toMatchObject({
        instrument: 'keys',
        note: 64,
        velocity: 0.25,
        gain: 0.5,
        source: 'loop',
      })
    }
    expect(offs).toEqual([])
    expect(bends).toEqual([])
  })

  it('emits the note:off at offset + duration and each bend at offset + at, with the note id', () => {
    const h = makeHarness([
      track('t1', {
        instrument: 'sitar',
        notes: [
          note('n1', 1.5, {
            duration: 0.25,
            bends: [
              { at: 0.125, semitones: 1 },
              { at: 0.25, semitones: -0.5 },
            ],
          }),
        ],
      }),
    ])

    h.run(12, 18)

    // Cycle 0: note 13.5, off 13.5 + 0.25 = 13.75, bends 13.625 and 13.75. Cycle 1 adds 4.
    expect(offs.map((e) => [e.id, e.time])).toEqual([
      ['loop:t1:n1:0', 13.75],
      ['loop:t1:n1:1', 17.75],
    ])
    expect(bends.map((e) => [e.noteId, e.instrument, e.semitones, e.time])).toEqual([
      ['loop:t1:n1:0', 'sitar', 1, 13.625],
      ['loop:t1:n1:0', 'sitar', -0.5, 13.75],
      ['loop:t1:n1:1', 'sitar', 1, 17.625],
      ['loop:t1:n1:1', 'sitar', -0.5, 17.75],
    ])
  })

  it('covers the start of the next cycle in a window that crosses the loop end', () => {
    const h = makeHarness([
      track('t1', { notes: [note('late', 3.875), note('first', 0), note('mid', 1)] }),
    ])

    h.playback.window(15.75, 16.25) // crosses the loop end at 16.0

    expect(ons.map((e) => [e.id, e.time])).toEqual([
      ['loop:t1:late:0', 15.875], // 12 + 3.875, cycle 0
      ['loop:t1:first:1', 16], // 16 + 0, cycle 1
    ])
  })

  it('plays the window start and skips the window end', () => {
    const h = makeHarness([track('t1', { notes: [note('n1', 1.5)] })])

    h.playback.window(13.25, 13.5) // ends exactly at the note: not in this window
    expect(ons).toEqual([])
    h.playback.window(13.5, 13.75) // starts exactly at the note

    expect(ons.map((e) => e.time)).toEqual([13.5])
  })

  it('plays nothing during the count-in and starts at loopStart', () => {
    const h = makeHarness([track('t1', { notes: [note('downbeat', 0), note('end', 3.875)] })])

    h.playback.window(11.5, 12.5) // cycle -1 is the count-in: its last note would be 11.875

    expect(ons.map((e) => e.time)).toEqual([12])
  })

  it('does not play a note at or past the loop end, and does not change it', () => {
    const h = makeHarness([track('t1', { notes: [note('kept', 1), note('past', 4.5)] })])

    h.run(12, 20)

    expect(ons.map((e) => e.id)).toEqual(['loop:t1:kept:0', 'loop:t1:kept:1'])
    expect(h.project.current.tracks[0]?.notes.map((n) => n.id)).toEqual(['kept', 'past'])
  })

  it('stops new note:on within one window of a mute and brings them back on unmute', () => {
    const h = makeHarness([
      track('t1', { notes: [1, 1.5, 2, 2.5, 3].map((offset) => note(`n${offset}`, offset)) }),
    ])

    // Notes at 13, 13.5, 14, 14.5, 15. Mute just before the window that starts at 13.5.
    h.run(12, 16, (start) => {
      if (start === 13.5) h.setTrack('t1', { muted: true })
      if (start === 14.5) h.setTrack('t1', { muted: false })
    })

    expect(ons.map((e) => e.time)).toEqual([13, 14.5, 15])
  })

  it('applies a volume change to the next note:on and leaves an emitted one alone', () => {
    const h = makeHarness([
      track('t1', { volume: 1, notes: [note('a', 1), note('b', 1.5), note('c', 2)] }),
    ])

    h.run(12, 16, (start) => {
      if (start === 13.5) h.setTrack('t1', { volume: 0.25 }) // before the window holding b at 13.5
    })

    expect(ons.map((e) => [e.time, e.gain])).toEqual([
      [13, 1],
      [13.5, 0.25],
      [14, 0.25],
    ])
  })

  it('plays unmuted tracks and skips a muted one', () => {
    const h = makeHarness([
      track('t1', { notes: [note('a', 1)] }),
      track('t2', { muted: true, notes: [note('b', 1)] }),
      track('t3', { instrument: 'tabla', notes: [note('c', 1, { note: 62 })] }),
    ])

    h.run(12, 16)

    expect(ons.map((e) => [e.id, e.instrument])).toEqual([
      ['loop:t1:a:0', 'keys'],
      ['loop:t3:c:0', 'tabla'],
    ])
  })

  it('plays nothing for a track with no notes and nothing for an empty window', () => {
    const h = makeHarness([track('t1')])

    h.run(12, 16)
    h.playback.window(13, 13)
    h.playback.window(14, 13)

    expect(ons).toEqual([])
  })

  it('follows a moved loopStart from the next window on, with no repeat of the earlier window', () => {
    const h = makeHarness([track('t1', { notes: [note('a', 1)] })])

    h.playback.window(12.75, 13.25) // cycle 0 note at 13.0
    h.loop.loopStart = 13.75 // re-anchored, as after a bpm change
    h.playback.window(13.25, 13.75) // the note would be at 14.75 now
    h.playback.window(14.75, 15.25)

    expect(ons.map((e) => e.time)).toEqual([13, 14.75])
  })
})

describe('playback of vocal clips', () => {
  const clipOf = (offset: number, duration = 1): VocalClip => ({
    audio: new Blob([new Uint8Array(4)], { type: 'audio/wav' }),
    offset,
    duration,
  })
  const buffer = { duration: 1 } as unknown as AudioBuffer

  it('plays a clip through the rack at cycleStart + clip.offset with the track volume', () => {
    const clip = clipOf(0.5)
    const h = makeHarness([
      track('v1', { instrument: 'vocal', volume: 0.75, clip, rawClip: clipOf(0.5) }),
    ])
    h.buffers.set(clip.audio, buffer)

    h.run(12, 18)

    expect(h.rack.playAudio.mock.calls).toEqual([
      [buffer, 12.5, 0.75], // cycle 0: 12 + 0.5
      [buffer, 16.5, 0.75], // cycle 1: 16 + 0.5
    ])
    expect(ons).toEqual([])
  })

  it('plays the corrected clip, not the raw one', () => {
    const clip = clipOf(0)
    const raw = clipOf(0)
    const h = makeHarness([track('v1', { instrument: 'vocal', clip, rawClip: raw })])
    h.buffers.set(clip.audio, buffer)
    h.buffers.set(raw.audio, { duration: 9 } as unknown as AudioBuffer)

    h.run(12, 13)

    expect(h.rack.playAudio).toHaveBeenCalledTimes(1)
    expect(h.rack.playAudio.mock.calls[0]?.[0]).toBe(buffer)
  })

  it('skips a muted vocal track, and a track with no clip', () => {
    const clip = clipOf(0)
    const h = makeHarness([
      track('v1', { instrument: 'vocal', muted: true, clip }),
      track('v2', { instrument: 'vocal' }),
    ])
    h.buffers.set(clip.audio, buffer)

    h.run(12, 13)

    expect(h.rack.playAudio).not.toHaveBeenCalled()
  })

  it('starts the decode and skips the cycle while the buffer is not ready, then plays the next', () => {
    const clip = clipOf(0.5)
    const h = makeHarness([track('v1', { instrument: 'vocal', clip })])

    h.run(12, 14) // cycle 0: the clip is not decoded yet
    expect(h.rack.playAudio).not.toHaveBeenCalled()
    expect(h.clips.prefetch).toHaveBeenCalledWith(clip.audio)

    h.buffers.set(clip.audio, buffer)
    h.run(16, 18)

    expect(h.rack.playAudio.mock.calls).toEqual([[buffer, 16.5, 1]])
  })
})
