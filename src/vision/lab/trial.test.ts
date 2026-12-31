import { describe, expect, it } from 'vitest'
import { createTrialMachine, INTENDED_TAPS, REST_WINDOW, type TrialSettings } from './trial'

const TARGET = 72
const OTHER = 74
const settings: TrialSettings = { center: 0.7, travel: 0.025 }
const read = () => ({ ...settings })
type Machine = ReturnType<typeof createTrialMachine>

// Arm, satisfy the resting observation and start. Mirrors what lab.ts does per frame.
function run(time = 10, sounding: string[] = []): Machine {
  const machine = createTrialMachine(read)
  machine.arm(TARGET)
  machine.observe(time, { hands: 1, pressed: false })
  machine.observe(time + REST_WINDOW, { hands: 1, pressed: false })
  machine.start(time + REST_WINDOW, sounding)
  return machine
}

describe('trial readiness', () => {
  it('refuses to start before a resting observation and counts nothing', () => {
    const machine = createTrialMachine(read)
    machine.arm(TARGET)
    expect(machine.phase()).toBe('preparing')
    expect(machine.start(1)).toBe(false)
    expect(machine.phase()).toBe('preparing')
    expect(machine.noteOn({ id: 'a', note: TARGET, time: 1 })).toBe(false)
    expect(machine.report()).toBeUndefined()
  })

  it('stays preparing while hands are missing or a finger is already down', () => {
    const machine = createTrialMachine(read)
    machine.arm(TARGET)
    expect(machine.observe(1, { hands: 0, pressed: false })).toBe('preparing')
    expect(machine.observe(1 + REST_WINDOW, { hands: 0, pressed: false })).toBe('preparing')
    expect(machine.observe(2, { hands: 2, pressed: true })).toBe('preparing')
    expect(machine.observe(2 + REST_WINDOW, { hands: 2, pressed: true })).toBe('preparing')
    expect(machine.start(2 + REST_WINDOW)).toBe(false)
  })

  it('becomes ready only after a full rest window of still hands', () => {
    const machine = createTrialMachine(read)
    machine.arm(TARGET)
    expect(machine.observe(5, { hands: 1, pressed: false })).toBe('preparing')
    expect(machine.observe(5 + REST_WINDOW / 2, { hands: 1, pressed: false })).toBe('preparing')
    expect(machine.observe(5 + REST_WINDOW, { hands: 1, pressed: false })).toBe('ready')
    expect(machine.start(5 + REST_WINDOW)).toBe(true)
    expect(machine.phase()).toBe('running')
  })

  it('restarts the rest window when a press interrupts it', () => {
    const machine = createTrialMachine(read)
    machine.arm(TARGET)
    machine.observe(5, { hands: 1, pressed: false })
    expect(machine.observe(5.1, { hands: 1, pressed: true })).toBe('preparing')
    expect(machine.observe(5.1 + REST_WINDOW, { hands: 1, pressed: false })).toBe('preparing')
    expect(machine.observe(5.1 + 2 * REST_WINDOW, { hands: 1, pressed: false })).toBe('ready')
  })
})

