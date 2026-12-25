export type Seconds = number // AudioContext time, or a duration (see "Time: two domains")
export type LoopSeconds = number // seconds from loop start; only TrackNote and VocalClip use it
export type Midi = number // 0-127
export type Velocity = number // 0-1

export type InstrumentId =
  | 'tabla'
  | 'drumkit'
  | 'guitar'
  | 'sitar'
  | 'keys'
  | 'theremin'
  | 'vocal'
export type PlayableInstrumentId = Exclude<InstrumentId, 'vocal'> // 'vocal' is a track type: never in the picker or a layout

export type Key =
  | 'C'
  | 'C#'
  | 'D'
  | 'D#'
  | 'E'
  | 'F'
  | 'F#'
  | 'G'
  | 'G#'
  | 'A'
  | 'A#'
  | 'B'
export type Scale = 'major' | 'minor' | 'bhairav' | 'yaman' | 'kafi' // intervals in docs/INSTRUMENTS.md

export type NoteSource = 'gesture' | 'hum' | 'beatbox' | 'loop' | 'keyboard'

export interface NoteEvent {
  id: string
  instrument: InstrumentId
  note: Midi // exact numbers per instrument in docs/INSTRUMENTS.md (drumkit = General MIDI)
  velocity: Velocity
  time: Seconds // when the note is heard, as context time; schedule exactly this
  duration?: Seconds // undefined = one-shot, or until note:off
  gain?: number // 0-1 track volume, applied after the velocity curve; absent = 1 (live play)
  source: NoteSource
  predicted?: boolean // true when scheduled by the predictor before the crossing was confirmed
}

export interface NoteOff {
  id: string
  time: Seconds
}
export interface NoteCancel {
  id: string
  time: Seconds
}
export interface PitchBend {
  instrument: InstrumentId
  noteId?: string // absent = every sounding note of the instrument
  semitones: number // offset from the note's own pitch, fractional allowed
  time: Seconds
}
export interface ControlChange {
  // pitch never goes through here; it is PitchBend only
  instrument: InstrumentId
  param: 'volume' | 'filter'
  value: number // 0-1
  time: Seconds
}

export interface Landmark {
  x: number // 0-1 across the image as the user sees it (mirrored: x = 1 - MediaPipe x); 0 = left edge
  y: number // 0-1 down the image; 0 = top edge
  z: number // MediaPipe relative depth: wrist = 0, smaller = nearer the camera, roughly the scale of x.
  // NOT 0-1 and noisy. Never part of a strike test; at most a coarse gate that drops a frame.
}
export interface HandFrame {
  time: Seconds // when the camera saw this frame, as context time (see "Frame timestamps")
  timeSource: 'captureTime' | 'presentationTime' // which requestVideoFrameCallback field it came from
  hands: {
    handedness: 'Left' | 'Right' // the user's real hand (the tracker swaps MediaPipe's label, see "Frame timestamps")
    landmarks: Landmark[] // 21, in MediaPipe order (0 wrist, 8 index tip)
    score: number
  }[]
}

export interface VisionStats {
  // vision emits one per second
  fps: number // frames actually processed in the last second
  trackMs: number // mean detectForVideo time per frame
  timeSource: HandFrame['timeSource']
  predict: boolean // the ?predict flag in force
}

export interface HitLog {
  // one row per discrete hit attempt, for the bench. Diagnostic log only; primary onset measurements come from separate external runs (PLAN section 3)
  noteId?: string // NoteEvent.id if an event was emitted; not proof of audible onset
  instrument: InstrumentId
  note: Midi
  predict: boolean // the ?predict flag in force, i.e. which arm was audible
  predictedTime?: Seconds // NoteEvent.time the predictor chose; absent if it never predicted this hit
  predictedStart?: Seconds // scheduled/clamped start estimate: max(predictedTime, ctx.currentTime when its note:on was emitted,
  // or with ?predict=0 would have been); sound plays a past time at once. Absent if never predicted
  reactiveTime?: Seconds // reactive scheduled start (not a heard onset): ctx.currentTime at confirmation; absent for a ghost
  confirmedTime?: Seconds // crossing time interpolated between the frames either side of the line; absent for a ghost
  outcome: 'hit' | 'ghost' | 'missed-prediction'
  // hit = predicted and confirmed. ghost = predicted, no crossing within GHOST_WINDOW_MS (note:cancel sent when predict is on).
  // missed-prediction = confirmed but never predicted; it plays reactively. Heard timing is independently measured.
}

export interface TrackNote {
  // a stored note: loop time, not context time
  id: string
  note: Midi
  velocity: Velocity
  offset: LoopSeconds // where it plays in the loop, after quantize
  recordedOffset: LoopSeconds // where it was played; quantize always starts from this, so strength 0 restores it
  duration?: Seconds // undefined = one-shot
  bends?: { at: Seconds; semitones: number }[] // recorded note:bend events, `at` seconds after the note starts (sitar, theremin)
}

export interface VocalClip {
  audio: Blob // WAV, mono, SAMPLE_RATE
  offset: LoopSeconds // loop position of the first sample; voice sets it so the take lines up with what the singer heard
  duration: Seconds // offset + duration <= loopDuration; voice trims the take rather than going negative or past the end
}

export interface Track {
  id: string
  name: string
  instrument: InstrumentId // 'vocal' tracks hold a clip and no notes
  notes: TrackNote[]
  quantize: number // 0-1 strength last applied; 0 = as played
  clip?: VocalClip // vocal: what plays (corrected or raw)
  rawClip?: VocalClip // vocal: the uncorrected take, kept so correction can be redone or removed
  muted: boolean
  volume: number // 0-1, sent as NoteEvent.gain
}

export interface Project {
  id: string
  name: string
  bpm: number
  key: Key
  scale: Scale
  timeSig: readonly [number, number]
  loopBars: number
  mirrorHands: boolean // left-handed mirror: swaps the hand roles and mirrors the geometry of the
  // two-handed instruments only (INSTRUMENTS.md section 1 "Left-handed mirror").
  // DEFAULT_MIRROR_HANDS for a new project; a stored project written before this
  // field existed loads as false (TECH_SPEC.md section 10 migration rule).
  tracks: Track[]
  createdAt: number // Date.now()
  updatedAt: number
}

export interface TransportState {
  playing: boolean
  recording: boolean
  bpm: number
  timeSig: readonly [number, number]
  loopBars: number
  key: Key
  scale: Scale
  mirrorHands: boolean // the project's flag, carried here because vision consumes transport:state
  // and not project:changed (INSTRUMENTS.md section 1 "Left-handed mirror")
  loopStart: Seconds // context time of bar 1 beat 1 of loop cycle 0, after any count-in; valid while playing.
  // Loop position at context time t = (t - loopStart) mod loopDuration.
  // A bpm change while playing re-anchors loopStart so the formula holds from then on.
  loopDuration: Seconds // loopBars * timeSig[0] * (4 / timeSig[1]) * 60 / bpm
}

export interface SoundStatus {
  instrument: InstrumentId
  state: 'loading' | 'ready' | 'error'
  error?: string
}

export type StartMode = 'devices' | 'keyboard' // explicit device choice at startup

export interface StorageStatus {
  state: 'opening' | 'persistent' | 'memory' | 'quota' | 'migration-error'
  projectName?: string // only local UI for migration-error; never uploaded/logged externally
}
