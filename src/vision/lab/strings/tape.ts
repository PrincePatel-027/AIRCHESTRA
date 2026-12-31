import {
  DEFAULT_BPM,
  DEFAULT_LOOP_BARS,
  DEFAULT_TIME_SIG,
  MAX_TRACKS,
} from '../../../contracts/constants'
import type { Strike } from './strings'
import type { DrumHit } from './drums'
import { isChannel, levels, type Channel } from './mix'
export type Marker = Strike | DrumHit

const bar = ((60 / DEFAULT_BPM) * DEFAULT_TIME_SIG[0] * 4) / DEFAULT_TIME_SIG[1]
export const lengths = [bar, bar * 2, bar * DEFAULT_LOOP_BARS]
export const maxLayers = MAX_TRACKS
export type Command = 'record' | 'pause' | 'undo' | 'clear' | 'hide'
export type Action =
  | { command: Command; seconds?: number }
  | { hit: Marker; frame: number }
  | { adjust: number; mix: Channel }
  | { remove: number }
type Mode = 'idle' | 'armed' | 'recording' | 'playing' | 'paused'
export type Take = {
  mix?: Channel
  samples: Float32Array<ArrayBuffer>
  markers: Map<number, Marker[]>
  count: number
}
export type Status = {
  mode: Mode
  layers: number
  cursor: number
  length: number
  written: number
  peaks: number[]
  meters: number[]
}
export type MixRequest = { request: number; mix: Float32Array<ArrayBuffer> }
export type Restore = { session: number; restore: Take[]; peaks: number[] }
export type Message = (
  Status | { echo: Marker } | { take: Take } | MixRequest | { request: number; mix: null }
) & { session: number }
const playbackGain = (layers: number) => (layers ? 0.88 / Math.sqrt(layers) : 0)

