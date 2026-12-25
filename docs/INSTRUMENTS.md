# Instruments (contract)

This file is a contract like `docs/CONTRACTS.md`. L0 transcribes it into `src/contracts/instruments.ts`; L1 builds gestures on it, L2 names and loads samples from it, L4 maps beatbox classes and snaps pitches with it, and L6 draws the overlay and keyboard fallback from it. A lane that needs a different value writes the change and the reason in its PR description (AGENTS rule 2); Prince updates this file and `instruments.ts` together.

The geometry and gesture values below are starting values. L1 tunes them against the fixtures and proposes changes through its PR. Note numbers and sample file names are fixed.

Ship order: tabla, drumkit and keys work end to end by day 10; guitar, sitar and theremin by day 16. Each instrument ships on its own: it appears in the picker only once Prince adds it to `ENABLED_INSTRUMENTS` (`docs/CONTRACTS.md`, `constants.ts`).

## 1. Coordinates and shared rules

- Normalised image coordinates as the user sees them (mirrored): `x` 0 = left edge, 1 = right edge; `y` 0 = top edge, 1 = bottom edge. At 640x480, 0.1 in `x` is 64 px and 0.1 in `y` is 48 px.
- Playing points are MediaPipe landmark indices. Every instrument here plays with landmark 8, the index fingertip, on the smoothed track.
- Hands are the user's real hands (`'Right'` appears on the right of the mirrored view; see CONTRACTS "Frame timestamps").
- **Crossing test** (strike, strum, pluck): a crossing happens when a playing point's `y` passes a line's `y` between two frames and the `x` interpolated at that moment is inside the line's `[x0, x1)`. Strike counts downward crossings only (`y` increasing); strum and pluck count both directions.
- **Speed** is `|dy/dt|` at the crossing, in normalised units per second. A crossing slower than 0.6 /s is not a hit.
- **Velocity** = `0.1 + 0.9 * clamp((speed - 0.6) / (3.0 - 0.6), 0, 1)`.
- **Re-arm**: a point can cross a line from side S only after it has been at least 0.03 into side S since its last hit on that line. Strike counts downward crossings only, so it re-arms 0.03 above the line; strum and pluck re-arm on whichever side the next crossing starts from.
- `z` is never part of the test (CONTRACTS `Landmark`).
- **Left-handed mirror**: `Project.mirrorHands` and `TransportState.mirrorHands` (CONTRACTS `types.ts`), a project setting that is off by default (`DEFAULT_MIRROR_HANDS`). When it is on, every instrument whose `lineHand` is `'Left'` or `'Right'` — guitar, sitar and theremin, the two-handed ones — is read through `mirrorInstrument(def)`:
  - `lineHand` swaps (`'Right'` becomes `'Left'`, `'Left'` becomes `'Right'`), so the other hand reads the rects by definition;
  - every `Line` and every `Rect` mirrors in `x` only: `x0' = 1 - x1`, `x1' = 1 - x0`, with `y`, `y0` and `y1` unchanged;
  - `id`, `label`, `note`, `degree`, `chordTone`, `points`, `extraNotes`, `samples` and `velocityLayers` are unchanged, so no note number, voicing or sample depends on the flag.
  An instrument with `lineHand: 'any'` (tabla, drumkit, keys) is returned unchanged: either hand already plays it, and mirroring would only move its pads. The flag changes nothing about `x` within a mirrored range, so `[x0, x1)` stays half-open after the swap. L1 resolves hits from `mirrorInstrument(def)` and L6 draws the overlay from the same call, so the lines the user sees and the lines that fire are always one object.
- Prediction (L1 `predictor.ts`) applies to every crossing above. The theremin has no crossings, no prediction and no `hit:log`.

## 2. TypeScript shapes in `instruments.ts`

