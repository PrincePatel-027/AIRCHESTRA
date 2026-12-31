import { describe, expect, it, vi } from 'vitest'
import { GHOST_FADE_MS } from '../contracts/constants'
import type { InstrumentId } from '../contracts/types'
import {
  BEND_SMOOTH_S,
  MAX_VOICES,
  VEL_GAIN_FLOOR,
  createVoiceTable,
  noteGain,
  planCancel,
  startAt,
  type ScheduledVoice,
} from './schedule'

const FADE_S = GHOST_FADE_MS / 1000

function fakeParam() {
  return {
    value: 0,
    setTargetAtTime: vi.fn(),
    setValueAtTime: vi.fn(),
    linearRampToValueAtTime: vi.fn(),
    cancelScheduledValues: vi.fn(),
  }
}

function fakeVoice(id: string, start: number, instrument: InstrumentId = 'sitar', level = 0.8) {
  const gain = fakeParam()
  const detune = fakeParam()
  const voice = {
    id,
    instrument,
    start,
    level,
    gain: gain as unknown as AudioParam,
    detune: detune as unknown as AudioParam,
    releaseS: 0.03,
    stop: vi.fn<(when: number) => void>(),
  } satisfies ScheduledVoice
  return { voice, gain, detune }
}

function table(nowValue = 0) {
  const clock = { now: nowValue }
  return { clock, voices: createVoiceTable(() => clock.now) }
}

describe('startAt: event.time, clamped to currentTime', () => {
  it('keeps a future time exactly', () => {
    expect(startAt(2.5, 1)).toBe(2.5)
  })
  it('clamps a late start to now, so it plays at once', () => {
    expect(startAt(0.9, 1.2)).toBe(1.2)
  })
})

describe('noteGain: NoteEvent.gain after the velocity curve', () => {
  it('follows FLOOR + (1 - FLOOR) * v^2, then multiplies by gain', () => {
    expect(noteGain(0)).toBeCloseTo(VEL_GAIN_FLOOR)
    expect(noteGain(1)).toBeCloseTo(1)
    expect(noteGain(0.5)).toBeCloseTo(VEL_GAIN_FLOOR + (1 - VEL_GAIN_FLOOR) * 0.25)
    expect(noteGain(0.5, 0.5)).toBeCloseTo((VEL_GAIN_FLOOR + (1 - VEL_GAIN_FLOOR) * 0.25) * 0.5)
  })
  it('gain scales the curved value, not the velocity', () => {
    // Gain applied to velocity before the curve would give 0.1 + 0.9 * 0.5^2 = 0.325, not 0.5.
    expect(noteGain(1, 0.5)).toBeCloseTo(0.5)
  })
  it('absent gain is 1 and inputs are clamped to 0-1', () => {
    expect(noteGain(0.7)).toBe(noteGain(0.7, 1))
    expect(noteGain(2, 3)).toBeCloseTo(1)
    expect(noteGain(-1, -1)).toBe(0)
  })
})

describe('planCancel', () => {
  it('a cancel before or at the start never sounds', () => {
    expect(planCancel(2, 1.9, 1)).toEqual({ kind: 'silent', stopAt: 2 })
    expect(planCancel(2, 2, 1)).toEqual({ kind: 'silent', stopAt: 2 })
  })
  it('a later cancel fades over GHOST_FADE_MS from its time', () => {
    expect(planCancel(2, 2.1, 1)).toEqual({ kind: 'fade', from: 2.1, to: 2.1 + FADE_S })
  })
  it('a cancel that arrives after its time has passed and the voice started fades from now', () => {
    expect(planCancel(1, 0.9, 1.05)).toEqual({ kind: 'fade', from: 1.05, to: 1.05 + FADE_S })
  })
})

