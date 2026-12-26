import type { Key, Midi, PlayableInstrumentId, Scale } from './types'

export type GestureFamily = 'strike' | 'strum' | 'pluck' | 'continuous'

export interface Line {
  // a horizontal line: a pad's strike surface, a string, or the pluck line
  id: string
  label: string // overlay text; for keys, sitar and guitar L6 shows the computed note name instead
  x0: number
  x1: number // x range, x0 inclusive, x1 exclusive
  y: number
  note?: Midi // fixed note (tabla, drumkit)
  degree?: number // scale degree: sounds degreeToMidi(key, scale, degree) (keys)
  chordTone?: number // guitar strings: index into the current chord voicing, 0 = lowest
}

export interface Rect {
  // a region read by the other hand, or the theremin's areas
  id: string
  label: string
  x0: number
  y0: number
  x1: number
  y1: number
  degree?: number // guitar chord selector: scale degree of the chord root
}

export interface InstrumentDef {
  id: PlayableInstrumentId
  gesture: GestureFamily
  points: readonly number[] // landmark indices that play
  lineHand: 'any' | 'Left' | 'Right' // which hand plays the lines
  lines: readonly Line[]
  rects: readonly Rect[]
  extraNotes?: { id: string; label: string; note: number }[]
  samples: readonly string[] // file names under public/samples/<id>/
  velocityLayers: readonly number[] // layer = 1 + number of thresholds <= velocity; [] = one layer
}

const keysLines: readonly Line[] = Array.from({ length: 15 }, (_, degree) => {
  const x0 = 0.04 + (degree * 0.92) / 15
  return {
    id: `k${degree}`,
    label: `k${degree}`,
    degree,
    x0,
    x1: x0 + 0.92 / 15,
    y: 0.7,
  }
})