```ts
import type { Key, Midi, PlayableInstrumentId, Scale } from './types';

export type GestureFamily = 'strike' | 'strum' | 'pluck' | 'continuous';

export interface Line {          // a horizontal line: a pad's strike surface, a string, or the pluck line
  id: string;
  label: string;                 // overlay text; for keys, sitar and guitar L6 shows the computed note name instead
  x0: number; x1: number;        // x range, x0 inclusive, x1 exclusive
  y: number;
  note?: Midi;                   // fixed note (tabla, drumkit)
  degree?: number;               // scale degree: sounds degreeToMidi(key, scale, degree) (keys)
  chordTone?: number;            // guitar strings: index into the current chord voicing, 0 = lowest
}

export interface Rect {          // a region read by the other hand, or the theremin's areas
  id: string;
  label: string;
  x0: number; y0: number; x1: number; y1: number;
  degree?: number;               // guitar chord selector: scale degree of the chord root
}

export interface InstrumentDef {
  id: PlayableInstrumentId;
  gesture: GestureFamily;
  points: readonly number[];          // landmark indices that play
  lineHand: 'any' | 'Left' | 'Right'; // which hand plays the lines
  lines: readonly Line[];
  rects: readonly Rect[];
  extraNotes?: { id: string; label: string; note: number }[]; // fixed notes without playable geometry (tabla dha)
  samples: readonly string[];         // file names under public/samples/<id>/
  velocityLayers: readonly number[];  // layer = 1 + number of thresholds <= velocity; [] = one layer
}

export const INSTRUMENTS: Readonly<Record<PlayableInstrumentId, InstrumentDef>>;
export const KEY_PITCH_CLASS: Readonly<Record<Key, number>>;
export const SCALE_INTERVALS: Readonly<Record<Scale, readonly number[]>>;
export const BEATBOX_MAP: Readonly<Record<'kick' | 'snare' | 'hat', { drumkit: Midi; tabla: Midi }>>;
export function degreeToMidi(key: Key, scale: Scale, degree: number): Midi;
export function snapToScale(pitch: number, key: Key, scale: Scale): Midi;
export function mirrorInstrument(def: InstrumentDef): InstrumentDef;   // §1 "Left-handed mirror"; identity when lineHand is 'any'
```

The `const` and `function` lines are signatures, as `bus` is in CONTRACTS.md; L0 fills them in from §3-§5.

## 3. Keys and scales

`KEY_PITCH_CLASS`: C 0, C# 1, D 2, D# 3, E 4, F 5, F# 6, G 7, G# 8, A 9, A# 10, B 11.

`SCALE_INTERVALS` (semitones above the tonic):

| Scale | Swaras | Intervals |
|---|---|---|
| `major` | S R G m P D N | 0 2 4 5 7 9 11 |
| `minor` (natural) | S R g m P d n | 0 2 3 5 7 8 10 |
| `bhairav` | S r G m P d N (komal Re, komal Dha) | 0 1 4 5 7 8 11 |
| `yaman` | S R G M P D N (tivra Ma) | 0 2 4 6 7 9 11 |
| `kafi` | S R g m P D n (komal Ga, komal Ni) | 0 2 3 5 7 9 10 |

Airchestra plays every scale in 12-tone equal temperament, so the shrutis a sitar or vocal performance of bhairav, yaman or kafi would use are rounded to the nearest equal-tempered semitone, because the samples, Tone.js and MIDI note numbers are all 12-TET and per-raga microtonal tuning does not fit a one-month build.

Bhairav, yaman and kafi are used as their seven-note sets (the thaat of the same name); raga phrasing rules are not modelled.

- `degreeToMidi(key, scale, degree)` = `60 + KEY_PITCH_CLASS[key] + 12 * Math.floor(degree / 7) + SCALE_INTERVALS[scale][((degree % 7) + 7) % 7]`. Degree 0 is the tonic in octave 4 (C4 = 60 to B4 = 71), degree 7 is the tonic an octave up, and negative degrees go down. C major, degrees 0-14: 60 62 64 65 67 69 71 72 74 76 77 79 81 83 84.
- `snapToScale(pitch, key, scale)`: the nearest MIDI note of the scale to a fractional MIDI pitch; a tie goes to the lower note. L4 uses it for hum notes and pitch-correction targets.
- Note names (overlay, keyboard labels): `['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'][midi % 12] + (Math.floor(midi / 12) - 1)`, so 60 = C4.

## 4. Per instrument

### 4.1 tabla — strike — day 10

- Points: 8. Any hand on either drum.
- Bayan (left drum, bass) and dayan (right drum, treble), each split into stroke pads on its surface line. The overlay draws the bayan as one ellipse over `ge` + `ke` and the dayan as one ellipse over `ta` + `tin` + `na`.

| id | label | note | x0 | x1 | y |
|---|---|---|---|---|---|
| `ge` | ge | 63 | 0.06 | 0.28 | 0.74 |
| `ke` | ke | 64 | 0.28 | 0.48 | 0.74 |
| `ta` | ta | 62 | 0.52 | 0.65 | 0.70 |
| `tin` | tin | 61 | 0.65 | 0.79 | 0.70 |
| `na` | na | 60 | 0.79 | 0.94 | 0.70 |

