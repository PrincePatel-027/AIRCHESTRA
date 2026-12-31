import { SAMPLE_RATE } from '../../../contracts/constants'
import { drumVoices } from './percussion'
import type { DrumHit, Sound } from './drums'
import type { Strike, Wire } from './strings'

export const MASTER_GAIN = 0.65

// A plucked string's pickup position suppresses some harmonics. High
// partials fade first. Each mode can follow the moving endpoint in flight.
const frequency = (pitch: number) => 440 * 2 ** ((pitch - 69) / 12)
export function instrument() {
  let ctx: AudioContext | undefined, master: GainNode | undefined
  let muted = false
  let tap: GainNode | undefined
  let gate = 0
  let rackTap: GainNode | undefined
  let onReady: ((ctx: AudioContext, monitor: GainNode) => void) | undefined
  const level = document.getElementById('volume') as HTMLInputElement
  const gain = () => (muted ? 0 : (MASTER_GAIN * Number(level.value)) / 85)
  level.oninput = () => {
    if (ctx && master) master.gain.setTargetAtTime(gain(), ctx.currentTime, 0.012)
  }

  type Mode = { osc: OscillatorNode; gain: GainNode; multiple: number }
  const drums = drumVoices()
  const voices = new Map<number, Mode[]>()
  function unlock() {
    if (!ctx || ctx.state === 'closed') {
      ctx = new AudioContext({ sampleRate: SAMPLE_RATE, latencyHint: 'interactive' })
      master = ctx.createGain()
      master.gain.value = gain()
      master.connect(ctx.destination)
      rackTap = ctx.createGain()
      rackTap.gain.value = 0
      onReady?.(ctx, master)
    }
    if (ctx.state === 'suspended') void ctx.resume().catch(() => {})
    return ctx
  }
  function damp(id: number) {
    if (!ctx) return
    const t = ctx.currentTime
    for (const { osc, gain } of voices.get(id) ?? []) {
      gain.gain.cancelAndHoldAtTime(t)
      gain.gain.linearRampToValueAtTime(0, t + 0.018)
      osc.stop(t + 0.022)
    }
    voices.delete(id)
  }
  function pluck({ wire, at, speed }: Strike, delay: number) {
    // Mute controls monitoring. Recording stays separate from the master gain.
    if (!ctx || !master || (muted && !tap) || ctx.state !== 'running') return
    damp(wire.id)
    const t = ctx.currentTime + delay,
      f = frequency(wire.pitch)
    const strength = Math.min(1, 0.24 + speed * 0.44)
    const level = 0.175 * strength
    const modes: Mode[] = []
    const pos = Math.max(0.075, Math.min(0.925, at))
    for (let n = 1; n <= 9; n++) {
      const multiple = n * Math.sqrt(1 + 0.00014 * n * n)
      if (f * multiple > ctx.sampleRate * 0.42) break
      const amp =
        level * (n === 1 ? 1 : (Math.sin(n * Math.PI * pos) * (strength + 0.18)) / n ** 1.45)
      if (Math.abs(amp) < 0.0001) continue
      const osc = ctx.createOscillator(),
        gain = ctx.createGain()
      const end = t + (2.8 + 0.65 * strength) / n ** 0.92
      osc.frequency.setValueAtTime(f * multiple * (1 + 0.004 * strength), t)
      osc.frequency.exponentialRampToValueAtTime(f * multiple, t + 0.052)
      gain.gain.setValueAtTime(0, t)
      gain.gain.linearRampToValueAtTime(amp, t + 0.003)
      gain.gain.exponentialRampToValueAtTime(Math.sign(amp) * 0.00001, end)
      osc.connect(gain).connect(master)
      if (tap && t >= gate) gain.connect(tap)
      osc.onended = () => {
        osc.disconnect()
        gain.disconnect()
        if (n === 1 && voices.get(wire.id) === modes) voices.delete(wire.id)
      }
      osc.start(t)
      osc.stop(end + 0.01)
      modes.push({ osc, gain, multiple })
    }
    voices.set(wire.id, modes)
    return t >= gate ? t : undefined
  }
  function retune(w: Wire) {
    if (!ctx) return
    for (const { osc, multiple } of voices.get(w.id) ?? []) {
      const now = ctx.currentTime
      osc.frequency.cancelAndHoldAtTime(now)
      osc.frequency.setTargetAtTime(frequency(w.pitch) * multiple, now, 0.018)
    }
  }
  function quiet() {
    drums.stop()
    for (const id of voices.keys()) damp(id)
  }
  return {
    configure(init: typeof onReady) {
      onReady = init
    },
    time: () => ctx?.currentTime ?? 0,
    connectRack(output: AudioNode) {
      output.disconnect()
      output.connect(master!)
      output.connect(rackTap!)
    },
    captureNote(when: number) {
      if (!tap || when < gate) return
      rackTap?.gain.setValueAtTime(1, when)
      return when
    },
    unlock,
    output: () => master!,
    get muted() {
      return muted
    },
    capture(bus?: AudioNode, wait = false) {
      gate = wait ? Infinity : 0
      if (rackTap) {
        rackTap.disconnect()
        rackTap.gain.cancelScheduledValues(0)
        rackTap.gain.value = 0
      }
      tap?.disconnect()
      tap = bus ? ctx?.createGain() : undefined
      if (bus && tap) {
        tap.connect(bus)
        rackTap?.connect(tap)
      }
    },
    captureAt(t: number) {
      gate = t
    },
    warm(sound: Sound) {
      if (ctx) drums.warm(sound, ctx)
    },
    strike(hit: DrumHit) {
      if (!ctx || !master || (muted && !tap) || ctx.state !== 'running') return
      const inside = ctx.currentTime >= gate
      const time = drums.play(hit, ctx, master, inside ? tap : undefined)
      return inside ? time : undefined
    },
    pluck,
    retune,
    quiet,
    damp,
    toggle() {
      muted = !muted
      if (muted) quiet()
      if (master && ctx) master.gain.setTargetAtTime(gain(), ctx.currentTime, 0.012)
      return muted
    },
    close() {
      quiet()
      void ctx?.close()
    },
  }
}
