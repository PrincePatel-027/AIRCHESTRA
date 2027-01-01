import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { bus } from '../contracts/bus'
import type { NoteEvent, NoteSource, Project } from '../contracts/types'
import { createRecorder, toLoopTime } from './recorder'
import { createTracks } from './tracks'
import { createUndo } from './undo'

// Loop under test: loopStart 12.0 s, 2 bars of 4/4 at 120 bpm, so loopDuration is 4.0 s.
// Every time below is a multiple of 0.125, so the arithmetic is exact in floating point.
const LOOP_START = 12
const LOOP_DURATION = 4

function makeHarness() {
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
      tracks: [],
      createdAt: 0,
      updatedAt: 0,
    },
  }
  let count = 0
  const tracks = createTracks({ project, newId: () => `t${++count}` })
  const undo = createUndo()
  const loop = { loopStart: LOOP_START, loopDuration: LOOP_DURATION }
  const recorder = createRecorder({ tracks, loop: () => loop, undo })
  const notesOf = (trackId: string) => project.current.tracks.find((t) => t.id === trackId)?.notes
  return { project, tracks, undo, loop, recorder, notesOf }
}

function noteOn(
  id: string,
  time: number,
  extra: Partial<NoteEvent> = {},
  source: NoteSource = 'gesture',
) {
  bus.emit('note:on', {
    id,
    instrument: 'keys',
    note: 60,
    velocity: 0.5,
    time,
    source,
    ...extra,
  })
}

let projectEvents = 0
let unsubscribe: VoidFunction[] = []

beforeEach(() => {
  projectEvents = 0
  unsubscribe = [bus.on('project:changed', () => projectEvents++)]
})

afterEach(() => {
  for (const off of unsubscribe) off()
})

describe('toLoopTime', () => {
  it('maps context time to loop time and wraps at the loop end', () => {
    expect(toLoopTime(13.5, LOOP_START, LOOP_DURATION)).toBe(1.5) // 13.5 - 12.0
    expect(toLoopTime(12, LOOP_START, LOOP_DURATION)).toBe(0) // bar 1 beat 1
    expect(toLoopTime(15.875, LOOP_START, LOOP_DURATION)).toBe(3.875)
    expect(toLoopTime(16, LOOP_START, LOOP_DURATION)).toBe(0) // 4.0 mod 4
    expect(toLoopTime(16.25, LOOP_START, LOOP_DURATION)).toBe(0.25) // 4.25 mod 4
    expect(toLoopTime(21.5, LOOP_START, LOOP_DURATION)).toBe(1.5) // 9.5 mod 4 = 1.5
  })

  it('round-trips through cycleStart + offset for every cycle', () => {
    for (const time of [12.125, 13.5, 15.875, 16.25, 27.75]) {
      const offset = toLoopTime(time, LOOP_START, LOOP_DURATION)
      const cycle = Math.floor((time - LOOP_START) / LOOP_DURATION)
      expect(LOOP_START + cycle * LOOP_DURATION + offset).toBe(time)
    }
  })
})