- Stroke numbers: na 60, tin 61, ta 62, ge 63, ke 64, dha 65. These are Airchestra's own numbers; there is no standard MIDI map for tabla bols.
- dha: by gesture, dha is na and ge struck together, and L1 emits the two notes as they land, which is how dha sounds. Note 65 and its sample serve the keyboard fallback, beatbox (kick) and loops. `extraNotes` contains `[{ id: 'dha', label: 'dha', note: 65 }]`; L2 maps it by `id` to `dha_v1.wav` / `dha_v2.wav` exactly like a pad, and L6 uses it for the keyboard fallback.
- Samples, `public/samples/tabla/`: `na_v1.wav na_v2.wav tin_v1.wav tin_v2.wav ta_v1.wav ta_v2.wav ge_v1.wav ge_v2.wav ke_v1.wav ke_v2.wav dha_v1.wav dha_v2.wav`
- Velocity layers: `[0.5]` (2 layers).

### 4.2 drumkit — strike — day 10

- Points: 8. Any hand.
- Eight pads in one row. No two pads share an `x` range, so a hand moving down to a low pad never crosses a higher pad's line.

| id | label | General MIDI note | GM name | x0 | x1 | y |
|---|---|---|---|---|---|---|
| `crash` | crash | 49 | Crash Cymbal 1 | 0.040 | 0.155 | 0.42 |
| `hat_open` | open hat | 46 | Open Hi-Hat | 0.155 | 0.270 | 0.55 |
| `hat_closed` | hi-hat | 42 | Closed Hi-Hat | 0.270 | 0.385 | 0.62 |
| `snare` | snare | 38 | Acoustic Snare | 0.385 | 0.500 | 0.72 |
| `kick` | kick | 36 | Bass Drum 1 | 0.500 | 0.615 | 0.82 |
| `tom_high` | tom 1 | 48 | Hi-Mid Tom | 0.615 | 0.730 | 0.58 |
| `tom_mid` | tom 2 | 45 | Low Tom | 0.730 | 0.845 | 0.64 |
| `tom_floor` | floor tom | 43 | High Floor Tom | 0.845 | 0.960 | 0.74 |

- Samples, `public/samples/drumkit/`: `<id>_v1.wav <id>_v2.wav <id>_v3.wav` for each of the eight ids above (24 files), e.g. `kick_v1.wav`, `hat_closed_v3.wav`.
- Velocity layers: `[0.35, 0.7]` (3 layers).

### 4.3 keys — strike — day 10

- Points: 8. Any hand; one note per hand at a time: a new keys hit sends `note:off` for that hand's previous keys note, at the new note's `time`.
- Fifteen pads across one line, scale degrees 0-14 (two octaves plus the top tonic) of the project key and scale. Pad `k` (0-14): `id` `k<k>`, `label` `k<k>`, `degree` k, `x0 = 0.04 + k * 0.92 / 15`, `x1 = x0 + 0.92 / 15`, `y = 0.70`. It sounds `degreeToMidi(key, scale, k)`; the overlay labels it with that note's name.
- Range over every key and scale: 60 (C, degree 0) to 95 (B, degree 14).
- Samples, `public/samples/keys/`: every 3 semitones from 48 to 96 (17 notes), 2 layers: `048_v1.wav 048_v2.wav 051_v1.wav 051_v2.wav ... 096_v1.wav 096_v2.wav` (34 files). Notes 48-59 cover hum results placed on a keys track. The sample voice fills the notes in between by repitching the nearest file (TASKS L2.4).
- Velocity layers: `[0.5]` (2 layers).

### 4.4 guitar — strum — day 16

- The right hand (point 8) strums six strings; the left hand's point 8 picks the chord. With the left-handed mirror on (§1), the left hand strums the strings on the left of the view and the right hand picks the chord on the right.
- Strings, all from `x0` 0.50 to `x1` 0.94:

| id | label | chordTone | y |
|---|---|---|---|
| `s6` | 6 | 0 | 0.40 |
| `s5` | 5 | 1 | 0.46 |
| `s4` | 4 | 2 | 0.52 |
| `s3` | 3 | 3 | 0.58 |
| `s2` | 2 | 4 | 0.64 |
| `s1` | 1 | 5 | 0.70 |

- Chord selector rects, all from `x0` 0.06 to `x1` 0.36:

| id | label | degree | y0 | y1 |
|---|---|---|---|---|
| `chord1` | 1 | 0 | 0.20 | 0.35 |
| `chord4` | 4 | 3 | 0.35 | 0.50 |
| `chord5` | 5 | 4 | 0.50 | 0.65 |
| `chord6` | 6 | 5 | 0.65 | 0.80 |

