// The theremin voice: a Tone Synth with portamento into a Tone Vibrato (TASKS L2.4, TECH_SPEC 9.2 and 12.6).
import * as Tone from 'tone'
import type { Midi, NoteEvent, Seconds } from '../contracts/types'
import type { ScheduledVoice } from './schedule'
import type { ToneContext } from './tone-context'
import { RELEASE_MS } from './voices'

// Lane parameters, TECH_SPEC 12.6 (start values, not shared constants).
export const THEREMIN_PORTAMENTO_S = 0.05
export const THEREMIN_VIBRATO_HZ = 5.5
export const THEREMIN_VIBRATO_DEPTH = 0.1
// Short enough to start at once, long enough not to click (lane choice, not in TECH_SPEC).
export const THEREMIN_ATTACK_S = 0.01

export const midiToHz = (midi: number): number => 440 * 2 ** ((midi - 69) / 12)

export interface Theremin {
  /** Starts `e` at `start` (already clamped) at linear `level`; the table owns the returned voice. */
  play(e: NoteEvent, start: Seconds, level: number): ScheduledVoice
  dispose(): void
}

/** One monophonic synth per rack, built on the rack's Tone context the first time the theremin plays, never at
 *  module top level. Graph: Synth -> Vibrato -> native GainNode (the voice gain the table fades) -> channel. */
export function createTheremin(
  ctx: BaseAudioContext,
  tone: ToneContext,
  destination: AudioNode,
): Theremin {
  const gain = ctx.createGain()
  gain.gain.value = 0
  gain.connect(destination)
  const vibrato = new Tone.Vibrato({
    context: tone,
    frequency: THEREMIN_VIBRATO_HZ,
    depth: THEREMIN_VIBRATO_DEPTH,
  })
  const synth = new Tone.Synth({
    context: tone,
    portamento: THEREMIN_PORTAMENTO_S,
    oscillator: { type: 'sine' },
    envelope: {
      attack: THEREMIN_ATTACK_S,
      decay: 0,
      sustain: 1,
      release: RELEASE_MS.theremin / 1000,
    },
  })
  synth.connect(vibrato)
  vibrato.connect(gain)

  return {
    play(e, start, level) {
      const note: Midi = e.note
      gain.gain.cancelScheduledValues(start)
      gain.gain.setValueAtTime(level, start)
      // Velocity is in the native gain (noteGain), so the envelope always peaks at 1.
      synth.triggerAttack(midiToHz(note), start, 1)
      return {
        id: e.id,
        instrument: 'theremin',
        start,
        level,
        gain: gain.gain,
        releaseS: RELEASE_MS.theremin / 1000,
        // setNote glides over the portamento while the synth sounds (Tone Monophonic.setNote).
        bendTo: (semitones, time) => synth.setNote(midiToHz(note + semitones), time),
        stop(when) {
          // A cancel at or before the start stops here: the gain is 0 from `when` on, so nothing sounds.
          gain.gain.setValueAtTime(0, when)
          synth.triggerRelease(when)
        },
      }
    },
    dispose() {
      synth.dispose()
      vibrato.dispose()
      gain.disconnect()
    },
  }
}
