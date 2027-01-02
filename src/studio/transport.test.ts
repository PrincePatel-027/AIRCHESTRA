import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { bus } from '../contracts/bus'
import { MAX_LOOP_BARS } from '../contracts/constants'
import type { Project, TransportState } from '../contracts/types'
import {
  CLICK_HZ,
  CLICK_LENGTH_S,
  DOWNBEAT_CLICK_HZ,
  PLAYBACK_WINDOW_S,
  TRANSPORT_START_DELAY_S,
  createTransport,
  type TransportClock,
} from './transport'

class FakeNode {
  readonly connections: unknown[] = []
  disconnected = false
  connect(destination: unknown) {
    this.connections.push(destination)
    return destination
  }
  disconnect() {
    this.disconnected = true
  }
}
class FakeOscillator extends FakeNode {
  readonly frequency = { value: 0 }
  startTime = Number.NaN
  stopTime = Number.NaN
  start(time: number) {
    this.startTime = time
  }
  stop(time: number) {
    this.stopTime = time
  }
}
class FakeGain extends FakeNode {
  readonly gain = { value: 1 }
}

// Test project: 120 bpm, 4/4, 2 bars, so a beat is 0.5 s, a bar 2 s and the loop 4 s.
function makeProject(): { current: Project } {
  return {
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
}

function makeHarness() {
  const oscillators: FakeOscillator[] = []
  const gains: FakeGain[] = []
  const raw = {
    currentTime: 9.9, // play() then starts the Transport at 9.9 + 0.1 = 10.0
    destination: new FakeNode(),
    createOscillator() {
      const node = new FakeOscillator()
      oscillators.push(node)
      return node
    },
    createGain() {
      const node = new FakeGain()
      gains.push(node)
      return node
    },
  }
  const ctx = raw as unknown as BaseAudioContext
  const repeats = new Map<number, (time: number) => void>()
  let nextId = 1
  const clock = {
    context: { rawContext: ctx },
    start: vi.fn<(time: number) => void>(),
    stop: vi.fn<(time: number) => void>(),
    scheduleRepeat: vi.fn((callback: (time: number) => void) => {
      const id = nextId++
      repeats.set(id, callback)
      return id
    }),
    clear: vi.fn((id: number) => {
      repeats.delete(id)
    }),
  } satisfies TransportClock
  const project = makeProject()
  const transport = createTransport({ ctx, clock, project })
  // Tone runs each window about one look-ahead (0.1 s) before its time; this fake does the same.
  const runWindows = (first: number, count: number) => {
    for (let i = 0; i < count; i++) {
      const time = first + i / 10
      raw.currentTime = time - 0.1
      for (const callback of [...repeats.values()]) callback(time)
    }
  }
  return { raw, ctx, clock, repeats, project, transport, oscillators, gains, runWindows }
}

let states: TransportState[] = []
let projects: Project[] = []
let unsubscribe: VoidFunction[] = []

beforeEach(() => {
  states = []
  projects = []
  unsubscribe = [
    bus.on('transport:state', (state) => states.push(state)),
    bus.on('project:changed', (project) => projects.push(project)),
  ]
})

afterEach(() => {
  for (const off of unsubscribe) off()
})

describe('transport', () => {
  it('refuses a Tone Transport that is not on the app context', () => {
    const h = makeHarness()
    const other = { ...h.clock, context: { rawContext: {} } }

    expect(() => createTransport({ ctx: h.ctx, clock: other, project: h.project })).toThrow(
      'not on the app AudioContext',
    )
  })

  it('emits transport:state once per call, and project:changed once when the project changes', () => {
    const h = makeHarness()
    const before = h.transport.getState()

    // 100 bpm: a beat is 0.6 s. 2 bars of 4/4 = 4.8 s; 3/4 makes it 3.6 s; 3 bars of 3/4 = 5.4 s.
    const steps: [string, () => void, Partial<TransportState>, number][] = [
      ['setMetronome', () => h.transport.setMetronome(true), {}, 0],
      ['setBpm', () => h.transport.setBpm(100), { bpm: 100, loopDuration: 4.8 }, 1],
      [
        'setTimeSig',
        () => h.transport.setTimeSig([3, 4]),
        { timeSig: [3, 4], loopDuration: 3.6 },
        1,
      ],
      ['setLoopBars', () => h.transport.setLoopBars(3), { loopBars: 3, loopDuration: 5.4 }, 1],
      ['setKey', () => h.transport.setKey('D', 'minor'), { key: 'D', scale: 'minor' }, 1],
      ['setMirrorHands', () => h.transport.setMirrorHands(true), { mirrorHands: true }, 1],
      ['play', () => h.transport.play(), { playing: true }, 0],
      ['stop', () => h.transport.stop(), { playing: false }, 0],
    ]
    for (const [name, step, expected, projectEvents] of steps) {
      const stateCount = states.length
      const projectCount = projects.length
      step()
      expect(states.length, name).toBe(stateCount + 1)
      expect(projects.length, name).toBe(projectCount + projectEvents)
      const emitted = states.at(-1)
      for (const [field, value] of Object.entries(expected)) {
        const actual = emitted?.[field as keyof TransportState]
        if (typeof value === 'number') expect(actual, `${name} ${field}`).toBeCloseTo(value, 9)
        else expect(actual, `${name} ${field}`).toEqual(value)
      }
      expect(emitted, name).toEqual(h.transport.getState())
      if (projectEvents > 0) expect(projects.at(-1), name).toBe(h.project.current)
    }

    expect(h.project.current).toMatchObject({
      bpm: 100,
      timeSig: [3, 4],
      loopBars: 3,
      key: 'D',
      scale: 'minor',
      mirrorHands: true,
    })
    expect(before).toMatchObject({ bpm: 120, loopBars: 2, mirrorHands: false }) // snapshots stay put
  })

  it('keeps the loop phase when the BPM changes mid-loop', () => {
    const h = makeHarness()
    h.transport.play() // starts at 10.0 with no count-in: loopStart 10.0, loop 4 s
    expect(h.transport.getState().loopStart).toBeCloseTo(10, 9)

    h.raw.currentTime = 15 // 5.0 s in: 5.0 mod 4 = 1.0 s, phase 0.25 (bar 1, beat 3)
    h.transport.setBpm(96) // the loop becomes 2 bars x 4 beats x 0.625 s = 5.0 s

    // loopStart = 15.0 - 0.25 x 5.0 = 13.75, so 15.0 is still at phase (15.0 - 13.75) / 5.0 = 0.25.
    const state = h.transport.getState()
    expect(state.loopDuration).toBeCloseTo(5, 9)
    expect(state.loopStart).toBeCloseTo(13.75, 9)
    expect((15 - state.loopStart) / state.loopDuration).toBeCloseTo(0.25, 9)
    // One new beat (0.625 s) later the phase is one eighth further on: 1.875 / 5.0 = 0.375.
    expect((15.625 - state.loopStart) / state.loopDuration).toBeCloseTo(0.375, 9)
    expect(h.clock.start).toHaveBeenCalledTimes(1) // the clock keeps running
    expect(h.clock.stop).not.toHaveBeenCalled()
  })

  it('moves clicks already scheduled past now onto the new tempo grid', () => {
    const h = makeHarness()
    h.transport.setMetronome(true)
    h.transport.play() // count-in from 10.0, loopStart 12.0
    h.runWindows(10, 26) // windows up to 12.6; the last one runs at currentTime 12.4
    expect(h.oscillators.map((o) => o.startTime)).toEqual([10, 10.5, 11, 11.5, 12, 12.5])

    h.transport.setBpm(60) // at 12.4: 0.4 s into the 4 s loop, phase 0.1; the loop becomes 8 s

    // loopStart = 12.4 - 0.1 x 8 = 11.6. Beats are now 1.0 s apart, so the next is at 12.6.
    expect(h.transport.getState().loopStart).toBeCloseTo(11.6, 9)
    expect(h.gains[0]?.disconnected).toBe(true) // drops the old grid's 12.5 click
    expect(h.oscillators).toHaveLength(6) // no new beat falls in [12.4, 12.6)

    h.runWindows(12.6, 5) // windows [12.6, 13.1)
    const replanned = h.oscillators.slice(6)
    expect(replanned).toHaveLength(1)
    expect(replanned[0]?.startTime).toBeCloseTo(12.6, 9)
    expect(replanned[0]?.frequency.value).toBe(CLICK_HZ) // beat 2 of bar 1, as 12.5 was
    expect(replanned[0]?.connections[0]).toBe(h.gains[1])
  })

  it('stretches the rest of a count-in when the BPM changes during it', () => {
    const h = makeHarness()
    h.transport.setMetronome(true)
    h.transport.play() // count-in from 10.0 to loopStart 12.0
    h.raw.currentTime = 10.9 // 1.1 s of count-in left, 80% through its second beat

    h.transport.setBpm(60) // the loop goes 4 s -> 8 s, so the 1.1 s left becomes 2.2 s
    expect(h.transport.getState().loopStart).toBeCloseTo(13.1, 9) // 10.9 + 2.2

    // Beats are 1.0 s now: the rest of beat 2 is 0.2 s, so beats 3 and 4 click at 11.1 and
    // 12.1 and bar 1 starts at 13.1.
    h.runWindows(11, 22) // windows [11.0, 13.2)
    const clicks = h.oscillators.map((o) => o.startTime)
    expect(clicks).toHaveLength(3)
    ;[11.1, 12.1, 13.1].forEach((time, i) => expect(clicks[i]).toBeCloseTo(time, 9))
    expect(h.oscillators.map((o) => o.frequency.value)).toEqual([
      CLICK_HZ,
      CLICK_HZ,
      DOWNBEAT_CLICK_HZ,
    ])
  })

  it('counts in exactly one bar of 4/4 before loop position 0', () => {
    const h = makeHarness()
    h.transport.setMetronome(true)
    h.transport.play()

    // Starts at 10.0; one 4/4 bar at 120 bpm is 4 x 0.5 s = 2.0 s, so loopStart is 12.0.
    expect(h.clock.start.mock.calls[0]?.[0]).toBeCloseTo(10, 9)
    expect(h.clock.scheduleRepeat).toHaveBeenCalledWith(expect.any(Function), PLAYBACK_WINDOW_S, 0)
    expect(h.transport.getState().loopStart).toBeCloseTo(12, 9)

    h.runWindows(10, 26) // windows [10.0, 12.6)
    expect(h.oscillators.map((o) => [o.startTime, o.frequency.value])).toEqual([
      [10, DOWNBEAT_CLICK_HZ],
      [10.5, CLICK_HZ],
      [11, CLICK_HZ],
      [11.5, CLICK_HZ],
      [12, DOWNBEAT_CLICK_HZ], // bar 1, beat 1 of loop cycle 0
      [12.5, CLICK_HZ],
    ])
    for (const o of h.oscillators) {
      expect(o.stopTime - o.startTime).toBeCloseTo(CLICK_LENGTH_S, 12)
      expect(o.connections[0]).toBe(h.gains[0])
    }
    expect(h.gains[0]?.gain.value).toBe(0.02)
    expect(h.gains[0]?.connections[0]).toBe(h.raw.destination)
  })

  it('moves scheduled clicks onto a new 6/8 meter while playing', () => {
    const h = makeHarness()
    h.transport.setMetronome(true)
    h.transport.play() // count-in from 10.0, loopStart 12.0
    h.runWindows(10, 26) // scheduled through 12.6; the last window runs at currentTime 12.4
    expect(h.oscillators.map((o) => o.startTime)).toEqual([10, 10.5, 11, 11.5, 12, 12.5])

    h.transport.setTimeSig([6, 8])

    expect(h.gains[0]?.disconnected).toBe(true) // drops the old grid's 12.5 click
    expect(h.transport.getState()).toMatchObject({ timeSig: [6, 8], loopStart: 12 })
    h.runWindows(12.6, 10) // windows through 13.6
    expect(h.oscillators.slice(6).map((o) => [o.startTime, o.frequency.value])).toEqual([
      [12.5, CLICK_HZ],
      [12.75, CLICK_HZ],
      [13, CLICK_HZ],
      [13.25, CLICK_HZ],
      [13.5, DOWNBEAT_CLICK_HZ],
    ])
    for (const o of h.oscillators.slice(6)) expect(o.connections[0]).toBe(h.gains[1])
  })

  it('counts in one bar of the current time signature: six eighths in 6/8', () => {
    const h = makeHarness()
    h.transport.setTimeSig([6, 8])
    h.transport.setMetronome(true)
    h.transport.play()

    // An eighth at 120 bpm is 0.25 s; a 6/8 bar is 6 x 0.25 = 1.5 s, so loopStart is 11.5.
    expect(h.transport.getState().loopStart).toBeCloseTo(11.5, 9)
    h.runWindows(10, 16) // windows [10.0, 11.6)
    expect(h.oscillators.map((o) => [o.startTime, o.frequency.value])).toEqual([
      [10, DOWNBEAT_CLICK_HZ],
      [10.25, CLICK_HZ],
      [10.5, CLICK_HZ],
      [10.75, CLICK_HZ],
      [11, CLICK_HZ],
      [11.25, CLICK_HZ],
      [11.5, DOWNBEAT_CLICK_HZ],
    ])
  })

  it('starts at loop position 0 with no count-in and no clicks while the metronome is off', () => {
    const h = makeHarness()
    h.transport.play()

    expect(h.transport.getState().loopStart).toBeCloseTo(10, 9)
    h.runWindows(10, 30)
    expect(h.oscillators).toHaveLength(0)
  })

  it('silences scheduled clicks when the metronome goes off and resumes on the next beat', () => {
    const h = makeHarness()
    h.transport.setMetronome(true)
    h.transport.play() // loopStart 12.0
    h.runWindows(10, 6) // windows [10.0, 10.6): clicks at 10.0 and 10.5

    h.transport.setMetronome(false) // at 10.4
    expect(h.gains[0]?.disconnected).toBe(true) // the 10.5 click is dropped
    h.runWindows(10.6, 20) // windows [10.6, 12.6); the last runs at 12.4
    expect(h.oscillators).toHaveLength(2)

    h.transport.setMetronome(true) // at 12.4, with windows scheduled to 12.6
    expect(h.oscillators).toHaveLength(3)
    expect(h.oscillators[2]?.startTime).toBe(12.5) // 12.0 + 1 beat
    expect(h.oscillators[2]?.connections[0]).toBe(h.gains[2])
  })

  it('never re-anchors the loop when the mirror flag changes', () => {
    const h = makeHarness()
    h.transport.setMetronome(true)
    h.transport.play()
    h.runWindows(10, 34) // up to 13.4
    const before = h.transport.getState()
    const clockCalls = () =>
      [h.clock.start, h.clock.stop, h.clock.scheduleRepeat, h.clock.clear].map(
        (fn) => fn.mock.calls.length,
      )
    const callsBefore = clockCalls()
    const nodesBefore = [h.oscillators.length, h.gains.length]

    h.transport.setMirrorHands(true)
    h.raw.currentTime = 13.7
    h.transport.setMirrorHands(false)

    expect(states.slice(-2).map((s) => [s.mirrorHands, s.loopStart, s.loopDuration])).toEqual([
      [true, before.loopStart, before.loopDuration],
      [false, before.loopStart, before.loopDuration],
    ])
    expect(clockCalls()).toEqual(callsBefore)
    expect([h.oscillators.length, h.gains.length]).toEqual(nodesBefore) // no click re-planned
    expect(h.gains[0]?.disconnected).toBe(false)
    expect(h.project.current.mirrorHands).toBe(false)
  })

  it('stops the clock, drops scheduled clicks and restarts from position 0 on play', () => {
    const h = makeHarness()
    h.transport.setMetronome(true)
    h.transport.play()
    h.runWindows(10, 5)
    const firstRepeat = h.clock.scheduleRepeat.mock.results[0]?.value
    h.raw.currentTime = 10.45

    h.transport.stop()
    const emitted = states.length
    h.transport.stop() // already stopped: nothing to emit

    expect(states.length).toBe(emitted)
    expect(h.clock.clear).toHaveBeenCalledWith(firstRepeat)
    expect(h.clock.stop).toHaveBeenCalledWith(10.45)
    expect(h.gains[0]?.disconnected).toBe(true)
    expect(h.transport.getState().playing).toBe(false)

    h.raw.currentTime = 20
    h.transport.play()
    h.transport.play() // playing again restarts: stop at 20, start at 20.1
    expect(h.clock.stop).toHaveBeenLastCalledWith(20)
    expect(h.clock.start).toHaveBeenLastCalledWith(20 + TRANSPORT_START_DELAY_S)
    expect(h.repeats.size).toBe(1)
    expect(h.transport.getState().loopStart).toBeCloseTo(22.1, 9) // 20.1 + one 2 s bar
  })

  it('starts playing when recording is switched on while stopped, with one transport:state', () => {
    const h = makeHarness()
    const seen: boolean[] = []
    h.transport.listen({ recording: (on) => seen.push(on) })

    h.transport.setRecording(true)

    expect(states).toHaveLength(1)
    expect(states[0]).toMatchObject({ playing: true, recording: true })
    expect(h.clock.start).toHaveBeenCalledTimes(1)
    expect(h.clock.start.mock.calls[0]?.[0]).toBeCloseTo(10, 9)
    expect(seen).toEqual([true])
    expect(projects).toHaveLength(0)
  })

  it('records from a playing transport without restarting it, and recording off keeps it playing', () => {
    const h = makeHarness()
    h.transport.play()
    h.raw.currentTime = 12
    const loopStart = h.transport.getState().loopStart

    h.transport.setRecording(true)
    h.transport.setRecording(true) // unchanged: nothing to emit
    h.transport.setRecording(false)

    expect(h.clock.start).toHaveBeenCalledTimes(1)
    expect(h.clock.stop).not.toHaveBeenCalled()
    expect(states.slice(1).map((s) => [s.playing, s.recording, s.loopStart])).toEqual([
      [true, true, loopStart],
      [true, false, loopStart],
    ])
  })

  it('ignores recording off while not recording', () => {
    const h = makeHarness()

    h.transport.setRecording(false)

    expect(states).toHaveLength(0)
  })

  it('ends recording on stop, and tells listeners in order', () => {
    const h = makeHarness()
    const log: string[] = []
    h.transport.listen({
      recording: (on) => log.push(`recording:${on}`),
      stopped: () => log.push('stopped'),
    })
    h.transport.setRecording(true)

    h.transport.stop()

    expect(h.transport.getState()).toMatchObject({ playing: false, recording: false })
    expect(log).toEqual(['recording:true', 'recording:false', 'stopped'])
    expect(states.at(-1)).toMatchObject({ playing: false, recording: false })
    expect(states).toHaveLength(2)
  })

  it('tells listeners when play restarts from position 0, and keeps recording on', () => {
    const h = makeHarness()
    const log: string[] = []
    h.transport.listen({ restarted: () => log.push('restarted') })
    h.transport.setRecording(true)
    log.length = 0

    h.raw.currentTime = 20
    h.transport.play()

    expect(log).toEqual(['restarted'])
    expect(h.transport.getState()).toMatchObject({ recording: true, loopStart: 20.1 })
  })

  it('reports contiguous scheduling windows to listeners, then nothing after stop', () => {
    const h = makeHarness()
    const windows: [number, number][] = []
    const off = h.transport.listen({ window: (from, to) => windows.push([from, to]) })
    h.transport.play() // Transport starts at 10.0

    h.runWindows(10, 3) // callbacks at 10.0, 10.1, 10.2

    expect(windows).toHaveLength(3)
    expect(windows[0]?.[0]).toBe(10)
    expect(windows[0]?.[1]).toBeCloseTo(10.1, 9)
    for (let i = 1; i < windows.length; i++) expect(windows[i]?.[0]).toBe(windows[i - 1]?.[1])

    h.transport.stop()
    h.runWindows(10.3, 2)
    off()
    expect(windows).toHaveLength(3)
  })

  it('tells listeners the span [now, scheduledUntil) to redo on a BPM re-anchor, only while playing', () => {
    const h = makeHarness()
    const log: string[] = []
    const spans: [number, number][] = []
    h.transport.listen({
      window: (from, to) => log.push(`window ${from.toFixed(2)}-${to.toFixed(2)}`),
      reanchored: (from, to) => {
        spans.push([from, to])
        log.push(`reanchored loopStart ${h.transport.getState().loopStart.toFixed(2)}`)
      },
    })
    h.transport.setBpm(100) // stopped: nothing is scheduled, so nothing to redo
    h.transport.play() // starts at 10.0
    h.runWindows(10, 3) // windows up to 10.3; the last ran at currentTime 10.1

    h.raw.currentTime = 10.15
    h.transport.setBpm(96)
    h.runWindows(10.3, 1) // the next window starts where scheduling stopped

    expect(spans).toHaveLength(1)
    expect(spans[0]?.[0]).toBe(10.15)
    expect(spans[0]?.[1]).toBeCloseTo(10.3, 9)
    // loopStart is already the new one when listeners hear of it: 100 bpm loop 4.8 s, 0.15 s in,
    // so 10.15 - (0.15 / 4.8) x 5.0 = 9.99375 at 96 bpm.
    expect(log.slice(-2)).toEqual(['reanchored loopStart 9.99', 'window 10.30-10.40'])
  })

  it('rejects invalid values without emitting or changing state', () => {
    const h = makeHarness()
    const before = h.transport.getState()

    expect(() => h.transport.setBpm(0)).toThrow(RangeError)
    expect(() => h.transport.setBpm(Number.NaN)).toThrow(RangeError)
    expect(() => h.transport.setLoopBars(0)).toThrow(RangeError)
    expect(() => h.transport.setLoopBars(MAX_LOOP_BARS + 1)).toThrow(RangeError)
    expect(() => h.transport.setLoopBars(1.5)).toThrow(RangeError)
    expect(() => h.transport.setTimeSig([0, 4])).toThrow(RangeError)
    expect(() => h.transport.setTimeSig([4, 0])).toThrow(RangeError)
    expect(() => h.transport.setTimeSig([3.5, 4])).toThrow(RangeError)

    expect(states).toHaveLength(0)
    expect(projects).toHaveLength(0)
    expect(h.transport.getState()).toEqual(before)
  })
})