- The left fingertip inside a rect selects that chord; outside every rect the last chord stays. The default is chord 1.
- Chord voicing for root degree `d`: the chord tones are scale degrees `d`, `d + 2`, `d + 4`. String `s6` (chordTone 0) plays the lowest MIDI note at or above 40 (E2) with the root's pitch class; each next string plays the next chord tone (root, third, fifth, root, third, fifth) at the lowest MIDI note above the previous string. C major, chord 1: 48 52 55 60 64 67. Every voicing lies within 40-71.
- One note per string crossed, in crossing order, each at its own crossing time; up and down strums both play. Notes are one-shot; a string struck again retriggers.
- Samples, `public/samples/guitar/`: every 3 semitones from 40 to 76 (13 notes), one layer: `040_v1.wav 043_v1.wav ... 076_v1.wav`.
- Velocity layers: `[]` (1 layer).

### 4.5 sitar — pluck — day 16

- The left hand's point 8 on the fretboard picks the pitch; the right hand's point 8 plucks by crossing the pluck line in either direction. With the left-handed mirror on (§1), the right hand holds the mirrored fretboard and the left hand plucks. Without mirroring, fret position `p` is counted from the rect's `x0` toward `x1`; when mirrored, it is counted from the rect's `x1` toward `x0`, so position 0 stays the lowest pitch and a mirrored replay gives the same notes (TASKS L1.10).
- Fretboard rect `fret`, label `fret`: `x0` 0.06, `x1` 0.56, `y0` 0.30, `y1` 0.50, split into 15 equal positions along `x`. Position `p` (0-14) sounds `degreeToMidi(key, scale, p - 7)`, tonic of octave 3 up to tonic of octave 5. With the left fingertip outside the fretboard, a pluck plays the open string, degree -7.
- Pluck line `pluck`, label `pluck`: `x0` 0.62, `x1` 0.94, `y` 0.60.
- Monophonic: a new pluck sends `note:off` for the note still sounding.
- Meend: while a plucked note sounds, the left fingertip moving along the fretboard bends it. The fingertip's continuous pitch is the MIDI value interpolated linearly between the two nearest position centres; `note:bend` carries `semitones` = that pitch minus the plucked note, with the note's `id`, at most once per frame. The bend is not snapped to the scale.
- Range over every key and scale: 48 to 83.
- Samples, `public/samples/sitar/`: every 3 semitones from 48 to 84 (13 notes), one layer: `048_v1.wav 051_v1.wav ... 084_v1.wav`.
- Velocity layers: `[]` (1 layer).

### 4.6 theremin — continuous — day 16

- `lineHand: 'Right'` (the pitch hand). The right hand's point 8 sets pitch; the left hand's point 8 sets volume. No prediction, no `hit:log`. With the left-handed mirror on (§1), the left hand sets pitch in the mirrored `pitch` rect and the right hand sets volume; both formulas read `y` only, so neither changes.
- Rects: `pitch`, label `pitch`, `x0` 0.50, `x1` 0.96, `y0` 0.10, `y1` 0.90 (right hand); `volume`, label `volume`, `x0` 0.04, `x1` 0.50, `y0` 0.10, `y1` 0.90 (left hand).
- Base note = `degreeToMidi(key, scale, 0)`. Target pitch = `base - 12 + 24 * (0.90 - y) / 0.80`, clamped to `base - 12 .. base + 12` and not snapped.
- When the right fingertip enters `pitch`: `note:on` for the base note at velocity 0.8. Each frame after that: `note:bend` with `semitones = target - base` and the note's id. `note:off` when the fingertip leaves `pitch` or the hand is lost for 100 ms.
- Volume: each frame the left fingertip is inside `volume`, a `control` event with `param: 'volume'` and `value = clamp((0.90 - y) / 0.80, 0, 1)`; otherwise the volume holds its last value, starting at 0.8. Volume is live-only and is not recorded into loops.
- Sound: a Tone Synth with portamento and vibrato (L2). No samples; velocity layers `[]`.

## 5. Beatbox classes to notes (`BEATBOX_MAP`, used by L4)

| Class | drumkit | tabla |
|---|---|---|
| `kick` | 36 (kick) | 65 (dha) |
| `snare` | 38 (snare) | 60 (na) |
| `hat` | 42 (closed hat) | 62 (ta) |

## 6. Sample file format

- Path: `public/samples/<instrument>/<name>_v<layer>.wav`. Pitched sets name files by the zero-padded MIDI number (`060_v1.wav`); tabla and drumkit name them by pad id. Layer 1 is the softest.
- WAV, mono, 48 kHz (`SAMPLE_RATE`), 16-bit, trimmed so the attack starts within the first 1 ms. The bench measures onsets against these exact files.
- On top of the layers, L2 applies a velocity-to-gain and velocity-to-lowpass curve so soft hits sound soft (TASKS L2.4).
- `public/samples/**`, including `public/samples/LICENSES.md`, belongs to L2. L7 contributes by handing files to L2. Sources and licences are decided in `docs/SAMPLES.md`.
