import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { bus } from '../contracts/bus'
import type {
  NoteCancel,
  NoteEvent,
  NoteOff,
  PitchBend,
  Project,
  Track,
  TrackNote,
  VocalClip,
} from '../contracts/types'
import { ONE_SHOT_HOLD_S, createPlayback } from './playback'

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
  const clock = { now: 0 } // ctx.currentTime as playback sees it
  const playback = createPlayback({ project, loop: () => loop, clips, rack, now: () => clock.now })
  // Runs contiguous windows [from, from + STEP) ... up to `to`, like Tone's repeat would.
  // Each window runs one window ahead of its time, as Tone's look-ahead does: now = start - STEP.
  const run = (from: number, to: number, between?: (windowStart: number) => void) => {
    for (let start = from; start < to; start += STEP) {
      clock.now = start - STEP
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
  return { project, loop, buffers, clips, rack, clock, playback, run, setTrack }
}

let ons: NoteEvent[] = []
let offs: NoteOff[] = []
let cancels: NoteCancel[] = []
let bends: PitchBend[] = []
let unsubscribe: VoidFunction[] = []

beforeEach(() => {
  ons = []
  offs = []
  cancels = []
  bends = []
  unsubscribe = [
    bus.on('note:on', (e) => ons.push(e)),
    bus.on('note:off', (e) => offs.push(e)),
    bus.on('note:cancel', (e) => cancels.push(e)),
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

// CONTRACTS bus table (#66 ruling 8276684443): studio may note:cancel a loop: note it emitted that
// has not sounded yet; a sounding one gets note:off (studio already owns note:off). L2 turns a
// cancel at or before the voice start into silence (TASKS L2 done-when, schedule.ts planCancel).
describe('playback: cancelling its own loop notes', () => {
  const at = (e: NoteCancel | NoteOff) => [e.id, e.time]

  // Both edges fit in [13,13.125). At context time 12.9375 the rack has
  // scheduled both, but the attack at 13.0625 is still 125 ms in the future.
  it.each(['mute', 'stop', 'reanchor'])(
    'cancels a pending short tap after scheduling its release on %s',
    (action) => {
      const h = makeHarness([track('t1', { notes: [note('tap', 1.0625, { duration: 0.03125 })] })])
      h.run(12, 13.125)
      const id = 'loop:t1:tap:0'
      expect(ons.map(at)).toEqual([[id, 13.0625]])
      expect(offs.map(at)).toEqual([[id, 13.09375]])
      h.clock.now = 12.9375
      if (action === 'mute') h.playback.silence('t1')
      else if (action === 'stop') h.playback.stopAll()
      else h.playback.reanchor(12.9375, 13)
      h.playback.stopAll()
      expect(cancels.map(at)).toEqual([[id, 12.9375]])
      expect(offs).toHaveLength(1)
      expect(h.playback.size).toBe(0)
    },
  )

  it('retires short taps after onset without duplicate releases or a late cancel', () => {
    const h = makeHarness([track('t1', { notes: [note('tap', 1.0625, { duration: 0.03125 })] })])
    h.run(12, 13.125)
    h.clock.now = 13
    h.playback.window(13.125, 13.25)
    expect(h.playback.size).toBe(1)
    h.clock.now = 13.08
    h.playback.silence('t1')
    expect(cancels).toEqual([])
    expect(offs).toHaveLength(1)
    h.run(13.25, 22)
    expect(h.playback.size).toBe(0)
    expect(offs).toHaveLength(3)
  })

  it('(1) cancels a muted track\u2019s emitted onset before it sounds, and unmute brings the next cycle', () => {
    const h = makeHarness([track('t1', { notes: [note('n1', 1.5, { duration: 0.25 })] })])
    h.run(12, 13.625) // the last window [13.5, 13.625) runs at now 13.375: onset 12 + 1.5 = 13.5 is emitted
    expect(ons.map((e) => [e.id, e.time])).toEqual([['loop:t1:n1:0', 13.5]])

    h.clock.now = 13.4375 // 0.0625 s before the onset: not sounded yet
    h.setTrack('t1', { muted: true })
    h.playback.silence('t1')

    expect(cancels.map(at)).toEqual([['loop:t1:n1:0', 13.4375]]) // at once: within one window
    expect(offs).toEqual([]) // a not-yet-sounded note gets note:cancel, never note:off
    expect(h.playback.size).toBe(0)
    h.run(13.625, 16) // muted: its note:off at 13.5 + 0.25 = 13.75 is never emitted either
    expect(offs).toEqual([])

    h.setTrack('t1', { muted: false })
    h.run(16, 17.625) // cycle 1: 16 + 1.5 = 17.5
    expect(ons.map((e) => [e.id, e.time])).toEqual([
      ['loop:t1:n1:0', 13.5],
      ['loop:t1:n1:1', 17.5],
    ])
    expect(cancels).toHaveLength(1)
  })

  it('(2) releases a muted track\u2019s sounding note with note:off now, not note:cancel', () => {
    const h = makeHarness([track('t1', { notes: [note('n1', 1.5, { duration: 1 })] })])
    h.run(12, 13.625) // onset 13.5, its note:off due at 13.5 + 1 = 14.5

    h.clock.now = 13.75 // 0.25 s after the onset: sounding
    h.setTrack('t1', { muted: true })
    h.playback.silence('t1')
    h.run(13.625, 15) // the window holding 14.5 adds no second note:off

    expect(offs.map(at)).toEqual([['loop:t1:n1:0', 13.75]])
    expect(cancels).toEqual([])
    expect(h.playback.size).toBe(0)
  })

  it('(3) on stop cancels the pending note, releases the sounding one, and a second stop adds nothing', () => {
    const h = makeHarness([
      track('t1', {
        notes: [note('a', 1, { duration: 1 }), note('b', 1.25, { duration: 0.5 })],
      }),
    ])
    h.run(12, 13.375) // last window [13.25, 13.375) at now 13.125: a at 13 sounds, b at 13.25 pending

    h.playback.stopAll()
    h.playback.stopAll()

    expect(cancels.map(at)).toEqual([['loop:t1:b:0', 13.125]])
    expect(offs.map(at)).toEqual([['loop:t1:a:0', 13.125]]) // not its own 13 + 1 = 14
    expect(h.playback.size).toBe(0)
  })

  it('(4) on a re-anchor cancels old-grid pending notes and emits the new grid once, no gap', () => {
    const h = makeHarness([
      track('t1', {
        notes: [note('a', 1, { duration: 0.5 }), note('b', 1.25), note('c', 1.5)],
      }),
    ])
    h.run(12, 13.375) // scheduled up to 13.375, now 13.125: a at 13 sounds, b at 13.25 pending

    h.loop.loopStart = 11.9375 // new grid: a 12.9375 (before now), b 13.1875, c 13.4375
    h.playback.reanchor(13.125, 13.375) // [now, scheduledUntil) on the new grid
    h.run(13.375, 13.625) // scheduling continues from scheduledUntil

    expect(cancels.map(at)).toEqual([['loop:t1:b:0', 13.125]]) // a has sounded: kept, not cancelled
    expect(ons.map((e) => [e.id, e.time])).toEqual([
      ['loop:t1:a:0', 13],
      ['loop:t1:b:0', 13.25],
      ['loop:t1:b:0:1', 13.1875], // inside [13.125, 13.375): emitted by the re-anchor
      ['loop:t1:c:0:1', 13.4375], // at or after 13.375: by the next window, exactly once
    ])
    expect(offs.map(at)).toEqual([['loop:t1:a:0', 13.5]]) // the sounding note ends normally
  })

  it('(7) on a 1-bar loop at 120 bpm, a mute at 2.1 s releases a 3 s one-shot from cycle 0', () => {
    // The reviewer's case (8277383339): 1 bar of 4/4 at 120 bpm is 2.0 s, and TECH_SPEC's
    // SAMPLE_MAX_S lets a drumkit crash ring 3.0 s. Onsets at 0 (cycle 0) and 2 (cycle 1).
    const h = makeHarness([track('t1', { instrument: 'drumkit', notes: [note('crash', 0)] })])
    h.loop.loopStart = 0
    h.loop.loopDuration = 2
    h.run(0, 2.25) // the last window [2.125, 2.25) runs at now 2.0: both onsets have sounded

    h.clock.now = 2.1 // the cycle-0 crash is 2.1 s into its 3.0 s sample: still ringing
    h.setTrack('t1', { muted: true })
    h.playback.silence('t1')

    expect(offs.map(at)).toEqual([
      ['loop:t1:crash:0', 2.1],
      ['loop:t1:crash:1', 2.1],
    ])
    expect(cancels).toEqual([])
  })

  it('(8) keeps a theremin one-shot until the next theremin onset takes the monophonic synth', () => {
    // L2's theremin is a Tone Synth held from triggerAttack until a release, so a one-shot has no
    // sample length to wait for; L2 drops the old id when the next theremin note:on arrives.
    const h = makeHarness([track('t1', { instrument: 'theremin', notes: [note('th', 1)] })])
    h.run(12, 40) // onsets 13, 17, ..., 37 (cycles 0-6): each new one takes over the synth
    expect(h.playback.size).toBe(1)
    h.setTrack('t1', { muted: true }) // no further onset (cycle 7 at 41) takes it over
    h.run(40, 60) // 23 s after its onset at 37 the synth is still held

    h.clock.now = 60
    h.playback.stopAll()
    expect(offs.map(at)).toEqual([['loop:t1:th:6', 60]]) // the one at 13 + 6 x 4 = 37
    expect(cancels).toEqual([])
  })

  it('(6) releases a sounded one-shot with note:off on mute and stop, and forgets it after ONE_SHOT_HOLD_S', () => {
    // A one-shot has no note:off of its own, but L2 keeps its voice until the sample ends.
    const h = makeHarness([track('t1', { notes: [note('hit', 1)] })])
    h.run(12, 13.125) // onset 12 + 1 = 13 in the last window [13, 13.125), run at now 12.875

    h.clock.now = 13.5 // sounded 0.5 s ago
    h.setTrack('t1', { muted: true })
    h.playback.silence('t1')
    expect(offs.map(at)).toEqual([['loop:t1:hit:0', 13.5]]) // note:off, never note:cancel
    expect(cancels).toEqual([])
    expect(h.playback.size).toBe(0)

    h.setTrack('t1', { muted: false })
    h.run(16, 17.125) // cycle 1 onset at 17
    h.clock.now = 17.25
    h.playback.stopAll()
    expect(offs.map(at)).toEqual([
      ['loop:t1:hit:0', 13.5],
      ['loop:t1:hit:1', 17.25],
    ])

    // Kept ONE_SHOT_HOLD_S = 17 s after its onset, whatever the loop length. Onsets 21, 25, ...,
    // 57 (cycles 2-11). A window run at now t keeps the onsets with onTime + 17 > t, so at most
    // the ones in a 17 s span plus the one pending: 17 / 4 -> 5 ids (e.g. 25-41 at now 41.875).
    let largest = 0
    h.run(21, 60, () => (largest = Math.max(largest, h.playback.size)))
    expect(ONE_SHOT_HOLD_S).toBe(17)
    expect(largest).toBe(5)
    // The last window runs at now 59.75: onTime > 42.75 keeps 45, 49, 53, 57 (cycles 8-11).
    expect(h.playback.size).toBe(4)
    h.clock.now = 59.75
    h.playback.silence('t1')
    expect(offs.slice(2).map(at)).toEqual(
      [8, 9, 10, 11].map((cycle) => [`loop:t1:hit:${cycle}`, 59.75]),
    )
    expect(cancels).toEqual([])
  })

  it('(5) keeps the record of emitted ids bounded over many cycles, mutes, re-anchors and stops', () => {
    // n1 sounds 0.5 s, n2 is a one-shot kept ONE_SHOT_HOLD_S (17 s) after its onset, n3 (5 s)
    // outlives its 4 s cycle. In steady play that allows one n1, two n3 and five n2 = 8 ids. This
    // schedule keeps it lower: every unmuted span is 29 windows (3.625 s), shorter than the 4 s
    // spacing of each note, so it holds at most one onset of each note, and the mute that ends
    // it clears the track. Re-anchors swap a pending id for its new-grid one; stops clear. So at
    // most 3 ids (n1, n2 and n3 of one span; windows 1-28 reach exactly that).
    const h = makeHarness([
      track('t1', {
        notes: [note('n1', 0, { duration: 0.5 }), note('n2', 2), note('n3', 3, { duration: 5 })],
      }),
    ])
    let largest = 0
    let windows = 0
    h.run(12, 212, (start) => {
      windows++
      if (windows % 29 === 0) {
        const muted = !h.project.current.tracks[0]?.muted
        h.setTrack('t1', { muted })
        if (muted) h.playback.silence('t1')
      }
      if (windows % 37 === 0) h.playback.reanchor(h.clock.now, start)
      if (windows % 101 === 0) h.playback.stopAll()
      largest = Math.max(largest, h.playback.size)
    })

    // Worked out from the schedule alone, in window numbers k = 1..1600 (window k starts at
    // 12 + (k - 1) x 0.125). Onsets sit in windows 32c + 1, 32c + 17 and 32c + 25 (offsets 0, 2
    // and 3 of cycle c = 0..49). The toggle before window k makes the track muted in it when
    // floor(k / 29) is odd. Each window emits its onsets when unmuted:
    let normal = 0
    for (let c = 0; c < 50; c++) {
      for (const k of [32 * c + 1, 32 * c + 17, 32 * c + 25]) {
        if (Math.floor(k / 29) % 2 === 0) normal++
      }
    }
    expect(normal).toBe(73)
    // Transitions before window k act on the onsets of window k - 1, still pending at now =
    // start of k - 1. Re-anchors (k % 37 = 0) with an onset in k - 1: k = 370 (369 = 32 x 11 +
    // 17) and 666 (665 = 32 x 20 + 25), both unmuted (floor 12 and 22): each cancels one onset
    // and emits it again on the new grid; 962 and 1554 fall in muted spans (floor 33 and 53) and
    // do nothing. Stops (k % 101 = 0): only k = 1010 (1009 = 32 x 31 + 17, floor 34, unmuted)
    // cancels one. No mute toggle (k = 29m, m odd) has an onset in k - 1.
    expect(ons.length).toBe(normal + 2)
    expect(cancels).toHaveLength(3)
    expect(largest).toBe(3)
    h.playback.stopAll()
    expect(h.playback.size).toBe(0)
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
