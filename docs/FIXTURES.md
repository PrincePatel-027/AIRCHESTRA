# Fixtures

Answers DECISIONS.md finding **34** (no fixture documentation). Every recorded or generated test input that a lane's tests read: what it contains, how it is recorded, how its ground truth is labelled, its file name and its owning lane. What the tests must achieve is fixed by the "done when" lines in [TASKS.md](TASKS.md); this file does not add gates. Numbers with units are named in [TECH_SPEC.md §12](TECH_SPEC.md#12-numbers-with-units) and only cited here.

Rules that apply to every fixture:

- A fixture lives in its owning lane's folder and is committed on that lane's branch (TASKS L1.0, L4 "Fixtures"). No lane reads another lane's fixtures (AGENTS rule 3); a lane that needs similar data generates it in its own test.
- Recorded fixtures are self-recorded and released CC0 by the team. Their provenance line goes to L2 for `public/samples/LICENSES.md` (AGENTS rule 9).
- Landmark fixtures hold landmarks only, never video frames, so no face or room image is ever committed.
- Raw takes are never edited after commit. Labels live in a separate `.labels.json` next to the take, so the labelling method can change without re-recording.

## 1. File formats

### 1.1 Landmark take (`*.take.json`, L1)

Written by L1's recorder (TASKS L1.0, `?record=<instrument>`). The `hand` field is exactly a CONTRACTS.md `HandFrame` as `hand:frame` emitted it; the other fields keep what the tracker saw before conversion.

```ts
interface LandmarkTakeV1 {
  format: 'airchestra-landmark-take';
  version: 1;
  recordedAt: string;                   // ISO 8601
  userAgent: string;                    // navigator.userAgent
  camera: { label: string; width: number; height: number; frameRate: number };  // MediaStreamTrack.getSettings()
  frameLagMs: { captureTime: number; presentationTime: number };                 // FRAME_LAG_MS in force while recording
  instrument: PlayableInstrumentId;     // the lines drawn while recording
  key: Key;                             // project key and scale while recording (keys, guitar, sitar)
  scale: Scale;
  frames: {
    hand: HandFrame;                    // CONTRACTS.md types.ts
    captureTime?: number;               // raw md.captureTime in ms, when present
    presentationTime: number;           // raw md.presentationTime in ms
    presentedFrames: number;            // raw md.presentedFrames; a gap > 1 means the callback missed frames
  }[];
}
```

`x` and `y` are rounded to 4 decimals and `z` to 3, which keeps a 60 s take at 60 fps under `FIXTURE_TAKE_MAX_MB`. Tests replay `frames[i].hand` in order; they never need a live AudioContext because `HandFrame.time` is already context time.

### 1.2 Landmark labels (`*.labels.json`, L1)

```ts
interface LandmarkLabelsV1 {
  format: 'airchestra-landmark-labels';
  version: 1;
  take: string;                         // file name of the take
  method: 'quadfit-raw';                // section 3
  fitHalfWindowMs: number;              // LABEL_FIT_MS used
  labels: {
    kind: 'hit' | 'ghost' | 'none';     // 'none' = an interval in which no event may fire
    hand: 'Left' | 'Right';
    line?: string;                      // Line.id from INSTRUMENTS.md
    time: Seconds;                      // hit: crossing time; ghost: closest approach; none: interval start
    until?: Seconds;                    // 'none' only: interval end
    direction?: 'down' | 'up';          // strum and pluck
    speed?: number;                     // |dy/dt| at the crossing, normalised units per second
    note?: Midi;                        // expected note (INSTRUMENTS.md, with the take's key and scale)
    exclude?: boolean;                  // set by hand review: tracking glitch, skipped by tests
  }[];
  reference?: {                         // continuous expectations (sitar meend, theremin)
    time: Seconds;
    semitones?: number;                 // expected note:bend value
    volume?: number;                    // expected control value
  }[];
}
```

At most 5 % of labels in a take may carry `exclude`; more than that means the take is re-recorded.

### 1.3 Audio fixture (`*.wav`, L4, L1 spike, L7)