describe('trial counting', () => {
  it('keeps target starts, other pitches and distinct ids separate', () => {
    const machine = run()
    machine.noteOn({ id: '1', note: TARGET, time: 11 })
    machine.noteOn({ id: '2', note: OTHER, time: 11.4 })
    machine.noteOn({ id: '3', note: TARGET, time: 11.8 })
    const view = machine.view()
    expect(view.targetStarts).toBe(2)
    expect(view.otherStarts).toBe(1)
    expect(view.ids).toBe(3)
  })

  it('counts every rapid repeat on the target rather than collapsing them', () => {
    const machine = run()
    for (let i = 0; i < 10; i++) {
      machine.noteOn({ id: 'tap' + i, note: TARGET, time: 11 + i * 0.09 })
      machine.noteOff({ id: 'tap' + i, time: 11.04 + i * 0.09 })
    }
    machine.finish(12)
    const report = machine.report()!
    expect(report.targetStarts).toHaveLength(INTENDED_TAPS)
    expect(report.matchedReleases).toBe(INTENDED_TAPS)
    expect(report.pendingReleases).toEqual([])
  })

  it('ignores a note already sounding when the trial starts, and its release', () => {
    const machine = run(10, ['held'])
    expect(machine.noteOn({ id: 'held', note: TARGET, time: 11 })).toBe(false)
    expect(machine.noteOff({ id: 'held', time: 11.5 })).toBe(false)
    machine.noteOn({ id: 'new', note: TARGET, time: 11.6 })
    machine.finish(12)
    const report = machine.report()!
    expect(report.ids).toBe(1)
    expect(report.targetStarts.map((e) => e.id)).toEqual(['new'])
  })

  it('counts one start when two hands share a key, because the gesture shares one id', () => {
    const machine = run()
    machine.noteOn({ id: 'shared', note: TARGET, time: 11 })
    expect(machine.noteOn({ id: 'shared', note: TARGET, time: 11.2 })).toBe(false)
    machine.noteOff({ id: 'shared', time: 11.9 })
    machine.finish(12)
    const report = machine.report()!
    expect(report.ids).toBe(1)
    expect(report.matchedReleases).toBe(1)
  })

  it('counts a chord as separate ids on separate pitches', () => {
    const machine = run()
    machine.noteOn({ id: 'a', note: TARGET, time: 11 })
    machine.noteOn({ id: 'b', note: OTHER, time: 11 })
    machine.noteOn({ id: 'c', note: OTHER + 2, time: 11 })
    machine.finish(12)
    const report = machine.report()!
    expect(report.targetStarts).toHaveLength(1)
    expect(report.otherStarts).toHaveLength(2)
    expect(report.pendingReleases).toEqual(['a', 'b', 'c'])
  })

  it('counts nothing while idle', () => {
    const machine = createTrialMachine(read)
    expect(machine.phase()).toBe('idle')
    expect(machine.noteOn({ id: 'x', note: TARGET, time: 1 })).toBe(false)
    expect(machine.noteOff({ id: 'x', time: 2 })).toBe(false)
    expect(machine.report()).toBeUndefined()
  })
})

describe('trial releases', () => {
  it('lists a still-held note as pending and matches its late release after finish', () => {
    const machine = run()
    machine.noteOn({ id: 'late', note: TARGET, time: 11 })
    machine.finish(12)
    expect(machine.report()!.pendingReleases).toEqual(['late'])
    expect(machine.noteOff({ id: 'late', time: 12.6 })).toBe(true)
    const report = machine.report()!
    expect(report.pendingReleases).toEqual([])
    expect(report.matchedReleases).toBe(1)
    expect(report.targetStarts[0].release).toBe(12.6)
  })

  it('asserts one off per started id after cleanup', () => {
    const machine = run()
    const ids = ['a', 'b', 'c']
    for (const id of ids) machine.noteOn({ id, note: TARGET, time: 11 })
    machine.finish(12)
    for (const id of ids) expect(machine.noteOff({ id, time: 12.2 })).toBe(true)
    for (const id of ids) expect(machine.noteOff({ id, time: 12.4 })).toBe(false)
    const report = machine.report()!
    expect(report.matchedReleases).toBe(ids.length)
    expect(report.pendingReleases).toEqual([])
  })
})

describe('trial interruption', () => {
  it.each([
    ['camera stopped', 'camera stopped'],
    ['camera lost', 'camera lost'],
    ['camera muted', 'camera muted'],
    ['page hidden', 'page hidden'],
    ['calibration changed', 'calibration changed'],
  ])('marks a trial interrupted by %s rather than completed', (_label, reason) => {
    const machine = run()
    machine.noteOn({ id: '1', note: TARGET, time: 11 })
    expect(machine.interrupt(reason, 11.5)).toBe(true)
    const report = machine.report()!
    expect(report.phase).toBe('interrupted')
    expect(report.interrupted).toBe(reason)
    expect(report.ended).toBe(11.5)
  })

  it('returns to idle with no report when cancelled before the trial starts', () => {
    const machine = createTrialMachine(read)
    machine.arm(TARGET)
    expect(machine.interrupt('cancelled', 3)).toBe(true)
    expect(machine.phase()).toBe('idle')
    expect(machine.view().interrupted).toBe('cancelled')
    expect(machine.report()).toBeUndefined()
  })

  it('preserves a completed report when a later stop arrives', () => {
    const machine = run()
    machine.noteOn({ id: '1', note: TARGET, time: 11 })
    machine.noteOff({ id: '1', time: 11.2 })
    machine.finish(12)
    expect(machine.interrupt('camera stopped', 13)).toBe(false)
    const report = machine.report()!
    expect(report.phase).toBe('finished')
    expect(report.interrupted).toBeUndefined()
    expect(report.ended).toBe(12)
  })
})

