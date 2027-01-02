# Contracts (frozen after L0)

These files live in `src/contracts/` and are owned by Prince. Lanes import them and never edit them. A lane that needs a change follows AGENTS.md rule 2: file a contract-change request with the exact proposed edit and reason, link it in the lane PR if applicable, and wait for Prince. Prince alone approves and edits the frozen contract, records the decision in DECISIONS.md, and tells every affected lane. See [STATUS.md](STATUS.md) for request tracking. This is an ownership procedure; the types and interfaces below are unchanged.

`src/contracts/` holds six files: `constants.ts`, `types.ts`, `bus.ts`, `clock.ts`, `instruments.ts` and `api.ts`. `instruments.ts` is a transcription of `docs/INSTRUMENTS.md` (geometry, note numbers, sample names, scales); that document is a contract under the same rule.

## Time: two domains, one clock

The AudioContext clock is the only clock. There are exactly two ways to express a time, and the type name says which:

| Type | Meaning | Used by |
|---|---|---|
| `Seconds` | A time on the AudioContext clock (`ctx.currentTime`'s clock), or a duration | every bus event, `NoteEvent.time`, `HandFrame.time`, `HitLog`, `TransportState.loopStart` |
| `LoopSeconds` | Seconds from the start of the loop, `0 <= t < TransportState.loopDuration` | only `TrackNote.offset`, `TrackNote.recordedOffset`, `VocalClip.offset` (the stored project) |

Loop time is produced only by `src/studio/recorder.ts` (context time to loop time: `(t - loopStart) mod loopDuration`) and by voice takes, which start exactly on a loop start, so take time equals loop time. It is turned back into context time only in `src/studio/playback.ts` and the studio export (`cycleStart + offset`). No other code converts between the two.

`perfToAudio(ctx, perfMs)` returns the context time whose sound is **heard** at wall-clock `perfMs`. `getOutputTimestamp()` is measured at the output device, so output latency is already inside the result. A time from `perfToAudio` is scheduled as it is. `outputLatency()` exists for display and the bench only and is never subtracted from a scheduled time.

`NoteEvent.time` is when the note should be heard, as context time. A time already in the past plays at once (sound clamps it to `ctx.currentTime`), and the recorder still stores the time the player meant.

## constants.ts

```ts
import type { Key, PlayableInstrumentId, Scale } from './types';

export const SAMPLE_RATE = 48000;
export const CAMERA_WIDTH = 640;
export const CAMERA_HEIGHT = 480;
export const TARGET_FPS = 60;              // requested capture rate at 640x480
export const FALLBACK_FPS = 30;            // what most laptop webcams deliver at 640x480; every lane must work at this rate

// Prediction. Every window is in milliseconds, never frames, so the same values hold at 60 and 30 fps.
export const PREDICT_HISTORY_MS = 100;     // motion-fit window; L1 tunes it inside 80-120 against the strike fixtures
export const PREDICT_HORIZON_MS = 120;     // PLACEHOLDER: the day-4 latency spike (TASKS L1.0b) replaces it with the measured
                                           // p95 tap-to-heard latency with prediction off, rounded up to the next 5 ms
export const FRAME_LAG_MS = {              // PLACEHOLDERS: the day-4 latency spike replaces both with the measured lag of each
  captureTime: 0,                          // requestVideoFrameCallback field behind the real movement; the tracker subtracts
  presentationTime: 0,                     // the value for the field it used from every frame time
} as const;
export const GHOST_WINDOW_MS = 40;         // after the predicted time, wait this long for a confirmed crossing
export const GHOST_FADE_MS = 15;           // fade length when a ghost note is cancelled

export const DEFAULT_BPM = 96;
export const DEFAULT_KEY: Key = 'C';
export const DEFAULT_SCALE: Scale = 'major';
export const DEFAULT_TIME_SIG = [4, 4] as const;
export const DEFAULT_LOOP_BARS = 4;
export const DEFAULT_MIRROR_HANDS = false;  // left-handed mirror, off by default (INSTRUMENTS.md §1 "Left-handed mirror")
export const KEYBOARD_VELOCITY = 0.8;       // keyboard and mouse note:on velocity (L6.4)
export const MAX_TRACKS = 8;
export const MAX_LOOP_BARS = 8;
export const QUANTIZE_GRID = '16n';        // a sixteenth note = 60 / bpm / 4 seconds; compute it from TransportState.bpm,
                                           // never from Tone's global Transport (voice has no Transport)

// The picker offers only these. Initial entries are the day-10 scaffold candidates,
// not evidence of working instruments. Prince tests and retains passing candidates,
// then adds guitar/sitar/theremin individually after checks (target day 16).
// A failing candidate is disabled before an ordinary preview/demo, with a blocker; 
// all six are mandatory for final release (PLAN §5).
export const ENABLED_INSTRUMENTS: readonly PlayableInstrumentId[] = ['tabla', 'drumkit', 'keys'];
```

## types.ts

```ts
export type Seconds = number;      // AudioContext time, or a duration (see "Time: two domains")
export type LoopSeconds = number;  // seconds from loop start; only TrackNote and VocalClip use it
export type Midi = number;         // 0-127
export type Velocity = number;     // 0-1

export type InstrumentId =
  | 'tabla' | 'drumkit' | 'guitar' | 'sitar' | 'keys' | 'theremin' | 'vocal';
export type PlayableInstrumentId = Exclude<InstrumentId, 'vocal'>;   // 'vocal' is a track type: never in the picker or a layout

export type Key = 'C' | 'C#' | 'D' | 'D#' | 'E' | 'F' | 'F#' | 'G' | 'G#' | 'A' | 'A#' | 'B';
export type Scale = 'major' | 'minor' | 'bhairav' | 'yaman' | 'kafi';   // intervals in docs/INSTRUMENTS.md

export type NoteSource = 'gesture' | 'hum' | 'beatbox' | 'loop' | 'keyboard';

export interface NoteEvent {
  id: string;
  instrument: InstrumentId;
  note: Midi;               // exact numbers per instrument in docs/INSTRUMENTS.md (drumkit = General MIDI)
  velocity: Velocity;
  time: Seconds;            // when the note is heard, as context time; schedule exactly this
  duration?: Seconds;       // undefined = one-shot, or until note:off
  gain?: number;            // 0-1 track volume, applied after the velocity curve; absent = 1 (live play)
  source: NoteSource;
  predicted?: boolean;      // true when scheduled by the predictor before the crossing was confirmed
}

export interface NoteOff { id: string; time: Seconds; }
export interface NoteCancel { id: string; time: Seconds; }   // ghost-note suppression: fade over GHOST_FADE_MS from time
export interface PitchBend {
  instrument: InstrumentId;
  noteId?: string;          // absent = every sounding note of the instrument
  semitones: number;        // offset from the note's own pitch, fractional allowed
  time: Seconds;
}
export interface ControlChange {     // pitch never goes through here; it is PitchBend only
  instrument: InstrumentId;
  param: 'volume' | 'filter';
  value: number;            // 0-1
  time: Seconds;
}

export interface Landmark {
  x: number;   // 0-1 across the image as the user sees it (mirrored: x = 1 - MediaPipe x); 0 = left edge
  y: number;   // 0-1 down the image; 0 = top edge
  z: number;   // MediaPipe relative depth: wrist = 0, smaller = nearer the camera, roughly the scale of x.
               // NOT 0-1 and noisy. Never part of a strike test; at most a coarse gate that drops a frame.
}
export interface HandFrame {
  time: Seconds;            // when the camera saw this frame, as context time (see "Frame timestamps")
  timeSource: 'captureTime' | 'presentationTime';   // which requestVideoFrameCallback field it came from
  hands: {
    handedness: 'Left' | 'Right';   // the user's real hand (the tracker swaps MediaPipe's label, see "Frame timestamps")
    landmarks: Landmark[];          // 21, in MediaPipe order (0 wrist, 8 index tip)
    score: number;
  }[];
}

export interface VisionStats {      // vision emits one per second
  fps: number;              // frames actually processed in the last second
  trackMs: number;          // mean detectForVideo time per frame
  timeSource: HandFrame['timeSource'];
  predict: boolean;         // the ?predict flag in force
}

export interface HitLog {           // one row per discrete hit attempt, for the bench. Diagnostic log only; primary onset measurements come from separate external runs (PLAN §3)
  noteId?: string;          // NoteEvent.id if an event was emitted; not proof of audible onset
  instrument: InstrumentId;
  note: Midi;
  predict: boolean;         // the ?predict flag in force, i.e. which arm was audible
  predictedTime?: Seconds;  // NoteEvent.time the predictor chose; absent if it never predicted this hit
  predictedStart?: Seconds; // scheduled/clamped start estimate: max(predictedTime, ctx.currentTime when its note:on was emitted,
                            // or with ?predict=0 would have been); sound plays a past time at once. Absent if never predicted
  reactiveTime?: Seconds;   // reactive scheduled start (not a heard onset): ctx.currentTime at confirmation; absent for a ghost
  confirmedTime?: Seconds;  // crossing time interpolated between the frames either side of the line; absent for a ghost
  outcome: 'hit' | 'ghost' | 'missed-prediction';
  // hit = predicted and confirmed. ghost = predicted, no crossing within GHOST_WINDOW_MS (note:cancel sent when predict is on).
  // missed-prediction = confirmed but never predicted; it plays reactively. Heard timing is independently measured.
}

export interface TrackNote {        // a stored note: loop time, not context time
  id: string;
  note: Midi;
  velocity: Velocity;
  offset: LoopSeconds;          // where it plays in the loop, after quantize
  recordedOffset: LoopSeconds;  // where it was played; quantize always starts from this, so strength 0 restores it
  duration?: Seconds;           // undefined = one-shot
  bends?: { at: Seconds; semitones: number }[];   // recorded note:bend events, `at` seconds after the note starts (sitar, theremin)
}

export interface VocalClip {
  audio: Blob;              // WAV, mono, SAMPLE_RATE
  offset: LoopSeconds;      // loop position of the first sample; voice sets it so the take lines up with what the singer heard
  duration: Seconds;        // offset + duration <= loopDuration; voice trims the take rather than going negative or past the end
}

export interface Track {
  id: string;
  name: string;
  instrument: InstrumentId;   // 'vocal' tracks hold a clip and no notes
  notes: TrackNote[];
  quantize: number;           // 0-1 strength last applied; 0 = as played
  clip?: VocalClip;           // vocal: what plays (corrected or raw)
  rawClip?: VocalClip;        // vocal: the uncorrected take, kept so correction can be redone or removed
  muted: boolean;
  volume: number;             // 0-1, sent as NoteEvent.gain
}

export interface Project {
  id: string;
  name: string;
  bpm: number;
  key: Key;
  scale: Scale;
  timeSig: readonly [number, number];
  loopBars: number;
  mirrorHands: boolean;       // left-handed mirror: swaps the hand roles and mirrors the geometry of the
                              // two-handed instruments only (INSTRUMENTS.md §1 "Left-handed mirror").
                              // DEFAULT_MIRROR_HANDS for a new project; a stored project written before this
                              // field existed loads as false (TECH_SPEC.md §10 migration rule).
  tracks: Track[];
  createdAt: number;          // Date.now()
  updatedAt: number;
}

export interface TransportState {
  playing: boolean;
  recording: boolean;
  bpm: number;
  timeSig: readonly [number, number];
  loopBars: number;
  key: Key;
  scale: Scale;
  mirrorHands: boolean;       // the project's flag, carried here because vision consumes transport:state
                              // and not project:changed (INSTRUMENTS.md §1 "Left-handed mirror")
  loopStart: Seconds;         // context time of bar 1 beat 1 of loop cycle 0, after any count-in; valid while playing.
                              // Loop position at context time t = (t - loopStart) mod loopDuration.
                              // A bpm change while playing re-anchors loopStart so the formula holds from then on.
  loopDuration: Seconds;      // loopBars * timeSig[0] * (4 / timeSig[1]) * 60 / bpm
}

export interface SoundStatus {
  instrument: InstrumentId;
  state: 'loading' | 'ready' | 'error';
  error?: string;
}

export type StartMode = 'devices' | 'keyboard'; // explicit device choice at startup

export interface StorageStatus {
  state: 'opening' | 'persistent' | 'memory' | 'quota' | 'migration-error';
  projectName?: string; // only local UI for migration-error; never uploaded/logged externally
}
```

Stored notes and tempo: `setBpm` rescales every `offset`, `recordedOffset`, `duration` and `bends[].at` by old bpm / new bpm. Vocal clips are not time-stretched, so they stay where they are. Shortening the loop keeps notes past the new end in the project and does not play them.

## bus.ts

One typed event bus. Events and who emits them:

| Event | Payload | Emitted by | Consumed by |
|---|---|---|---|
| `hand:frame` | `HandFrame` | vision | ui (overlay), bench, Learn (active practice only) |
| `vision:stats` | `VisionStats` | vision | ui (debug panel), bench |
| `note:on` | `NoteEvent` | vision, studio (loop playback), ui (keyboard) | sound, studio (recorder), ui (zone lights), Learn (active practice only) |
| `note:off` | `NoteOff` | vision, studio, ui (keyboard) | sound, studio |
| `note:cancel` | `NoteCancel` | vision, studio (loop playback) | sound, studio, Learn (active practice only) |
| `note:bend` | `PitchBend` | vision, studio (loop playback) | sound, studio |
| `control` | `ControlChange` | vision | sound |
| `hit:log` | `HitLog` | vision | bench, Learn (active practice only) |
| `transport:state` | `TransportState` | studio | ui, vision, voice |
| `instrument:select` | `{ instrument: PlayableInstrumentId }` | ui | vision, sound |
| `project:changed` | `Project` | studio | ui |
| `sound:status` | `SoundStatus` | sound | ui |
| `storage:status` | `StorageStatus` | studio | ui |

Learn reads these events only during practice. Grade fresh keyboard and reactive gesture piano events directly. A predicted gesture needs a matching `hit:log` hit by ID, instrument and pitch. Discard pending strikes on cancellation, ghost, lost tracking or exercise change. Silence or elapsed time never confirms a prediction. Reference sounds stay off the student event bus.

Loop playback may cancel a loop note it emitted (its id starts with `loop:`) that has not sounded yet; `time` is the cancel time.

Voice emits no note events: hum and beatbox results go to a track through `Studio.addNotes`, called by the UI. `transport:state` and `project:changed` are emitted on every change, not per frame; consumers compute positions from `loopStart`.

```ts
import type {
  ControlChange, HandFrame, HitLog, NoteCancel, NoteEvent, NoteOff, PitchBend,
  PlayableInstrumentId, Project, SoundStatus, StorageStatus, TransportState, VisionStats,
} from './types';

type Events = {
  'hand:frame': HandFrame;
  'vision:stats': VisionStats;
  'note:on': NoteEvent;
  'note:off': NoteOff;
  'note:cancel': NoteCancel;
  'note:bend': PitchBend;
  'control': ControlChange;
  'hit:log': HitLog;
  'transport:state': TransportState;
  'instrument:select': { instrument: PlayableInstrumentId };
  'project:changed': Project;
  'sound:status': SoundStatus;
  'storage:status': StorageStatus;
};
export const bus: {
  on<K extends keyof Events>(k: K, fn: (e: Events[K]) => void): () => void;
  emit<K extends keyof Events>(k: K, e: Events[K]): void;
};
```

## clock.ts

```ts
import type { Seconds } from './types';

// The only way to turn a performance.now() timestamp into audio time.
// Returns the context time whose sound is HEARD at wall-clock perfMs. Output latency is already
// included (getOutputTimestamp is measured at the output device): schedule the result as it is.
export function perfToAudio(ctx: AudioContext, perfMs: number): Seconds {
  const ts = ctx.getOutputTimestamp();
  if (ts.contextTime !== undefined && ts.performanceTime !== undefined && ts.performanceTime > 0) {
    return ts.contextTime + (perfMs - ts.performanceTime) / 1000;
  }
  // Until the context has output audio, Chrome returns { contextTime: 0, performanceTime: 0 }.
  // This fallback has no output-latency term, so it applies only for the first moments after start.
  return ctx.currentTime + (perfMs - performance.now()) / 1000;
}

// Display and bench only. Never subtract it from a scheduled time.
// The bench logs ctx.outputLatency and ctx.baseLatency as separate columns, because outputLatency is 0
// in browsers that do not implement it and the sum can double-count on some audio stacks.
export function outputLatency(ctx: AudioContext): Seconds {
  return (ctx.outputLatency || 0) + ctx.baseLatency;
}
```

L0 ships `clock.test.ts` with two cases: the normal path, and the zero-timestamp path (`getOutputTimestamp` stubbed to `{ contextTime: 0, performanceTime: 0 }` must return `ctx.currentTime + (perfMs - performance.now()) / 1000`, not a time hours away).

## Frame timestamps

- The tracker runs from `video.requestVideoFrameCallback((now, md) => ...)`, never from `requestAnimationFrame`. One `detectForVideo` call per new frame.
- Frame time in ms = `md.captureTime` when present, else `md.presentationTime`, minus `FRAME_LAG_MS[thatField]`. `HandFrame.timeSource` records the field. `HandFrame.time = perfToAudio(ctx, frameTimeMs)`.
- The same frame time is passed to `detectForVideo` as its timestamp. MediaPipe needs it strictly increasing, so a frame whose time is not later than the previous one is skipped.
- `performance.now()` read inside the callback is never a frame time: it is when the callback ran, after capture and decode.
- Whether Chromium fills `captureTime` for a `getUserMedia` camera is unverified. The day-4 latency spike (TASKS L1.0b) records which fields Chrome and Brave give on Prince's laptop and measures the lag of each one present.
- Handedness: MediaPipe labels hands as if the input were mirrored. The tracker feeds the raw camera frame, so it swaps the label: `'Right'` in a `HandFrame` is the user's right hand, which appears on the right of the mirrored view. L1 confirms this with the first fixture (raise the right hand, expect `'Right'`).

## instruments.ts

A transcription of `docs/INSTRUMENTS.md`, done by L0. It exports the shapes and the data defined there: `INSTRUMENTS` (per-instrument geometry, gesture family, note numbers, sample file names, velocity layers), `KEY_PITCH_CLASS`, `SCALE_INTERVALS`, `BEATBOX_MAP`, and two pure helpers, `degreeToMidi(key, scale, degree)` and `snapToScale(pitch, key, scale)`. L1 draws no geometry of its own, L2 names no sample of its own, and L6 draws the overlay from the same data.

## api.ts

```ts
// src/contracts/api.ts: the interfaces src/main.ts wires together. Owned by Prince, frozen with the rest of src/contracts/.
import type {
  ControlChange, InstrumentId, Key, NoteCancel, NoteEvent, NoteOff, PitchBend,
  Project, Scale, Seconds, StorageStatus, Track, TrackNote, TransportState, VocalClip,
} from './types';

/** Built by L2 on any context it is handed: startSound() builds one on the live AudioContext, and L3's audio
 *  export builds one on an offline context. Every time below is seconds on `context`. */
export interface InstrumentRack {
  readonly context: BaseAudioContext;
  /** Master bus after the limiter, already connected to context.destination. L3 taps it for video export. */
  readonly output: AudioNode;
  /** Resolves when every listed instrument can play. Cheap to repeat; decoded samples are shared between racks.
   *  The live rack reports progress as sound:status; a rack on an OfflineAudioContext emits nothing.
   *  Failed URL promises are evicted; retry of the same instrument reattempts failed loads without disturbing ready sets. */
  load(instruments: readonly InstrumentId[]): Promise<void>;
  noteOn(e: NoteEvent): void;          // a time already past plays at once
  noteOff(e: NoteOff): void;
  cancel(e: NoteCancel): void;         // fades over GHOST_FADE_MS starting at e.time
  bend(e: PitchBend): void;
  control(e: ControlChange): void;
  /** Vocal clips: play `buffer` through the master bus from `time` at linear `gain` (0-1). */
  playAudio(buffer: AudioBuffer, time: Seconds, gain: number): void;
  dispose(): void;
}

/** Implemented by L2 in src/sound/. Builds every node on `ctx` and on no other context. L3 cannot import
 *  src/sound/, so main.ts hands this function to createStudio. */
export type CreateInstruments = (ctx: BaseAudioContext) => Promise<InstrumentRack>;

/** Implemented by L3. Transport and track changes emit transport:state / project:changed. */
export interface Studio {
  // Transport
  play(): void;                                    // from loop position 0; one count-in bar first when the metronome is on
  stop(): void;
  setRecording(on: boolean): void;                 // records live notes into the armed track; while stopped, it also starts play().
                                                   // One recording pass = one undoable take.
  setMetronome(on: boolean): void;
  setBpm(bpm: number): void;                       // rescales stored notes (see types.ts note under Project)
  setTimeSig(timeSig: readonly [number, number]): void;
  setLoopBars(bars: number): void;                 // 1..MAX_LOOP_BARS
  setKey(key: Key, scale: Scale): void;
  setMirrorHands(on: boolean): void;               // left-handed mirror; stored on the project, emitted in transport:state
  getTransport(): TransportState;

  // Tracks
  addTrack(instrument: InstrumentId, name?: string): Track | null;   // null at MAX_TRACKS
  removeTrack(trackId: string): void;
  renameTrack(trackId: string, name: string): void;
  setMuted(trackId: string, muted: boolean): void;
  setVolume(trackId: string, volume: number): void;                  // 0-1
  armTrack(trackId: string | null): void;                            // one armed track at a time; null disarms
  undoLastTake(trackId: string): void;
  quantize(trackId: string, strength: number): void;                 // 0-1 toward QUANTIZE_GRID, always from recordedOffset
  addNotes(trackId: string, notes: TrackNote[]): void;               // hum and beatbox results; one undoable take
  setClip(trackId: string, clip: VocalClip, rawClip?: VocalClip): void;   // vocal tracks

  // Projects: IndexedDB, audio Blobs included, autosaved after every change
  getProject(): Project;
  getStorageStatus(): StorageStatus;                 // latest status (read on mount); updates via storage:status
  newProject(name: string): void;
  loadProject(id: string): Promise<void>;
  listProjects(): Promise<{ id: string; name: string; updatedAt: number }[]>;
  deleteProject(id: string): Promise<void>;

  // Export. The UI turns the returned Blob into a download.
  setExportCanvas(canvas: HTMLCanvasElement): void;  // mountUI calls it with camera + overlay when available
  exportAudio(loops: number): Promise<Blob>;         // WAV, 16-bit stereo, SAMPLE_RATE: `loops` cycles of every unmuted track, rendered offline
  exportVideo(loops: number): Promise<Blob>;         // WebM, recorded live: plays `loops` cycles from position 0 while capturing
                                                     // the export canvas and the live rack's output; reject if no camera canvas or supported WebM
}

/** Implemented by L4. Every recording needs the transport playing: it starts at the next loop start
 *  (from transport:state), lasts one loop cycle, and resolves once processed. Offsets are loop time. */
export interface Voice {
  level(): number;                                               // mic level 0-1, RMS of the last 50 ms after the noise gate; poll from rAF
  hum(): Promise<TrackNote[]>;                                   // notes snapped to the project key and scale
  beatbox(target: 'drumkit' | 'tabla'): Promise<TrackNote[]>;    // classes mapped by BEATBOX_MAP, quantized to QUANTIZE_GRID
  recordTake(): Promise<VocalClip>;                              // raw vocal take
  cancel(): void;                                                // stops the recording in progress; its promise rejects with an AbortError
  pitchCorrect(clip: VocalClip, strength: number): Promise<VocalClip>;   // 0-1 toward the project key and scale; returns a new clip
  lyricsAvailable(): Promise<boolean>;                           // false when the optional /api route is unreachable; the UI then hides lyrics
  suggestLyrics(clip: VocalClip): Promise<{ transcript: string; suggestions: string[]; demo: boolean }>; // true if either route produced demo data
}
```

## Module entry points (stubs created in L0)

| File | Export | Owner lane |
|---|---|---|
| `src/vision/index.ts` | `startVision(video: HTMLVideoElement, ctx: AudioContext): () => void` | L1 |
| `src/sound/index.ts` | `startSound(ctx: AudioContext): Promise<InstrumentRack>` and `createInstruments: CreateInstruments` | L2 |
| `src/studio/index.ts` | `createStudio(ctx: AudioContext, sound: { rack: InstrumentRack; createInstruments: CreateInstruments }): Studio` | L3 |
| `src/voice/index.ts` | `createVoice(ctx: AudioContext, mic: MediaStream): Voice` | L4 |
| `src/ui/index.ts` | `showStart(root: HTMLElement): Promise<StartMode>` and `mountUI(root: HTMLElement, deps: { ctx: AudioContext; studio: Studio; voice: Voice; media: { camera: boolean; mic: boolean } }): void` | L6 |
| `bench/index.ts` | `startBench(ctx: AudioContext): void` (only with `?bench`) | L7 |

`startSound` builds the live rack with `createInstruments(ctx)`, subscribes it to the note, bend, control and `instrument:select` events, and returns it.

`showStart` shows L6's first-run screen with exact PRIVACY §5 text. It resolves only when the user chooses Start playing (`'devices'`) or Use the keyboard instead (`'keyboard'`); opening the storage explanation is not a start choice. The latter requests neither camera nor microphone. `media` tells `mountUI` which usable streams `main.ts` obtained; without a camera use keyboard/mouse and hide camera-dependent video export, without a mic disable voice and lyrics. Tracking/asset failure after a camera is obtained is a separate fallback. With a camera, `main.ts` appends the playing `<video data-camera-preview>` to `root` before `mountUI`. L6 moves that element into the stage and mirrors it with CSS. It never creates a second video and never requests a device. `createVoice` must accept an empty stream without constructing mic input nodes; its capture operations reject with a clear unavailable error, `level()` returns 0.

## main.ts wiring order (L0)

1. `const mode = await showStart(root)`: L6's first-run start screen; resolves with explicit StartMode on either start click. On that user action `main.ts` creates `const ctx = new AudioContext({ sampleRate: SAMPLE_RATE, latencyHint: 'interactive' })`, calls `Tone.setContext(ctx)` before any Tone node exists anywhere, then `await ctx.resume()`.
2. If mode is `'keyboard'`, skip all device requests; `media = { camera: false, mic: false }`. Otherwise after the initial choice request camera and microphone independently: `getUserMedia({ video: { width: CAMERA_WIDTH, height: CAMERA_HEIGHT, frameRate: { ideal: TARGET_FPS } } })` and `getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } })`. Each promise is handled independently and no rejection of one prevents the other. Skip unavailable/incompatible device features according to TECH_SPEC §11, and skip known-denied permissions; never automatically re-request a refusal. An overconstrained camera may retry once with basic video constraints as specified in §13; device-busy retries require the user's deliberate action. Cameras below target use the fallback logic; voice processing remains off. `media` reflects usable streams; no media prompt runs before the user's choice.
3. With a camera, put the video track on a `<video>` element and play it.
4. `const rack = await startSound(ctx)`; `const studio = createStudio(ctx, { rack, createInstruments })`; `const voice = createVoice(ctx, new MediaStream(micTracks))`, where `micTracks` are the granted audio tracks (none without a microphone, so `voice` gets an empty `MediaStream`); `startVision(video, ctx)` only when `media.camera`; `mountUI(root, { ctx, studio, voice, media })`; `startBench(ctx)` when `?bench` is set.

No lane creates an AudioContext, calls `new Tone.Context()` or `Tone.start()`, or builds a Tone node at module top level (it would land on the wrong context before step 1 runs). The one exception is a standalone dev page inside a lane's folder that is not part of the build (the L1 latency spike, the L2 sound test page): it creates its own AudioContext and calls `Tone.setContext` on it before building any Tone node.
