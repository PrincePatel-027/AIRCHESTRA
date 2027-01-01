import { bus } from '../contracts/bus'
import { MAX_LOOP_BARS } from '../contracts/constants'
import type { Key, Project, Scale, Seconds, TransportState } from '../contracts/types'

// TECH_SPEC 12.6 start values. They are L3 parameters, not contract constants.
export const TRANSPORT_START_DELAY_S = 0.1
export const PLAYBACK_WINDOW_S = 0.1 // the metronome is scheduled in the windows playback will use
// TECH_SPEC 9.3: a 5 ms tone burst, 1.5 kHz, 2.5 kHz on the downbeat.
export const CLICK_LENGTH_S = 0.005
export const CLICK_HZ = 1500
export const DOWNBEAT_CLICK_HZ = 2500
/** L2 peaks at 0.98, so a louder click direct to ctx.destination can clip the combined signal. */
export const CLICK_GAIN = 0.02

const EPSILON_S = 1e-9 // two times closer than this are the same beat

/** The parts of Tone's Transport the studio uses; createStudio passes `Tone.getTransport()`.
 *  It is the look-ahead clock only: its own tempo is never changed, so an interval given in
 *  seconds stays that many seconds. Musical time comes from `loopStart` (CONTRACTS). */
export interface TransportClock {
  readonly context: { readonly rawContext: unknown }
  start(time: Seconds): unknown
  stop(time: Seconds): unknown
  scheduleRepeat(callback: (time: Seconds) => void, interval: Seconds, startTime?: Seconds): number
  clear(eventId: number): unknown
}

/** What the recorder and playback need from the transport, without reaching into its clock. */
export interface TransportListener {
  /** A scheduling window: context times [from, to). Windows are contiguous while playing. */
  window?(from: Seconds, to: Seconds): void
  /** The transport went back to loop position 0 while already playing. */
  restarted?(): void
  /** The recording flag changed. */
  recording?(on: boolean): void
  /** The transport stopped. */
  stopped?(): void
  /** A BPM change re-anchored loopStart while playing: [from, to) is now up to the end of what
   *  was already scheduled, to redo on the new grid. The next window starts at `to`. */
  reanchored?(from: Seconds, to: Seconds): void
}

export interface StudioTransport {
  play(): void
  stop(): void
  setRecording(on: boolean): void
  listen(listener: TransportListener): () => void
  setMetronome(on: boolean): void
  setBpm(bpm: number): void
  setTimeSig(timeSig: readonly [number, number]): void
  setLoopBars(bars: number): void
  setKey(key: Key, scale: Scale): void
  setMirrorHands(on: boolean): void
  getState(): TransportState
}

interface Run {
  repeatId: number
  clicks: GainNode // every click of the run goes through it, so disconnecting it silences them
  scheduledUntil: Seconds // windows are scheduled up to this context time
  firstBeat: number // first beat index that clicks: minus one bar with a count-in, else 0
}

function loopSeconds(p: Pick<Project, 'bpm' | 'timeSig' | 'loopBars'>): Seconds {
  return (p.loopBars * p.timeSig[0] * (4 / p.timeSig[1]) * 60) / p.bpm // CONTRACTS loopDuration
}

function mod(value: number, divisor: number): number {
  return ((value % divisor) + divisor) % divisor
}