describe('voice table', () => {
  it('cancel at or before start stops the source at its start and never ramps the gain', () => {
    for (const cancelTime of [1.5, 2]) {
      const { voices } = table(1)
      const { voice, gain } = fakeVoice('n1', 2)
      voices.add(voice)
      voices.cancel({ id: 'n1', time: cancelTime })
      expect(voice.stop).toHaveBeenCalledTimes(1)
      expect(voice.stop).toHaveBeenCalledWith(2)
      expect(gain.setValueAtTime).not.toHaveBeenCalled()
      expect(gain.linearRampToValueAtTime).not.toHaveBeenCalled()
    }
  })

  it('cancel after start ramps level -> 0 over GHOST_FADE_MS from e.time and stops after the ramp', () => {
    const { voices } = table(2)
    const { voice, gain } = fakeVoice('n1', 1, 'keys', 0.6)
    voices.add(voice)
    voices.cancel({ id: 'n1', time: 2.5 })
    expect(gain.cancelScheduledValues).toHaveBeenCalledWith(2.5)
    expect(gain.setValueAtTime).toHaveBeenCalledWith(0.6, 2.5)
    expect(gain.linearRampToValueAtTime).toHaveBeenCalledWith(0, 2.5 + FADE_S)
    expect(voice.stop).toHaveBeenCalledWith(2.5 + FADE_S)
    // Hold, then ramp: the hold comes first so the ramp starts at the voice level (no click).
    expect(gain.setValueAtTime.mock.invocationCallOrder[0]).toBeLessThan(
      gain.linearRampToValueAtTime.mock.invocationCallOrder[0],
    )
  })

  it('a late cancel (time already past) fades from currentTime, not from the past', () => {
    const { voices } = table(3)
    const { voice, gain } = fakeVoice('n1', 1)
    voices.add(voice)
    voices.cancel({ id: 'n1', time: 2 })
    expect(gain.setValueAtTime).toHaveBeenCalledWith(voice.level, 3)
    expect(gain.linearRampToValueAtTime).toHaveBeenCalledWith(0, 3 + FADE_S)
  })

  it('cancel and bend of unknown note ids are no-ops; a second cancel is a no-op', () => {
    const { voices } = table(0)
    const { voice, gain, detune } = fakeVoice('n1', 1)
    voices.add(voice)
    voices.cancel({ id: 'nope', time: 2 })
    voices.bend({ instrument: 'sitar', noteId: 'nope', semitones: 1, time: 2 })
    expect(voice.stop).not.toHaveBeenCalled()
    expect(detune.setTargetAtTime).not.toHaveBeenCalled()
    expect(voices.size).toBe(1)

    voices.cancel({ id: 'n1', time: 0.5 })
    voices.cancel({ id: 'n1', time: 0.5 })
    expect(voice.stop).toHaveBeenCalledTimes(1)
    expect(gain.setValueAtTime).not.toHaveBeenCalled()
    expect(voices.size).toBe(0)
  })

  it('a note-scoped bend moves only that note, in cents, clamped in time', () => {
    const { voices } = table(4)
    const a = fakeVoice('a', 1)
    const b = fakeVoice('b', 1)
    voices.add(a.voice)
    voices.add(b.voice)
    voices.bend({ instrument: 'sitar', noteId: 'a', semitones: 1.5, time: 3 })
    expect(a.detune.setTargetAtTime).toHaveBeenCalledWith(150, 4, BEND_SMOOTH_S)
    expect(b.detune.setTargetAtTime).not.toHaveBeenCalled()
  })

  it('a note-scoped bend naming another instrument does nothing', () => {
    const { voices } = table(0)
    const a = fakeVoice('a', 1, 'sitar')
    voices.add(a.voice)
    voices.bend({ instrument: 'guitar', noteId: 'a', semitones: 1, time: 2 })
    expect(a.detune.setTargetAtTime).not.toHaveBeenCalled()
  })

  it('a bend without noteId moves every sounding note of that instrument only', () => {
    const { voices } = table(0)
    const s1 = fakeVoice('s1', 1, 'sitar')
    const s2 = fakeVoice('s2', 1, 'sitar')
    const g = fakeVoice('g', 1, 'guitar')
    for (const v of [s1, s2, g]) voices.add(v.voice)
    voices.bend({ instrument: 'sitar', semitones: -2, time: 2 })
    expect(s1.detune.setTargetAtTime).toHaveBeenCalledWith(-200, 2, BEND_SMOOTH_S)
    expect(s2.detune.setTargetAtTime).toHaveBeenCalledWith(-200, 2, BEND_SMOOTH_S)
    expect(g.detune.setTargetAtTime).not.toHaveBeenCalled()
  })

  it('a bend adds to the cents the voice is already detuned by to reach its note', () => {
    const { voices } = table(0)
    const a = fakeVoice('a', 1, 'keys')
    voices.add({ ...a.voice, cents: -200 })
    voices.bend({ instrument: 'keys', noteId: 'a', semitones: 0.5, time: 2 })
    expect(a.detune.setTargetAtTime).toHaveBeenCalledWith(-150, 2, BEND_SMOOTH_S)
  })

  it('release holds the level, ramps to 0 over releaseS from e.time and stops after it; once only', () => {
    const { voices } = table(1)
    const { voice, gain } = fakeVoice('n1', 1, 'keys', 0.6)
    voices.add(voice)
    voices.release({ id: 'n1', time: 2 })
    voices.release({ id: 'n1', time: 2 })
    expect(gain.setValueAtTime).toHaveBeenCalledWith(0.6, 2)
    expect(gain.linearRampToValueAtTime).toHaveBeenCalledWith(0, 2 + 0.03)
    expect(voice.stop).toHaveBeenCalledTimes(1)
    expect(voice.stop).toHaveBeenCalledWith(2 + 0.03)
    expect(voices.size).toBe(0)
  })

  it('release before the voice starts begins at its start; a past release begins now', () => {
    const early = table(0)
    const a = fakeVoice('a', 2)
    early.voices.add(a.voice)
    early.voices.release({ id: 'a', time: 1 })
    expect(a.gain.linearRampToValueAtTime).toHaveBeenCalledWith(0, 2 + 0.03)

    const late = table(3)
    const b = fakeVoice('b', 1)
    late.voices.add(b.voice)
    late.voices.release({ id: 'b', time: 2 })
    expect(b.gain.linearRampToValueAtTime).toHaveBeenCalledWith(0, 3 + 0.03)
  })

  it('remove forgets an ended voice; release of an unknown id is a no-op', () => {
    const { voices } = table(0)
    const { voice } = fakeVoice('n1', 1)
    voices.add(voice)
    voices.remove('n1')
    voices.release({ id: 'n1', time: 2 })
    voices.cancel({ id: 'n1', time: 2 })
    expect(voice.stop).not.toHaveBeenCalled()
    expect(voices.size).toBe(0)
  })

  it('MAX_VOICES is 32: voice 33 steals the oldest; one not started yet is stopped at its start, unheard', () => {
    expect(MAX_VOICES).toBe(32)
    const { voices } = table(0)
    const made = Array.from({ length: 33 }, (_, i) => fakeVoice(`n${i}`, 1 + i))
    for (const { voice } of made.slice(0, 32)) voices.add(voice)
    expect(voices.size).toBe(32)
    voices.add(made[32].voice)
    expect(voices.size).toBe(32)
    expect(made[0].voice.stop).toHaveBeenCalledWith(1)
    expect(made[0].gain.linearRampToValueAtTime).not.toHaveBeenCalled()
    expect(made.slice(1).every(({ voice }) => voice.stop.mock.calls.length === 0)).toBe(true)
    // Re-adding a held id replaces it in place and steals nothing.
    voices.add(made[32].voice)
    expect(made[1].voice.stop).not.toHaveBeenCalled()
  })

  it('a voice without detune ignores bends', () => {
    const { voices } = table(0)
    const { voice } = fakeVoice('p', 1, 'tabla')
    const pad: ScheduledVoice = { ...voice, detune: undefined }
    voices.add(pad)
    expect(() => voices.bend({ instrument: 'tabla', semitones: 1, time: 2 })).not.toThrow()
  })
})
