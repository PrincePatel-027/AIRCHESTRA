import type { PlayableInstrumentId } from '../../contracts/types'

// Issue #24 experiment, lab only. A trial makes a ten-tap run measurable without
// changing free play: no DOM, no audio, no frames, no detector of its own.
// It consumes the gesture events lab.ts already emits, never the CSV log.

// Mirrors PRESS_WINDOW in ../gestures/keys.ts. A trial must not open before the
// gesture owns that much history, or a press already in motion is dropped.
export const REST_WINDOW = 0.16
export const INTENDED_TAPS = 10

export type TrialPhase = 'idle' | 'preparing' | 'ready' | 'running' | 'finished' | 'interrupted'

export interface TrialSettings {
  center: number
  travel: number
}
export interface TrialStart {
  id: string
  note: number
  time: number
}
export interface TrialRelease {
  id: string
  time: number
}
export interface TrialObservation {
  hands: number
  pressed: boolean
}
export interface TrialEntry {
  id: string
  note: number
  time: number
  release?: number
}
export interface TrialCounts {
  strums?: number
  chordSets?: number
  stringsPerStrum?: number[]
  plucks?: number
  bends?: number
  noteOns?: number
  noteOffs?: number
  pitchChanges?: number
  volumeChanges?: number
}
export interface TrialReport {
  trial: number
  instrument: PlayableInstrumentId
  target: number
  intended: number
  phase: TrialPhase
  started?: number
  ended?: number
  settings: TrialSettings
  targetStarts: TrialEntry[]
  otherStarts: TrialEntry[]
  matchedReleases: number
  pendingReleases: string[]
  ids: number
  interrupted?: string
  counts?: TrialCounts
}
export interface TrialView {
  phase: TrialPhase
  target?: number
  targetStarts: number
  otherStarts: number
  ids: number
  pendingReleases: number
  interrupted?: string
}

const plural = (n: number, word: string) => n + ' ' + word + (n === 1 ? '' : 's')

export function createTrialMachine(
  readSettings: () => TrialSettings,
  readInstrument: () => PlayableInstrumentId = () => 'keys',
  readCounts: () => TrialCounts = () => ({}),
) {
  const entries = new Map<string, TrialEntry>()
  const holdovers = new Set<string>()
  let phase: TrialPhase = 'idle'
  let trial = 0
  let target: number | undefined
  let started: number | undefined
  let ended: number | undefined
  let interrupted: string | undefined
  let restSince: number | undefined
  let used: TrialSettings | undefined
  let usedInstrument: PlayableInstrumentId | undefined
  // The last completed or interrupted report, kept until a new trial replaces it.
  let kept: TrialReport | undefined

  function build(): TrialReport | undefined {
    if (target === undefined || started === undefined) return undefined
    const all = [...entries.values()].map((e) => ({ ...e }))
    const counts = readCounts()
    const countSnapshot: TrialCounts = {
      ...counts,
      ...(counts.stringsPerStrum ? { stringsPerStrum: [...counts.stringsPerStrum] } : {}),
    }
    return {
      trial,
      instrument: usedInstrument ?? readInstrument(),
      target,
      intended: INTENDED_TAPS,
      phase,
      started,
      ended,
      settings: used ?? readSettings(),
      targetStarts: all.filter((e) => e.note === target),
      otherStarts: all.filter((e) => e.note !== target),
      matchedReleases: all.filter((e) => e.release !== undefined).length,
      pendingReleases: all.filter((e) => e.release === undefined).map((e) => e.id),
      ids: all.length,
      interrupted,
      ...(Object.keys(countSnapshot).length ? { counts: countSnapshot } : {}),
    }
  }
  const sync = () => {
    kept = build()
  }
  function view(): TrialView {
    const all = [...entries.values()]
    return {
      phase,
      target,
      targetStarts: all.filter((e) => e.note === target).length,
      otherStarts: all.filter((e) => e.note !== target).length,
      ids: all.length,
      pendingReleases: all.filter((e) => e.release === undefined).length,
      interrupted,
    }
  }

  return {
    phase: () => phase,
    target: () => target,
    arm(note: number) {
      if (phase === 'running') return false
      phase = 'preparing'
      target = note
      restSince = undefined
      interrupted = undefined
      return true
    },
    // Called once per tracked frame while a trial is pending.
    observe(time: number, observation: TrialObservation): TrialPhase {
      if (phase !== 'preparing' && phase !== 'ready') return phase
      if (!observation.hands || observation.pressed) {
        restSince = undefined
        phase = 'preparing'
        return phase
      }
      restSince ??= time
      if (time - restSince >= REST_WINDOW) phase = 'ready'
      return phase
    },
    // Notes already sounding are handed in so they are never counted as taps.
    start(time: number, sounding: Iterable<string> = []) {
      if (phase !== 'ready') return false
      trial++
      phase = 'running'
      started = time
      ended = undefined
      interrupted = undefined
      entries.clear()
      holdovers.clear()
      for (const id of sounding) holdovers.add(id)
      used = readSettings()
      usedInstrument = readInstrument()
      sync()
      return true
    },
    noteOn(event: TrialStart) {
      if (phase !== 'running' || holdovers.has(event.id) || entries.has(event.id)) return false
      entries.set(event.id, { id: event.id, note: event.note, time: event.time })
      sync()
      return true
    },
    // Accepted after Finish too, so a release that lands late is still matched.
    noteOff(event: TrialRelease) {
      const entry = entries.get(event.id)
      if (!entry || entry.release !== undefined) return false
      entry.release = event.time
      if (phase === 'running') sync()
      else if (kept) {
        const update = (e: TrialEntry) => (e.id === event.id ? { ...e, release: event.time } : e)
        kept = {
          ...kept,
          targetStarts: kept.targetStarts.map(update),
          otherStarts: kept.otherStarts.map(update),
          matchedReleases: kept.matchedReleases + 1,
          pendingReleases: kept.pendingReleases.filter((id) => id !== event.id),
        }
      }
      return true
    },
    finish(time: number) {
      if (phase !== 'running') return false
      phase = 'finished'
      ended = time
      sync()
      return true
    },
    // A stop, camera loss, page hide, reset or calibration change lands here, so
    // none of them can leave a result that reads like a completed trial.
    interrupt(reason: string, time: number) {
      if (phase === 'preparing' || phase === 'ready') {
        phase = 'idle'
        interrupted = reason
        target = undefined
        restSince = undefined
        return true
      }
      if (phase !== 'running') return false
      phase = 'interrupted'
      interrupted = reason
      ended = time
      sync()
      return true
    },
    view,
    report: () => kept,
    // Counts only. Says nothing about accuracy, latency or physical taps.
    summary() {
      const now = view()
      if (now.target === undefined) return ''
      return [
        plural(now.targetStarts, 'target start'),
        plural(now.otherStarts, 'other start'),
        plural(now.pendingReleases, 'pending release'),
      ].join(', ')
    },
  }
}