WAV, mono, 48 kHz (`SAMPLE_RATE`), 16-bit PCM, the same encoding as the samples (INSTRUMENTS §6). Each has a `.labels.json` next to it (sections 5 and 6). Recorded with the browser's voice processing off, matching CONTRACTS "main.ts wiring order" step 2: a desktop recorder (Audacity or similar) with no noise suppression or automatic gain, on the same microphone the app will use.

## 2. Recording landmark takes (day 4, Prince)

Common setup for every take: Prince's laptop, Chrome, 640x480 at the rate the camera gives (60 fps if it can, else 30), a plain background, light from the front, both hands fully in view, the app opened with `?record=<instrument>` so the recorder draws that instrument's lines and pads over the video from `src/contracts/instruments.ts`. Prince says nothing about timing while recording; all timing comes from the labels.

| File (in `src/vision/fixtures/`) | Owner | Content | Length |
|---|---|---|---|
| `idle.take.json` (record first) | L1 | Handedness segment first: right hand raised in the upper third for 5 s, then the left hand for 5 s, then both, always above every line (y < 0.35). Then hands visible and moving slowly (one frame height in three seconds or slower, well under the 0.6 per second floor), resting at the bottom of the frame (y > 0.85), entering and leaving the frame; no strike. The test replays it under tabla, drumkit and keys | 80 s |
| `strike-tabla.take.json` | L1 | Each of `ge ke ta tin na` struck 10 times (5 soft, 5 hard, both hands), then 5 `dha` (na and ge together) | about 60 s |
| `strike-drumkit.take.json` | L1 | Each of the 8 pads struck 8 times, soft to hard; includes fast alternating hands on `snare` and `hat_closed` | about 60 s |
| `strike-keys.take.json` | L1 | All 15 pads struck 4 times each, including runs across neighbouring pads and the same pad repeated fast (re-arm) | about 60 s |
| `ghost.take.json` | L1 | 40 fast approaches that stop 1-3 cm above the table edge under a line, mixed with 10 real strikes as controls | about 60 s |
| `strum-guitar.take.json` (day 16) | L1 | Left fingertip in each chord rect in turn; 8 down and 8 up strums per chord at varied speeds | about 60 s |
| `pluck-sitar.take.json` (day 16) | L1 | Plucks in both directions at 10 fretboard positions, plus 10 plucks followed by a slow left-hand slide (meend), plus plucks with the left hand off the fretboard | about 60 s |
| `theremin.take.json` (day 16) | L1 | Right hand entering, sweeping up and down inside `pitch`, leaving; left hand sweeping `volume`; one 200 ms loss of the right hand | about 40 s |

For the `ghost` take Prince approaches as fast as a real strike and stops short, because only fast approaches are predicted; slow approaches never produce a prediction and test nothing.

The tests run every strike, strum and pluck take at its recorded rate and decimated to 30 fps (every other frame of a 60 fps take), as TASKS L1.4 requires. A take recorded at 30 fps runs at 30 fps only, and the PR says so.

## 3. Labelling landmark takes (L1's labelling tool, reviewed by Prince)

Ground truth is the crossing interpolated from the full recorded trajectory (TASKS L1.0), computed non-causally from the raw (unsmoothed) landmark 8 track. Using the future is what makes it more accurate than the detector, which only sees the past.

1. Split frames into per-hand tracks by `handedness`.
2. For each line of the take's instrument and each pair of consecutive frames where raw `y` passes `line.y` (downward only for strike, both ways for strum and pluck) with the interpolated `x` inside `[x0, x1)`: a candidate.
3. Fit `y(t) = a t² + b t + c` by least squares to the raw samples within `LABEL_FIT_MS` either side of the straddling pair; the label time is the root of `y(t) = line.y` inside the pair's interval, and `speed = |2 a t + b|` at that root.
4. Keep candidates with `speed >= 0.6` per second and that respect re-arm (INSTRUMENTS.md §1), so labels and detector count the same events and differ only in time accuracy.
5. Ghost labels: for each approach in `ghost.take.json` that reverses within 0.10 of a line without crossing, `kind: 'ghost'` at the frame where `dy/dt` changes sign.
6. `none` intervals: the whole of `idle.take.json`; its handedness segment also carries the raised hand per interval.
7. Expected `note`: from INSTRUMENTS.md with the take's `key` and `scale` (tabla and drumkit fixed numbers, keys `degreeToMidi`, guitar chord voicing, sitar fret position).
8. Continuous `reference` (sitar meend, theremin): the INSTRUMENTS.md §4.5 and §4.6 formulas applied to the raw left or right fingertip each frame.
9. Prince scrubs each take in the labelling tool (trajectory plot with label marks) and sets `exclude` on any label caused by a tracking glitch.