// The standalone lab copies only its own live synth into a circular buffer.
// The playhead is an integer sample index, independent of video and browser paints.
export function tape(rate: number, echo: (s: Marker) => void, commit?: (layer: Take) => void) {
  // Write the autosave copy alongside the live buffer. Transferring this
  // copy at the end never detaches the playing audio or copies old layers.
  let copy: Float32Array<ArrayBuffer> | undefined
  const takes: Take[] = []
  let targets: number[] = []
  let gains: number[] = []
  const meters: number[] = []
  let ramp = 0
  let mode: Mode = 'idle',
    length = 0,
    cursor = 0,
    written = 0,
    start = 0
  let pending: Take | undefined
  let beforeArm: Mode = 'idle'
  let last = 0,
    fade = 0
  const edge = Math.max(1, Math.round(rate * 0.004))
  const peaks = Array<number>(64).fill(0)
  function refresh(smooth = false) {
    targets = levels(takes)
    ramp = smooth && mode !== 'paused' ? edge : 0
    if (!ramp) gains = [...targets]
    meters.length = takes.length
    meters.fill(0)
  }
  function reset() {
    takes.length = 0
    refresh()
    pending = undefined
    copy = undefined
    mode = 'idle'
    cursor = written = length = start = 0
    peaks.fill(0)
  }
  function finish() {
    if (!pending) return
    if (written < Math.min(rate * 0.25, length)) {
      pending = undefined
      copy = undefined
      mode = takes.length ? beforeArm : 'idle'
      if (!takes.length) reset()
      written = 0
      return
    }
    // A manual first pass sets a custom period. Overdubs always preserve it.
    if (!takes.length) {
      length = written
      cursor = 0
    }
    const n = Math.min(edge, Math.floor(written / 2))
    for (let i = 0; i < n; i++) {
      const end = (start + written - i - 1) % length
      pending.samples[end] *= i / n
      if (copy) copy[end] = pending.samples[end]
    }
    takes.push(pending)
    refresh()
    if (copy && commit) commit({ ...pending, samples: copy.subarray(0, length) })
    copy = undefined
    pending = undefined
    written = 0
    mode = 'playing'
  }
  function remove(index: number) {
    if (pending || !Number.isInteger(index) || !takes[index]) return
    takes.splice(index, 1)
    if (!takes.length) reset()
    else {
      // Keep the remaining layers at their current phase, including a paused loop.
      refresh()
      if (mode === 'playing') fade = 0
    }
  }
  function command(action: Action, frame: number) {
    if ('remove' in action) return remove(action.remove)
    if ('adjust' in action) {
      const layer = takes[action.adjust]
      if (!layer || !Number.isInteger(action.adjust) || !isChannel(action.mix)) return
      layer.mix = action.mix
      refresh(true)
      return
    }
    if ('hit' in action) {
      // The sound itself determines the start. Markers drive visuals only.
      if (!pending || pending.count >= 2048) return
      const pos =
        pending.count === 0
          ? start
          : (cursor + Math.max(-written, action.frame - frame) + length) % length
      const group = pending.markers.get(pos)
      if (group) group.push(action.hit)
      else pending.markers.set(pos, [action.hit])
      pending.count++
      return
    }
    switch (action.command) {
      case 'clear':
        reset()
        break
      case 'undo':
        if (pending) discard()
        else remove(takes.length - 1)
        break
      case 'hide':
        if (pending) discard()
        if (takes.length) mode = 'paused'
        break
      case 'pause':
        if (mode === 'playing') mode = 'paused'
        else if (mode === 'paused') mode = 'playing'
        break
      case 'record':
        if (pending) {
          finish()
          break
        }
        if (takes.length >= maxLayers || mode === 'paused') break
        if (!takes.length) {
          const seconds = action.seconds ?? lengths.at(-1)!
          if (!lengths.includes(seconds)) return
          length = Math.round(seconds * rate)
        }
        beforeArm = mode
        start = cursor
        pending = { samples: new Float32Array(length), markers: new Map(), count: 0 }
        if (commit) copy = new Float32Array(length)
        mode = 'armed'
        break
    }
  }
  function discard() {
    copy = undefined
    pending = undefined
    written = 0
    if (!takes.length) reset()
    else mode = beforeArm
  }
  function render(input: Float32Array | undefined, output: Float32Array) {
    if (
      !fade &&
      (mode === 'idle' || mode === 'paused' || (mode === 'armed' && !takes.length && !input))
    ) {
      output.fill(0)
      return
    }
    for (let i = 0; i < output.length; i++) {
      const live = input?.[i] ?? 0
      if (mode === 'armed' && Math.abs(live) > 1e-6) {
        // The previous layers have kept playing while we waited for a pluck.
        if (pending && cursor !== start && pending.markers.size) {
          const hits = pending.markers.get(start)
          if (hits) {
            pending.markers.delete(start)
            pending.markers.set(cursor, hits)
          }
        }
        start = cursor
        mode = 'recording'
      }
      if (mode === 'idle' || mode === 'paused' || (mode === 'armed' && !takes.length)) {
        if (fade > 0) {
          last *= (fade - 1) / fade
          fade--
          output[i] = last
        } else output[i] = 0
        continue
      }
      let sample = 0
      for (let k = 0; k < takes.length; k++) {
        const layer = takes[k]
        // Interpolate across audio samples to avoid a step when a fader moves.
        if (ramp) gains[k] = ramp === 1 ? targets[k] : gains[k] + (targets[k] - gains[k]) / ramp
        if (!gains[k]) continue
        const signal = layer.samples[cursor] * gains[k]
        sample += signal
        if (!targets[k]) continue
        meters[k] = Math.max(meters[k], Math.abs(signal))
        const strikes = layer.markers.get(cursor)
        if (strikes) for (let j = 0; j < strikes.length; j++) echo(strikes[j])
      }
      if (ramp) ramp--
      // Nothing from the replay bus ever feeds the new layer.
      if (mode === 'recording' && pending) {
        pending.samples[cursor] = live * Math.min(1, written / Math.max(1, edge * 0.25))
        if (copy) copy[cursor] = pending.samples[cursor]
        written++
      }
      const level = playbackGain(takes.length)
      const blend = fade / edge
      output[i] = last = sample * level * blend + last * (1 - blend)
      if (fade < edge) fade++
      const bin = Math.floor((cursor * peaks.length) / length)
      if (cursor === 0 || bin !== Math.floor(((cursor - 1) * peaks.length) / length)) peaks[bin] = 0
      peaks[bin] = Math.max(peaks[bin], Math.abs(sample), mode === 'recording' ? Math.abs(live) : 0)
      if (++cursor === length) cursor = 0
      if (written === length) finish()
    }
  }
  // Committed takes are immutable. Snapshot their references at the click,
  // so even an undo or a new recording cannot change half of the download.
  // Bound work per audio callback and never advance the live playhead here.
  function mixdown(target: Float32Array) {
    if (!takes.length || pending || target.length !== length) return
    const sources = takes.map((t) => t.samples)
    // refresh replaces the array, so a later fader move cannot affect this file.
    const mix = targets
    const gain = playbackGain(sources.length)
    let pos = 0
    return () => {
      const end = Math.min(target.length, pos + 2048)
      for (; pos < end; pos++) {
        let sum = 0
        for (let k = 0; k < sources.length; k++) sum += sources[k][pos] * mix[k]
        target[pos] = sum * gain
      }
      return pos === target.length
    }
  }
  return {
    restore(layers: Take[], preview: number[]) {
      reset()
      last = fade = 0
      if (!layers.length) return
      length = layers[0].samples.length
      takes.push(...layers)
      refresh()
      mode = 'paused'
      for (let i = 0; i < peaks.length; i++) peaks[i] = preview[i] ?? 0
    },
    mixdown,
    command,
    render,
    status(resetMeters = false): Status {
      const readings = mode === 'paused' ? meters.map(() => 0) : [...meters]
      if (resetMeters) meters.fill(0)
      return {
        mode,
        layers: takes.length,
        cursor,
        length,
        written,
        peaks: [...peaks],
        meters: readings,
      }
    },
    active: () =>
      mode === 'playing' || mode === 'recording' || (mode === 'armed' && takes.length > 0),
  }
}