export const INSTRUMENTS: Readonly<Record<PlayableInstrumentId, InstrumentDef>> = {
  tabla: {
    id: 'tabla',
    gesture: 'strike',
    points: [8],
    lineHand: 'any',
    lines: [
      { id: 'ge', label: 'ge', note: 63, x0: 0.06, x1: 0.28, y: 0.74 },
      { id: 'ke', label: 'ke', note: 64, x0: 0.28, x1: 0.48, y: 0.74 },
      { id: 'ta', label: 'ta', note: 62, x0: 0.52, x1: 0.65, y: 0.7 },
      { id: 'tin', label: 'tin', note: 61, x0: 0.65, x1: 0.79, y: 0.7 },
      { id: 'na', label: 'na', note: 60, x0: 0.79, x1: 0.94, y: 0.7 },
    ],
    rects: [],
    extraNotes: [{ id: 'dha', label: 'dha', note: 65 }],
    samples: [
      'na_v1.wav',
      'na_v2.wav',
      'tin_v1.wav',
      'tin_v2.wav',
      'ta_v1.wav',
      'ta_v2.wav',
      'ge_v1.wav',
      'ge_v2.wav',
      'ke_v1.wav',
      'ke_v2.wav',
      'dha_v1.wav',
      'dha_v2.wav',
    ],
    velocityLayers: [0.5],
  },
  drumkit: {
    id: 'drumkit',
    gesture: 'strike',
    points: [8],
    lineHand: 'any',
    lines: [
      { id: 'crash', label: 'crash', note: 49, x0: 0.04, x1: 0.155, y: 0.42 },
      { id: 'hat_open', label: 'open hat', note: 46, x0: 0.155, x1: 0.27, y: 0.55 },
      { id: 'hat_closed', label: 'hi-hat', note: 42, x0: 0.27, x1: 0.385, y: 0.62 },
      { id: 'snare', label: 'snare', note: 38, x0: 0.385, x1: 0.5, y: 0.72 },
      { id: 'kick', label: 'kick', note: 36, x0: 0.5, x1: 0.615, y: 0.82 },
      { id: 'tom_high', label: 'tom 1', note: 48, x0: 0.615, x1: 0.73, y: 0.58 },
      { id: 'tom_mid', label: 'tom 2', note: 45, x0: 0.73, x1: 0.845, y: 0.64 },
      { id: 'tom_floor', label: 'floor tom', note: 43, x0: 0.845, x1: 0.96, y: 0.74 },
    ],
    rects: [],
    samples: [
      'crash_v1.wav',
      'crash_v2.wav',
      'crash_v3.wav',
      'hat_open_v1.wav',
      'hat_open_v2.wav',
      'hat_open_v3.wav',
      'hat_closed_v1.wav',
      'hat_closed_v2.wav',
      'hat_closed_v3.wav',
      'snare_v1.wav',
      'snare_v2.wav',
      'snare_v3.wav',
      'kick_v1.wav',
      'kick_v2.wav',
      'kick_v3.wav',
      'tom_high_v1.wav',
      'tom_high_v2.wav',
      'tom_high_v3.wav',
      'tom_mid_v1.wav',
      'tom_mid_v2.wav',
      'tom_mid_v3.wav',
      'tom_floor_v1.wav',
      'tom_floor_v2.wav',
      'tom_floor_v3.wav',
    ],
    velocityLayers: [0.35, 0.7],
  },
  keys: {
    id: 'keys',
    gesture: 'strike',
    points: [8],
    lineHand: 'any',
    lines: keysLines,
    rects: [],
    samples: [
      '048_v1.wav',
      '048_v2.wav',
      '051_v1.wav',
      '051_v2.wav',
      '054_v1.wav',
      '054_v2.wav',
      '057_v1.wav',
      '057_v2.wav',
      '060_v1.wav',
      '060_v2.wav',
      '063_v1.wav',
      '063_v2.wav',
      '066_v1.wav',
      '066_v2.wav',
      '069_v1.wav',
      '069_v2.wav',
      '072_v1.wav',
      '072_v2.wav',
      '075_v1.wav',
      '075_v2.wav',
      '078_v1.wav',
      '078_v2.wav',
      '081_v1.wav',
      '081_v2.wav',
      '084_v1.wav',
      '084_v2.wav',
      '087_v1.wav',
      '087_v2.wav',
      '090_v1.wav',
      '090_v2.wav',
      '093_v1.wav',
      '093_v2.wav',
      '096_v1.wav',
      '096_v2.wav',
    ],
    velocityLayers: [0.5],
  },
  guitar: {
    id: 'guitar',
    gesture: 'strum',
    points: [8],
    lineHand: 'Right',
    lines: [
      { id: 's6', label: '6', chordTone: 0, x0: 0.5, x1: 0.94, y: 0.4 },
      { id: 's5', label: '5', chordTone: 1, x0: 0.5, x1: 0.94, y: 0.46 },
      { id: 's4', label: '4', chordTone: 2, x0: 0.5, x1: 0.94, y: 0.52 },
      { id: 's3', label: '3', chordTone: 3, x0: 0.5, x1: 0.94, y: 0.58 },
      { id: 's2', label: '2', chordTone: 4, x0: 0.5, x1: 0.94, y: 0.64 },
      { id: 's1', label: '1', chordTone: 5, x0: 0.5, x1: 0.94, y: 0.7 },
    ],
    rects: [
      { id: 'chord1', label: '1', degree: 0, x0: 0.06, x1: 0.36, y0: 0.2, y1: 0.35 },
      { id: 'chord4', label: '4', degree: 3, x0: 0.06, x1: 0.36, y0: 0.35, y1: 0.5 },
      { id: 'chord5', label: '5', degree: 4, x0: 0.06, x1: 0.36, y0: 0.5, y1: 0.65 },
      { id: 'chord6', label: '6', degree: 5, x0: 0.06, x1: 0.36, y0: 0.65, y1: 0.8 },
    ],
    samples: [
      '040_v1.wav',
      '043_v1.wav',
      '046_v1.wav',
      '049_v1.wav',
      '052_v1.wav',
      '055_v1.wav',
      '058_v1.wav',
      '061_v1.wav',
      '064_v1.wav',
      '067_v1.wav',
      '070_v1.wav',
      '073_v1.wav',
      '076_v1.wav',
    ],
    velocityLayers: [],
  },
  sitar: {
    id: 'sitar',
    gesture: 'pluck',
    points: [8],
    lineHand: 'Right',
    lines: [{ id: 'pluck', label: 'pluck', x0: 0.62, x1: 0.94, y: 0.6 }],
    rects: [{ id: 'fret', label: 'fret', x0: 0.06, x1: 0.56, y0: 0.3, y1: 0.5 }],
    samples: [
      '048_v1.wav',
      '051_v1.wav',
      '054_v1.wav',
      '057_v1.wav',
      '060_v1.wav',
      '063_v1.wav',
      '066_v1.wav',
      '069_v1.wav',
      '072_v1.wav',
      '075_v1.wav',
      '078_v1.wav',
      '081_v1.wav',
      '084_v1.wav',
    ],
    velocityLayers: [],
  },
  theremin: {
    id: 'theremin',
    gesture: 'continuous',
    points: [8],
    lineHand: 'Right',
    lines: [],
    rects: [
      { id: 'pitch', label: 'pitch', x0: 0.5, x1: 0.96, y0: 0.1, y1: 0.9 },
      { id: 'volume', label: 'volume', x0: 0.04, x1: 0.5, y0: 0.1, y1: 0.9 },
    ],
    samples: [],
    velocityLayers: [],
  },
}