describe('trial report', () => {
  it('records id, instrument, target, intended count, phase, times and calibration settings', () => {
    const machine = createTrialMachine(read, () => 'tabla')
    machine.arm(TARGET)
    machine.observe(20, { hands: 1, pressed: false })
    machine.observe(20 + REST_WINDOW, { hands: 1, pressed: false })
    machine.start(20 + REST_WINDOW)
    machine.noteOn({ id: '1', note: TARGET, time: 21 })
    machine.noteOff({ id: '1', time: 21.2 })
    machine.finish(22)
    const report = machine.report()!
    expect(report).toMatchObject({
      trial: 1,
      instrument: 'tabla',
      target: TARGET,
      intended: INTENDED_TAPS,
      phase: 'finished',
      started: 20 + REST_WINDOW,
      ended: 22,
      settings: { center: 0.7, travel: 0.025 },
      matchedReleases: 1,
      ids: 1,
    })
    expect(report.targetStarts).toEqual([{ id: '1', note: TARGET, time: 21, release: 21.2 }])
  })

  it('numbers consecutive trials and clears the previous counts', () => {
    const machine = run(10)
    machine.noteOn({ id: 'old', note: TARGET, time: 11 })
    machine.finish(12)
    expect(machine.report()!.trial).toBe(1)
    machine.arm(OTHER)
    machine.observe(20, { hands: 1, pressed: false })
    machine.observe(20 + REST_WINDOW, { hands: 1, pressed: false })
    machine.start(20 + REST_WINDOW)
    const report = machine.report()!
    expect(report.trial).toBe(2)
    expect(report.target).toBe(OTHER)
    expect(report.ids).toBe(0)
    expect(report.targetStarts).toEqual([])
  })

  it('reports a plain result line without accuracy or latency wording', () => {
    const machine = run()
    for (let i = 0; i < 10; i++) {
      machine.noteOn({ id: 't' + i, note: TARGET, time: 11 + i * 0.1 })
      machine.noteOff({ id: 't' + i, time: 11.05 + i * 0.1 })
    }
    machine.noteOn({ id: 'o', note: OTHER, time: 12.5 })
    machine.noteOff({ id: 'o', time: 12.6 })
    machine.finish(13)
    expect(machine.summary()).toBe('10 target starts, 1 other start, 0 pending releases')
  })

  it('pluralises a single start and pending release correctly', () => {
    const machine = run()
    machine.noteOn({ id: '1', note: TARGET, time: 11 })
    machine.finish(12)
    expect(machine.summary()).toBe('1 target start, 0 other starts, 1 pending release')
  })

  it('adds only the selected instrument check counts when they exist', () => {
    const machine = createTrialMachine(
      read,
      () => 'guitar',
      () => ({ strums: 10, chordSets: 9, stringsPerStrum: [6, 6, 6, 6, 6, 6, 6, 6, 5, 6] }),
    )
    machine.arm(0)
    machine.observe(30, { hands: 2, pressed: false })
    machine.observe(30 + REST_WINDOW, { hands: 2, pressed: false })
    machine.start(30 + REST_WINDOW)
    machine.finish(31)

    expect(machine.report()).toMatchObject({
      instrument: 'guitar',
      counts: {
        strums: 10,
        chordSets: 9,
        stringsPerStrum: [6, 6, 6, 6, 6, 6, 6, 6, 5, 6],
      },
    })
    expect(run().report()!.counts).toBeUndefined()
  })
})

it('keeps the completed target and phase when a late release arrives during the next preparation', () => {
  const machine = createTrialMachine(() => ({ center: 0.7, travel: 0.025 }))
  machine.arm(60)
  machine.observe(0, { hands: 1, pressed: false })
  machine.observe(0.2, { hands: 1, pressed: false })
  machine.start(0.2)
  machine.noteOn({ id: 'old', note: 60, time: 0.24 })
  machine.finish(0.28)
  machine.arm(62)
  machine.noteOff({ id: 'old', time: 0.3 })
  expect(machine.report()).toMatchObject({
    target: 60,
    phase: 'finished',
    matchedReleases: 1,
    pendingReleases: [],
  })
})
