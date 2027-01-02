// Bench-local copies of TECH_SPEC A12.8 values. They are not in src/contracts/constants.ts (lane L0 owns that file),
// so L7 keeps them here. If Prince adds them to the contract, import them from there instead.
// All are "start" values from the spec and stay UNVERIFIED on hardware until the day-4 spike and days 23-26 runs.

export const XCORR_MIN = 0.5; // normalised correlation accepted as a synthesised onset
export const PAIR_MAX_MS = 400; // symmetric max |sound - reference| for an isolated pair
export const TAP_MIN_IOI_MS = 150; // minimum spacing of taps and of synthesised onsets
export const TAP_HP_HZ = 2000; // high-pass cutoff before tap detection
export const TAP_THRESHOLD = 8; // tap threshold, times the high-passed noise floor (A14.4)
export const ANALYSER_SYNTH_TOL_MS = 0.5; // tolerance for clean synthetic delays; not a physical accuracy claim
export const CLAMP_EPSILON_S = 0.001; // CLAMP_SHARE: predictedStart more than 1 ms after predictedTime (A12.2)