export const KEY_PITCH_CLASS: Readonly<Record<Key, number>> = {
  C: 0,
  'C#': 1,
  D: 2,
  'D#': 3,
  E: 4,
  F: 5,
  'F#': 6,
  G: 7,
  'G#': 8,
  A: 9,
  'A#': 10,
  B: 11,
}

export const SCALE_INTERVALS: Readonly<Record<Scale, readonly number[]>> = {
  major: [0, 2, 4, 5, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10],
  bhairav: [0, 1, 4, 5, 7, 8, 11],
  yaman: [0, 2, 4, 6, 7, 9, 11],
  kafi: [0, 2, 3, 5, 7, 9, 10],
}

export const BEATBOX_MAP: Readonly<
  Record<'kick' | 'snare' | 'hat', { drumkit: Midi; tabla: Midi }>
> = {
  kick: { drumkit: 36, tabla: 65 },
  snare: { drumkit: 38, tabla: 60 },
  hat: { drumkit: 42, tabla: 62 },
}

export function degreeToMidi(key: Key, scale: Scale, degree: number): Midi {
  return (
    60 +
    KEY_PITCH_CLASS[key] +
    12 * Math.floor(degree / 7) +
    SCALE_INTERVALS[scale][((degree % 7) + 7) % 7]
  )
}

export function snapToScale(pitch: number, key: Key, scale: Scale): Midi {
  let nearest = 0
  let nearestDistance = Number.POSITIVE_INFINITY

  for (let midi = 0; midi <= 127; midi += 1) {
    const relativePitchClass = (((midi - KEY_PITCH_CLASS[key]) % 12) + 12) % 12
    if (!SCALE_INTERVALS[scale].includes(relativePitchClass)) continue

    const distance = Math.abs(pitch - midi)
    if (distance < nearestDistance) {
      nearest = midi
      nearestDistance = distance
    }
  }

  return nearest
}

export function mirrorInstrument(def: InstrumentDef): InstrumentDef {
  if (def.lineHand === 'any') return def

  return {
    ...def,
    lineHand: def.lineHand === 'Left' ? 'Right' : 'Left',
    lines: def.lines.map((line) => ({
      ...line,
      x0: 1 - line.x1,
      x1: 1 - line.x0,
    })),
    rects: def.rects.map((rect) => ({
      ...rect,
      x0: 1 - rect.x1,
      x1: 1 - rect.x0,
    })),
  }
}