export function createTransport(options: {
  ctx: BaseAudioContext
  clock: TransportClock
  project: { current: Project }
}): StudioTransport {
  const { ctx, clock, project } = options
  if (clock.context.rawContext !== ctx) {
    throw new Error('studio: the Tone Transport is not on the app AudioContext (Tone.setContext)')
  }

  let run: Run | undefined
  let loopStart: Seconds = ctx.currentTime
  let metronome = false
  let recording = false
  let listeners: TransportListener[] = []

  const getState = (): TransportState => {
    const p = project.current
    return {
      playing: run !== undefined,
      recording,
      bpm: p.bpm,
      timeSig: p.timeSig,
      loopBars: p.loopBars,
      key: p.key,
      scale: p.scale,
      mirrorHands: p.mirrorHands,
      loopStart,
      loopDuration: loopSeconds(p),
    }
  }
  const notify = (call: (listener: TransportListener) => void) => {
    for (const listener of [...listeners]) call(listener)
  }
  const emitState = () => bus.emit('transport:state', getState())
  const emitProject = () => bus.emit('project:changed', project.current)
  const update = (patch: Partial<Project>) => {
    project.current = { ...project.current, ...patch }
  }

  const clickBus = (): GainNode => {
    const gain = ctx.createGain()
    gain.gain.value = CLICK_GAIN
    gain.connect(ctx.destination)
    return gain
  }

  const scheduleClicks = (current: Run, from: Seconds, to: Seconds) => {
    const { bpm, timeSig } = project.current
    const beat = ((4 / timeSig[1]) * 60) / bpm
    const first = Math.max(current.firstBeat, Math.ceil((from - loopStart) / beat - EPSILON_S))
    for (let k = first; loopStart + k * beat < to - EPSILON_S; k++) {
      const time = loopStart + k * beat
      if (time < ctx.currentTime) continue // never play a late burst
      const osc = ctx.createOscillator()
      osc.frequency.value = mod(k, timeSig[0]) === 0 ? DOWNBEAT_CLICK_HZ : CLICK_HZ
      osc.connect(current.clicks)
      osc.start(time)
      osc.stop(time + CLICK_LENGTH_S)
    }
  }

  const onWindow = (current: Run, time: Seconds) => {
    if (run !== current) return
    const to = time + PLAYBACK_WINDOW_S
    if (to <= current.scheduledUntil) return
    const from = current.scheduledUntil
    if (metronome) scheduleClicks(current, from, to)
    current.scheduledUntil = to
    notify((listener) => listener.window?.(from, to))
  }

  // Clicks already scheduled past now follow the old settings: drop them, schedule that span again.
  const regrid = (current: Run) => {
    current.clicks.disconnect()
    current.clicks = clickBus()
    if (metronome) scheduleClicks(current, ctx.currentTime, current.scheduledUntil)
  }

  const halt = (time: Seconds) => {
    if (!run) return
    clock.clear(run.repeatId)
    clock.stop(time)
    run.clicks.disconnect()
    run = undefined
  }

  // Starts the Transport from loop position 0; the caller emits transport:state.
  const startRun = () => {
    const restarting = run !== undefined
    halt(ctx.currentTime)
    const { bpm, timeSig } = project.current
    const startTime = ctx.currentTime + TRANSPORT_START_DELAY_S
    const countIn = metronome
    loopStart = countIn ? startTime + (timeSig[0] * (4 / timeSig[1]) * 60) / bpm : startTime
    const current: Run = {
      repeatId: -1,
      clicks: clickBus(),
      scheduledUntil: startTime,
      firstBeat: countIn ? -timeSig[0] : 0,
    }
    run = current
    clock.start(startTime)
    current.repeatId = clock.scheduleRepeat((time) => onWindow(current, time), PLAYBACK_WINDOW_S, 0)
    if (restarting) notify((listener) => listener.restarted?.())
  }

  return {
    play() {
      startRun()
      emitState()
    },

    stop() {
      if (!run) return
      halt(ctx.currentTime)
      if (recording) {
        recording = false
        notify((listener) => listener.recording?.(false))
      }
      notify((listener) => listener.stopped?.())
      emitState()
    },

    setRecording(on) {
      if (on === recording) return
      recording = on
      notify((listener) => listener.recording?.(on))
      if (on && !run) startRun() // recording from a stopped transport also plays (api.ts)
      emitState()
    },

    listen(listener) {
      listeners = [...listeners, listener]
      return () => {
        listeners = listeners.filter((l) => l !== listener)
      }
    },

    setMetronome(on) {
      metronome = on
      if (run) regrid(run)
      emitState()
    },

    setBpm(bpm) {
      if (!Number.isFinite(bpm) || bpm <= 0) {
        throw new RangeError(`studio: bpm must be a positive number, got ${bpm}`)
      }
      const before = loopSeconds(project.current)
      const ratio = project.current.bpm / bpm
      // Stored musical times scale together. Vocal audio stays at its original time.
      const tracks = project.current.tracks.map((track) =>
        track.instrument === 'vocal'
          ? track
          : {
              ...track,
              notes: track.notes.map((note) => ({
                ...note,
                offset: note.offset * ratio,
                recordedOffset: note.recordedOffset * ratio,
                ...(note.duration === undefined ? {} : { duration: note.duration * ratio }),
                ...(note.bends
                  ? { bends: note.bends.map((b) => ({ ...b, at: b.at * ratio })) }
                  : {}),
              })),
            },
      )
      update({ bpm, tracks })
      if (run) {
        // TECH_SPEC 9.3: keep the loop position at now. During the count-in (now < loopStart)
        // the rest of the count-in is stretched by the same ratio instead.
        const after = loopSeconds(project.current)
        const now = ctx.currentTime
        const elapsed = now - loopStart
        loopStart =
          elapsed < 0
            ? now - elapsed * (after / before)
            : now - (mod(elapsed, before) / before) * after
        regrid(run)
        const until = run.scheduledUntil
        notify((listener) => listener.reanchored?.(now, until))
      }
      emitState()
      emitProject()
    },

    setTimeSig(timeSig) {
      const [beats, unit] = timeSig
      if (!Number.isInteger(beats) || beats < 1 || !Number.isInteger(unit) || unit < 1) {
        throw new RangeError(`studio: time signature must be two positive integers, got ${timeSig}`)
      }
      update({ timeSig: [beats, unit] }) // loopStart stays: TASKS re-anchors on a BPM change only
      if (run) regrid(run)
      emitState()
      emitProject()
    },

    setLoopBars(bars) {
      if (!Number.isInteger(bars) || bars < 1 || bars > MAX_LOOP_BARS) {
        throw new RangeError(`studio: loop bars must be 1-${MAX_LOOP_BARS}, got ${bars}`)
      }
      update({ loopBars: bars })
      emitState()
      emitProject()
    },

    setKey(key, scale) {
      update({ key, scale })
      emitState()
      emitProject()
    },

    setMirrorHands(on) {
      update({ mirrorHands: on }) // no stored note or timing changes, so loopStart stays put
      emitState()
      emitProject()
    },

    getState,
  }
}