describe('recorder', () => {
  it('records gesture and keyboard notes of the armed instrument with offset = recordedOffset', () => {
    const h = makeHarness()
    const track = h.tracks.add('keys')
    h.tracks.arm(track?.id ?? '')
    h.recorder.start()

    noteOn('g1', 13.5, { note: 64, velocity: 0.75 }, 'gesture') // loop time 13.5 - 12 = 1.5
    noteOn('k1', 14.25, { note: 67 }, 'keyboard') // 2.25

    expect(h.notesOf(track?.id ?? '')).toEqual([
      { id: 'g1', note: 64, velocity: 0.75, offset: 1.5, recordedOffset: 1.5 },
      { id: 'k1', note: 67, velocity: 0.5, offset: 2.25, recordedOffset: 2.25 },
    ])
    expect(projectEvents).toBe(3) // the track was added, then one project:changed per note
  })

  it('ignores loop, hum and beatbox notes, other instruments and unarmed play', () => {
    const h = makeHarness()
    const keys = h.tracks.add('keys')
    h.tracks.add('tabla')
    h.recorder.start()
    noteOn('unarmed', 13) // nothing armed yet
    h.tracks.arm(keys?.id ?? '')

    noteOn('loop', 13, {}, 'loop')
    noteOn('hum', 13, {}, 'hum')
    noteOn('beat', 13, {}, 'beatbox')
    noteOn('tabla', 13, { instrument: 'tabla' }) // the armed track is keys
    noteOn('first', 12) // exactly bar 1 beat 1

    expect(h.notesOf(keys?.id ?? '')?.map((n) => [n.id, n.offset])).toEqual([['first', 0]])
  })

  it('wraps a note played before loopStart to the loop end, as TASKS L3.3 mod says', () => {
    const h = makeHarness()
    const track = h.tracks.add('keys')
    h.tracks.arm(track?.id ?? '')
    h.recorder.start()

    // (e.time - loopStart) mod loopDuration with loopStart 12.0 and loopDuration 4.0:
    noteOn('early', 11.875, { predicted: true }) // beat one predicted 0.125 s early: -0.125 mod 4 = 3.875
    noteOn('countin', 10) // half-way through the count-in bar: -2 mod 4 = 2

    expect(h.notesOf(track?.id ?? '')).toEqual([
      { id: 'early', note: 60, velocity: 0.5, offset: 3.875, recordedOffset: 3.875 },
      { id: 'countin', note: 60, velocity: 0.5, offset: 2, recordedOffset: 2 },
    ])
  })

  it('ignores notes before start and after finish', () => {
    const h = makeHarness()
    const track = h.tracks.add('keys')
    h.tracks.arm(track?.id ?? '')

    noteOn('before', 13)
    h.recorder.start()
    noteOn('during', 13.25)
    h.recorder.finish()
    noteOn('after', 13.5)

    expect(h.notesOf(track?.id ?? '')?.map((n) => n.id)).toEqual(['during'])
  })

  it('records a note played across the loop end and the next cycle', () => {
    const h = makeHarness()
    const track = h.tracks.add('keys')
    h.tracks.arm(track?.id ?? '')
    h.recorder.start()

    noteOn('a', 15.875) // 3.875 into cycle 0, 0.125 before the loop end
    bus.emit('note:off', { id: 'a', time: 16.125 }) // ends 0.125 into cycle 1
    noteOn('b', 16.25) // cycle 1, offset 0.25

    expect(h.notesOf(track?.id ?? '')).toEqual([
      { id: 'a', note: 60, velocity: 0.5, offset: 3.875, recordedOffset: 3.875, duration: 0.25 },
      { id: 'b', note: 60, velocity: 0.5, offset: 0.25, recordedOffset: 0.25 },
    ])
  })

  it('takes the duration from the matching note:off and ignores unknown ones', () => {
    const h = makeHarness()
    const track = h.tracks.add('keys')
    h.tracks.arm(track?.id ?? '')
    h.recorder.start()

    noteOn('a', 13)
    noteOn('held', 13.5)
    bus.emit('note:off', { id: 'a', time: 13.75 })
    bus.emit('note:off', { id: 'stranger', time: 13.75 })
    const before = projectEvents
    bus.emit('note:off', { id: 'stranger', time: 14 })

    expect(projectEvents).toBe(before)
    expect(h.notesOf(track?.id ?? '')).toEqual([
      { id: 'a', note: 60, velocity: 0.5, offset: 1, recordedOffset: 1, duration: 0.75 },
      { id: 'held', note: 60, velocity: 0.5, offset: 1.5, recordedOffset: 1.5 },
    ])
  })

  it('leaves a note still held when recording stops as a one-shot', () => {
    const h = makeHarness()
    const track = h.tracks.add('keys')
    h.tracks.arm(track?.id ?? '')
    h.recorder.start()
    noteOn('held', 13)

    h.recorder.finish()
    bus.emit('note:off', { id: 'held', time: 14 }) // arrives after the pass: not recorded

    expect(h.notesOf(track?.id ?? '')?.[0]).toEqual({
      id: 'held',
      note: 60,
      velocity: 0.5,
      offset: 1,
      recordedOffset: 1,
    })
  })

  it('keeps a note longer than the loop with its full duration', () => {
    const h = makeHarness()
    const track = h.tracks.add('keys')
    h.tracks.arm(track?.id ?? '')
    h.recorder.start()

    noteOn('long', 13)
    bus.emit('note:off', { id: 'long', time: 18 }) // held 5.0 s in a 4.0 s loop

    expect(h.notesOf(track?.id ?? '')?.[0]).toMatchObject({ offset: 1, duration: 5 })
  })

  it('drops a note on its note:cancel, also from the take', () => {
    const h = makeHarness()
    const track = h.tracks.add('keys')
    h.tracks.arm(track?.id ?? '')
    h.recorder.start()

    noteOn('ghost', 13, { predicted: true })
    noteOn('real', 13.5)
    bus.emit('note:cancel', { id: 'ghost', time: 13.05 })
    bus.emit('note:cancel', { id: 'never-recorded', time: 13.05 })
    h.recorder.finish()

    expect(h.notesOf(track?.id ?? '')?.map((n) => n.id)).toEqual(['real'])
    expect(h.undo.pop(track?.id ?? '')).toEqual(['real'])
  })

  it('attaches a bend to its own note, at seconds after that note started', () => {
    const h = makeHarness()
    const track = h.tracks.add('sitar')
    h.tracks.arm(track?.id ?? '')
    h.recorder.start()

    noteOn('n1', 13, { instrument: 'sitar' })
    noteOn('n2', 13.25, { instrument: 'sitar' })
    bus.emit('note:bend', { instrument: 'sitar', noteId: 'n1', semitones: 1, time: 13.5 }) // 0.5 after n1
    bus.emit('note:bend', { instrument: 'sitar', noteId: 'n2', semitones: -0.5, time: 13.75 }) // 0.5 after n2
    bus.emit('note:bend', { instrument: 'sitar', noteId: 'n1', semitones: 2, time: 14 }) // 1.0 after n1
    bus.emit('note:bend', { instrument: 'sitar', semitones: 3, time: 14 }) // no noteId: unattributable
    bus.emit('note:bend', { instrument: 'sitar', noteId: 'missing', semitones: 3, time: 14 })

    const [n1, n2] = h.notesOf(track?.id ?? '') ?? []
    expect(n1?.bends).toEqual([
      { at: 0.5, semitones: 1 },
      { at: 1, semitones: 2 },
    ])
    expect(n2?.bends).toEqual([{ at: 0.5, semitones: -0.5 }])
  })

  it('does not attach a bend that arrives after its note ended', () => {
    const h = makeHarness()
    const track = h.tracks.add('sitar')
    h.tracks.arm(track?.id ?? '')
    h.recorder.start()
    noteOn('n1', 13, { instrument: 'sitar' })
    bus.emit('note:off', { id: 'n1', time: 13.5 })

    bus.emit('note:bend', { instrument: 'sitar', noteId: 'n1', semitones: 1, time: 13.75 })

    expect(h.notesOf(track?.id ?? '')?.[0]?.bends).toBeUndefined()
  })

  it('accumulates two passes and one undo removes only the last take', () => {
    const h = makeHarness()
    const track = h.tracks.add('keys')
    const id = track?.id ?? ''
    h.tracks.arm(id)

    h.recorder.start() // pass 1: overdub starts empty
    noteOn('a', 13)
    noteOn('b', 13.5)
    h.recorder.finish()
    h.recorder.start() // pass 2 adds to the same track
    noteOn('c', 14)
    h.recorder.finish()

    expect(h.notesOf(id)?.map((n) => n.id)).toEqual(['a', 'b', 'c'])
    expect(h.undo.pop(id)).toEqual(['c'])
    expect(h.undo.pop(id)).toEqual(['a', 'b'])
    expect(h.undo.pop(id)).toBeUndefined()
  })

  it('records a pass with no notes as no take', () => {
    const h = makeHarness()
    const track = h.tracks.add('keys')
    h.tracks.arm(track?.id ?? '')

    h.recorder.start()
    h.recorder.finish()

    expect(h.undo.pop(track?.id ?? '')).toBeUndefined()
  })

  it('starts a separate take on each track when the arm moves during a pass', () => {
    const h = makeHarness()
    const keys = h.tracks.add('keys')
    const tabla = h.tracks.add('tabla')
    h.tracks.arm(keys?.id ?? '')
    h.recorder.start()

    noteOn('k', 13)
    h.tracks.arm(tabla?.id ?? '')
    noteOn('t', 13.5, { instrument: 'tabla' })
    h.recorder.finish()

    expect(h.undo.pop(keys?.id ?? '')).toEqual(['k'])
    expect(h.undo.pop(tabla?.id ?? '')).toEqual(['t'])
  })

  it('does not throw when the armed track is removed during a pass', () => {
    const h = makeHarness()
    const track = h.tracks.add('keys')
    h.tracks.arm(track?.id ?? '')
    h.recorder.start()
    noteOn('a', 13)

    h.tracks.remove(track?.id ?? '')
    noteOn('b', 13.5)
    bus.emit('note:off', { id: 'a', time: 13.75 })
    h.recorder.finish()

    expect(h.project.current.tracks).toEqual([])
  })

  it('does not record twice when start is called twice', () => {
    const h = makeHarness()
    const track = h.tracks.add('keys')
    h.tracks.arm(track?.id ?? '')

    h.recorder.start()
    h.recorder.start()
    noteOn('a', 13)
    h.recorder.finish()

    expect(h.notesOf(track?.id ?? '')).toHaveLength(1)
  })

  it('drops a gesture note cancelled just after recording stopped', () => {
    const h = makeHarness()
    const track = h.tracks.add('tabla')
    const id = track?.id ?? ''
    h.tracks.arm(id)
    h.recorder.start()
    noteOn('ghost', 13, { instrument: 'tabla', predicted: true })

    h.recorder.finish() // recording goes off 20 ms after the onset
    bus.emit('note:cancel', { id: 'ghost', time: 13.08 }) // the ghost is suppressed 60 ms later

    expect(h.notesOf(id)).toEqual([])
    expect(h.undo.pop(id)).toBeUndefined() // a fully cancelled take must not eat the next undo
  })

  it('still owns the pass when the transport stops after recording went off', () => {
    const h = makeHarness()
    const track = h.tracks.add('tabla')
    const id = track?.id ?? ''
    h.tracks.arm(id)
    h.recorder.start()
    noteOn('ghost', 13, { instrument: 'tabla', predicted: true })
    noteOn('real', 13.25, { instrument: 'tabla' })

    h.recorder.finish() // recording off
    h.recorder.finish() // the transport stop that follows it
    noteOn('after-stop', 13.5, { instrument: 'tabla' }) // no new onsets while stopped
    bus.emit('note:cancel', { id: 'ghost', time: 13.08 })

    expect(h.notesOf(id)?.map((n) => n.id)).toEqual(['real'])
    expect(h.undo.pop(id)).toEqual(['ghost', 'real']) // the take still has a note to remove
  })

  it('ignores a cancel for the previous pass once the next pass starts', () => {
    const h = makeHarness()
    const track = h.tracks.add('tabla')
    const id = track?.id ?? ''
    h.tracks.arm(id)
    h.recorder.start()
    noteOn('g1', 13, { instrument: 'tabla', predicted: true })
    h.recorder.finish()

    h.recorder.start() // ownership of the previous pass ends here
    bus.emit('note:cancel', { id: 'g1', time: 13.08 })
    h.recorder.finish()

    expect(h.notesOf(id)?.map((n) => n.id)).toEqual(['g1'])
    expect(h.undo.pop(id)).toEqual(['g1'])
  })

  it('keeps ownership only of the pass\u2019s pending gesture notes', () => {
    const h = makeHarness()
    const track = h.tracks.add('keys')
    const id = track?.id ?? ''
    h.tracks.arm(id)
    h.recorder.start()
    noteOn('typed', 13, {}, 'keyboard') // the keyboard is never ghost-suppressed
    noteOn('done', 13.25)
    bus.emit('note:off', { id: 'done', time: 13.5 }) // ended inside the pass
    h.recorder.finish()

    bus.emit('note:cancel', { id: 'typed', time: 13.08 })
    bus.emit('note:cancel', { id: 'done', time: 13.6 })
    bus.emit('note:cancel', { id: 'stranger', time: 13.6 }) // never recorded

    expect(h.notesOf(id)?.map((n) => n.id)).toEqual(['typed', 'done'])
    expect(h.undo.pop(id)).toEqual(['typed', 'done'])
  })

  it('does not throw when the track was removed before a late cancel', () => {
    const h = makeHarness()
    const track = h.tracks.add('tabla')
    const id = track?.id ?? ''
    h.tracks.arm(id)
    h.recorder.start()
    noteOn('ghost', 13, { instrument: 'tabla', predicted: true })
    h.recorder.finish()

    h.tracks.remove(id)
    bus.emit('note:cancel', { id: 'ghost', time: 13.08 })

    expect(h.project.current.tracks).toEqual([])
  })

  it('leaves the earlier take undoable when the last one is fully cancelled late', () => {
    const h = makeHarness()
    const track = h.tracks.add('tabla')
    const id = track?.id ?? ''
    h.tracks.arm(id)

    h.recorder.start()
    noteOn('a', 13, { instrument: 'tabla' })
    h.recorder.finish()
    h.recorder.start()
    noteOn('ghost', 14, { instrument: 'tabla', predicted: true })
    h.recorder.finish()
    bus.emit('note:cancel', { id: 'ghost', time: 14.08 })

    expect(h.notesOf(id)?.map((n) => n.id)).toEqual(['a'])
    expect(h.undo.pop(id)).toEqual(['a']) // the first press of undo reaches the real take
    expect(h.undo.pop(id)).toBeUndefined()
  })

  it('keeps only predicted gesture notes after the pass: a confirmed hit is never ghost-cancelled', () => {
    const h = makeHarness()
    const track = h.tracks.add('tabla')
    const id = track?.id ?? ''
    h.tracks.arm(id)
    h.recorder.start()
    noteOn('hit', 13, { instrument: 'tabla' }) // a reactive gesture hit: predicted is absent
    h.recorder.finish()

    bus.emit('note:cancel', { id: 'hit', time: 13.08 }) // not this recorder's to honour

    expect(h.notesOf(id)?.map((n) => n.id)).toEqual(['hit'])
    expect(h.undo.pop(id)).toEqual(['hit'])
  })

  it('unsubscribes note:cancel once no predicted note is left, with one project:changed per cancel', () => {
    // Counts live note:cancel subscriptions by wrapping bus.on; every other event passes through.
    const on = bus.on.bind(bus)
    let cancelSubscriptions = 0
    const spy = vi.spyOn(bus, 'on').mockImplementation(((event, fn) => {
      const off = on(event, fn)
      if (event !== 'note:cancel') return off
      cancelSubscriptions++
      return () => {
        cancelSubscriptions--
        off()
      }
    }) as typeof bus.on)
    try {
      const h = makeHarness()
      const track = h.tracks.add('tabla')
      const id = track?.id ?? ''
      h.tracks.arm(id)

      h.recorder.start()
      expect(cancelSubscriptions).toBe(1) // during a pass, every recorded note can be cancelled
      noteOn('ghost', 13, { instrument: 'tabla', predicted: true })
      h.recorder.finish()
      expect(cancelSubscriptions).toBe(1) // one predicted id is still owned after the pass

      const before = projectEvents
      bus.emit('note:cancel', { id: 'ghost', time: 13.08 })
      expect(projectEvents).toBe(before + 1) // exactly the one removal, from this recorder only
      expect(cancelSubscriptions).toBe(0) // the set is empty: nothing is left to listen for

      h.recorder.start()
      noteOn('hit', 14, { instrument: 'tabla' }) // not predicted
      h.recorder.finish()
      expect(cancelSubscriptions).toBe(0) // nothing predicted to keep: released at finish
    } finally {
      spy.mockRestore()
    }
  })
})
