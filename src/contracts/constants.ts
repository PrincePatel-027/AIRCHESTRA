import type { Key, PlayableInstrumentId, Scale } from './types'

export const SAMPLE_RATE = 48000
export const CAMERA_WIDTH = 640
export const CAMERA_HEIGHT = 480
export const TARGET_FPS = 60 // requested capture rate at 640x480
export const FALLBACK_FPS = 30 // what most laptop webcams deliver at 640x480; every lane must work at this rate

// Prediction. Every window is in milliseconds, never frames, so the same values hold at 60 and 30 fps.
export const PREDICT_HISTORY_MS = 100 // motion-fit window; L1 tunes it inside 80-120 against the strike fixtures
export const PREDICT_HORIZON_MS = 120 // PLACEHOLDER: the day-4 latency spike (TASKS L1.0b) replaces it with the measured
// p95 tap-to-heard latency with prediction off, rounded up to the next 5 ms
export const FRAME_LAG_MS = {
  // PLACEHOLDERS: the day-4 latency spike replaces both with the measured lag of each
  captureTime: 0, // requestVideoFrameCallback field behind the real movement; the tracker subtracts
  presentationTime: 0, // the value for the field it used from every frame time
} as const
export const GHOST_WINDOW_MS = 40 // after the predicted time, wait this long for a confirmed crossing
export const GHOST_FADE_MS = 15 // fade length when a ghost note is cancelled

export const DEFAULT_BPM = 96
export const DEFAULT_KEY: Key = 'C'
export const DEFAULT_SCALE: Scale = 'major'
export const DEFAULT_TIME_SIG = [4, 4] as const
export const DEFAULT_LOOP_BARS = 4
export const DEFAULT_MIRROR_HANDS = false // left-handed mirror, off by default (INSTRUMENTS.md section 1)
/** Velocity used by keyboard and mouse note:on events (L6.4). */
export const KEYBOARD_VELOCITY = 0.8
export const MAX_TRACKS = 8
export const MAX_LOOP_BARS = 8
export const QUANTIZE_GRID = '16n' // a sixteenth note = 60 / bpm / 4 seconds; compute it from TransportState.bpm,
// never from Tone's global Transport (voice has no Transport)

// The picker offers only these. Initial entries are the day-10 scaffold candidates,
// not evidence of working instruments. Prince tests and retains passing candidates,
// then adds guitar/sitar/theremin individually after checks (target day 16).
// A failing candidate is disabled before an ordinary preview/demo, with a blocker;
// all six are mandatory for final release (PLAN section 5).
export const ENABLED_INSTRUMENTS: readonly PlayableInstrumentId[] = ['tabla', 'drumkit', 'keys']