What the tests compare (gates are TASKS L1's done-when; tolerances are named in TECH_SPEC.md §12):

| Take | Expected |
|---|---|
| `idle`, handedness segment | `'Right'` while the right hand is raised (CONTRACTS "Frame timestamps") |
| `strike-*` | one `note:on` per `hit` label with the label's `note`; predicted `time` within 15 ms of the label (TASKS L1 done-when) at the recorded rate and at 30 fps |
| `ghost` | every `ghost` label: no confirmed hit; when a prediction was made, a `note:cancel` with its id; the 10 control strikes behave as `strike-*` |
| `idle` | no `note:on`, `note:cancel` or `hit:log` |
| `strum-guitar` | one note per string crossed, in crossing order, notes from the chord in force |
| `pluck-sitar` | the plucked notes; `note:bend` within `BEND_TOL_ST` of `reference` |
| `theremin` | `note:on` at entry, `note:off` at exit and after the 200 ms loss; bends and volume within `BEND_TOL_ST` and `VOLUME_TOL` of `reference` |

## 4. Latency spike recordings (day 4, Prince, L1)

| File (in `src/vision/spike/data/`) | Content |
|---|---|
| `spike-chrome.wav`, `spike-chrome.csv` | 30+ taps (`LATENCY_SPIKE_TAPS_MIN`) in Chrome |
| `spike-brave-shields-up.wav`, `.csv` | the same in Brave, Shields at default |
| `spike-brave-shields-down.wav`, `.csv` | the same in Brave with Shields down for the site |

Recording (TASKS L1.0b): the camera is lined up so `y = 0.60` sits on a real table edge; a phone lies on the table with its microphone within `ACOUSTIC_PATH_DIFF_M_MAX` of equal distance to the tap point and the laptop speaker; the phone records one file holding both the tap and the click; the phone recording is converted to the format in 1.3. Brave runs are the measurement finding 11 asks for (TECH_SPEC.md §11).

CSV columns, one row per app-confirmed crossing, written by the spike page (external tap count is independent):

| Column | Unit | Meaning |
|---|---|---|
| `tap` | index | 0-based |
| `captureTime` | ms | `md.captureTime` of the confirming frame; empty if absent |
| `presentationTime` | ms | `md.presentationTime` of the confirming frame |
| `confirmedTime` | s | crossing time interpolated between the frames either side, with `FRAME_LAG_MS` at 0 |
| `clickStart` | s | `ctx.currentTime` when the click was started |
| `outputLatency`, `baseLatency` | s | `ctx.outputLatency`, `ctx.baseLatency` at that moment |

Ground truth: the recording itself, analysed by `src/vision/spike/analyse.ts` (TECH_SPEC.md §14.4). Its unit test does not use these files; it generates a synthetic recording with known tap and click offsets (TECH_SPEC.md §14.4), so the analyser is checked against a truth it did not produce.

## 5. Voice fixtures (day 4, Prince, L4)

Recorded with a click track in headphones (not in the recording), then cut so the file starts exactly at bar 1 beat 1 of the grid fitted to the performance (step 3 below).

| File (in `src/voice/fixtures/`) | Content | Length |
|---|---|---|
| `hum-c-major.wav` | C major scale hummed upward, one note per beat at 60 BPM, tonic to tonic (8 notes), in the octave comfortable for the singer | 8.000 s (2 bars of 4/4) |
| `hum-c-major.labels.json` | `{ tonicMidi: 48 or 60, notes: [{ beat, midi }] }`, the expected notes after `snapToScale(…, 'C', 'major')` | |
| `beatbox-96.wav` | 4 bars of 4/4 at 96 BPM on 8th notes, one sound per slot, pattern per bar `kick hat snare hat kick hat snare hat`; the very first slot (bar 1 beat 1) is a rest so no onset sits on the file's first sample | 10.000 s |
| `beatbox-96.labels.json` | `{ bpm: 96, events: [{ slot, class, onset }] }`: 31 events; `slot` = 8th-note index 1-31, `class` from the pattern, `onset` in seconds measured by hand | |

Labelling procedure:

1. Record about 30 s of each, starting after a one-bar count-in.
2. In Audacity, place a label at each onset by eye on the waveform (zoomed to 1 ms), export the label track.
3. Fit the grid phase: with the known BPM, choose the bar-1 start that minimises the squared distance from every labelled onset to its nearest grid slot; cut the WAV from there to exactly one loop (`8.000 s` = 384,000 samples, `10.000 s` = 480,000 samples).
4. Write the labels file with onsets relative to the cut.

What the tests compare (TASKS L4 done-when):

| Fixture | Expected |
|---|---|
| `hum-c-major` | the 8 notes in order, exactly; onsets within `HUM_ONSET_TOL_MS` of their beats (reported, not gated) |
| `beatbox-96` | the 31 classes in order, mapped through `BEATBOX_MAP`; quantized `offset` equal to the slot times; raw `recordedOffset` within `BEATBOX_ONSET_TOL_MS` of the labelled onset |
| generated sine sweep (no file) | corrected output within 10 cents of target notes (TASKS L4 done-when), excluding `PSOLA_SETTLE_MS` after each target change; generator in TECH_SPEC.md §8.5 |

Extra takes from L7 (TASKS L7.5) go in the same folder as `hum-c-major-2.wav`, `beatbox-96-2.wav` and so on, labelled the same way. The second take is the held-out check for the beatbox thresholds, which are tuned on the first: thresholds tuned and tested on one take prove nothing.

## 6. Bench recordings (days 23-26, L7)

| File (in `docs/report/data/`) | Content |
|---|---|
| `bench-<instrument>-<browser>-<yyyymmdd>-<session>-<mode>-<run>.csv` | one actual run's `?bench` discrete diagnostic rows and vision stats; mode on/off, or continuous |
| same stem `.wav` | independent recording of that audible run (format 1.3); if unavailable, mark NOT MEASURED |
| same stem `.result.csv` | one row per matched event or unmatched/ambiguous item, reference and audible onset, signed and absolute error or null; direct/estimate source label |
| same stem `.meta.json` | mode/session/run, ordered condition, commit, setup, raw hashes, calibration/provenance and any A/V uncertainty |
| same stem `.labels.json` | independent reference times and confidence, with annotation method; no app timestamp as acoustic ground truth |

Attempt counts and settings follow TECH_SPEC §12.2/§14.4 and TASKS L7. Record calibration data, browser/build, instrument/velocity, mode, run order, camera/output/recording setup, time sync uncertainty, and hash of each raw source. Use the §4 acoustic geometry for strikes; only a validated independently synchronized A/V reference can support guitar/sitar crossing latency. Keep private reference video outside git; if not valid, report timing NOT MEASURED. Theremin records fixture/control observations and any separate validated continuous response, no hit metrics. A WAV over 20 MB is kept outside git, and the result CSV records its SHA-256 instead. Do not silently overwrite runs or delete unmatched data.

## 7. Lanes with no recorded fixtures

| Lane | Test data |
|---|---|
| L2 | none recorded; `src/sound/samples.test.ts` reads `public/samples/**` directly and checks INSTRUMENTS §6 (TECH_SPEC.md §14.2) |
| L3 | generated in the tests: notes at known context times, BPM changes, an in-memory `idb-keyval` mock (TASKS L3 done-when); a WAV golden vector (TECH_SPEC.md §7.5) |
| L5 | `server/demo/transcribe.json` and `server/demo/lyrics.json`: the bundled responses for no-keys demo mode (TASKS L5.3), written by hand to the shapes in `server/README.md` |
| L6 | none; Playwright feeds Chromium's fake camera and microphone (TECH_SPEC.md §14.5) |
| L7 | `bench/fixtures/hitlog-sample.csv`: 20 hand-written `hit:log` rows covering all three outcomes, for the CSV and summary tests |
