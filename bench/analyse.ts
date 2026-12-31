import {
  PAIR_MAX_MS,
  TAP_HP_HZ,
  TAP_MIN_IOI_MS,
  TAP_THRESHOLD,
  XCORR_MIN,
} from './constants';

// TECH_SPEC A14.4 for one recorded run: step 1 audible onsets by normalised cross-correlation (detectOnsets),
// step 2 independent tap references by a high-pass transient detector after least-squares subtraction of the
// calibrated speaker template (subtractSounds, detectTaps, detectReferences), steps 3-4 symmetric pairing and signed
// error (pairEvents). analyseRecording runs steps 1-4 on one WAV. Calibration clips (speaker-only, tap-only) are
// inputs; their values on real hardware are UNVERIFIED until the day-4 spike and days 23-26.

/** `ambiguous`: another peak >= XCORR_MIN was folded into this one from more than one template length away (so not a
 *  sidelobe of the same sound) but closer than TAP_MIN_IOI_MS: two sounds may be merged, so its time is not trusted. */
export type Onset = { timeSec: number; correlation: number; ambiguous?: true };

/** Audible onsets: c[k] = sum_n r[k+n] s[n] / (|s| |r[k..k+len)|), isolated peaks >= XCORR_MIN, parabolic refinement.
 *  `anchorSamples` is the index inside the template where the acoustic onset sits (calibrated anchor), so the
 *  returned time is the onset, not the template start.
 *  shortcut: O(N*M) direct correlation, fine for short bench clips; switch to FFT correlation for minutes-long WAVs. */
export function detectOnsets(
  recording: Float32Array,
  template: Float32Array,
  sampleRate: number,
  anchorSamples = 0,
): Onset[] {
  const m = template.length;
  const n = recording.length - m + 1;
  if (m === 0 || n <= 0) return [];
  let sNorm = 0;
  for (let i = 0; i < m; i++) sNorm += template[i]! * template[i]!;
  sNorm = Math.sqrt(sNorm);
  if (sNorm === 0) return [];

  const prefix = new Float64Array(recording.length + 1);
  for (let i = 0; i < recording.length; i++)
    prefix[i + 1] = prefix[i]! + recording[i]! * recording[i]!;

  const c = new Float64Array(n);
  for (let k = 0; k < n; k++) {
    const rNorm = Math.sqrt(prefix[k + m]! - prefix[k]!);
    if (rNorm < 1e-9) continue;
    let dot = 0;
    for (let i = 0; i < m; i++) dot += recording[k + i]! * template[i]!;
    c[k] = dot / (sNorm * rNorm);
  }

  const minGap = Math.round((TAP_MIN_IOI_MS / 1000) * sampleRate);
  const candidates: number[] = [];
  for (let k = 1; k < n - 1; k++) {
    if (c[k]! >= XCORR_MIN && c[k]! >= c[k - 1]! && c[k]! > c[k + 1]!)
      candidates.push(k);
  }
  // keep the strongest peak within any TAP_MIN_IOI_MS window
  candidates.sort((a, b) => c[b]! - c[a]!);
  const kept: number[] = [];
  for (const k of candidates)
    if (kept.every((o) => Math.abs(o - k) >= minGap)) kept.push(k);
  kept.sort((a, b) => a - b);
  const keptSet = new Set(kept);
  const folded = candidates.filter((k) => !keptSet.has(k));

  return kept.map((k) => {
    const y0 = c[k - 1]!;
    const y1 = c[k]!;
    const y2 = c[k + 1]!;
    const denom = y0 - 2 * y1 + y2;
    const delta = denom === 0 ? 0 : (0.5 * (y0 - y2)) / denom;
    const onset: Onset = {
      timeSec: (k + delta + anchorSamples) / sampleRate,
      correlation: y1,
    };
    if (folded.some((f) => Math.abs(f - k) >= m && Math.abs(f - k) < minGap))
      onset.ambiguous = true;
    return onset;
  });
}

export type Reference = { timeSec: number; ambiguous?: boolean }; // independent reference onset (tap / labelled crossing)

/** Second-order Butterworth high-pass (RBJ biquad, Q = 1/sqrt 2), run forward once from zero state. */
export function highPass(
  x: Float32Array,
  sampleRate: number,
  cutoffHz: number = TAP_HP_HZ,
): Float32Array {
  if (!(cutoffHz > 0 && cutoffHz < sampleRate / 2))
    throw new RangeError(
      `high-pass cutoff ${cutoffHz} Hz must be inside (0, ${sampleRate / 2}) Hz`,
    );
  const w0 = (2 * Math.PI * cutoffHz) / sampleRate;
  const cos = Math.cos(w0);
  const alpha = Math.sin(w0) / (2 * Math.SQRT1_2);
  const a0 = 1 + alpha;
  const b0 = (1 + cos) / 2 / a0;
  const b1 = -(1 + cos) / a0;
  const b2 = b0;
  const a1 = (-2 * cos) / a0;
  const a2 = (1 - alpha) / a0;
  const y = new Float32Array(x.length);
  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const x0 = x[i]!;
    const y0 = b0 * x0 + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    y[i] = y0;
    x2 = x1;
    x1 = x0;
    y2 = y1;
    y1 = y0;
  }
  return y;
}

/** Noise floor of a high-passed signal: robust standard deviation, median(|x|) / 0.6745.
 *  Sparse taps barely move the median, so the floor is the background noise, not the taps. */
export function noiseFloor(hp: Float32Array): number {
  if (hp.length === 0) return 0;
  const mags = Float64Array.from(hp, Math.abs).sort();
  const mid = mags.length >> 1;
  const median =
    mags.length % 2 ? mags[mid]! : (mags[mid - 1]! + mags[mid]!) / 2;
  return median / 0.6745;
}

/** A14.4 step 2 detector: high-pass at TAP_HP_HZ, threshold TAP_THRESHOLD x noise floor, first sample at or above the
 *  threshold is the tap onset, then TAP_MIN_IOI_MS of refractory time. A second tap inside the refractory time is not
 *  reported separately; pairing then sees two sounds near one reference and marks them ambiguous, never a value.
 *  A recording with no noise floor (digital silence) has no defined threshold and gives no references. */
export function detectTaps(
  recording: Float32Array,
  sampleRate: number,
): Reference[] {
  const hp = highPass(recording, sampleRate);
  const floor = noiseFloor(hp);
  if (!(floor > 0)) return [];
  const threshold = TAP_THRESHOLD * floor;
  const refractory = Math.round((TAP_MIN_IOI_MS / 1000) * sampleRate);
  const taps: Reference[] = [];
  for (let i = 0; i < hp.length; i++) {
    if (Math.abs(hp[i]!) >= threshold) {
      taps.push({ timeSec: i / sampleRate });
      i += refractory - 1;
    }
  }
  return taps;
}

export type Subtracted = {
  residual: Float32Array;
  windows: { start: number; end: number }[]; // sample ranges [start, end) where a template was subtracted
};

/** A14.4 step 2 overlap handling: subtract each detected sound's aligned speaker template with its least-squares
 *  amplitude a = <r, s> / <s, s>, fitted on the running residual. The sound interval is never masked: whatever the
 *  template does not explain (an early or close tap) stays in the residual.
 *  shortcut: alignment rounds to the nearest sample; fit a fractional delay if real clips leave a residual at the
 *  sound attack. */
export function subtractSounds(
  recording: Float32Array,
  template: Float32Array,
  sounds: readonly Onset[],
  sampleRate: number,
  anchorSamples = 0,
): Subtracted {
  const residual = Float32Array.from(recording);
  const windows: Subtracted['windows'] = [];
  let sEnergy = 0;
  for (let i = 0; i < template.length; i++)
    sEnergy += template[i]! * template[i]!;
  if (sEnergy === 0) return { residual, windows };
  for (const o of sounds) {
    const start = Math.round(o.timeSec * sampleRate - anchorSamples);
    const from = Math.max(0, start);
    const to = Math.min(residual.length, start + template.length);
    if (to <= from) continue;
    let dot = 0;
    for (let k = from; k < to; k++) dot += residual[k]! * template[k - start]!;
    const a = dot / sEnergy;
    for (let k = from; k < to; k++) residual[k]! -= a * template[k - start]!;
    windows.push({ start: from, end: to });
  }
  return { residual, windows };
}

/** Best normalised correlation of `tpl` against `x` with its start within +-lagMax samples of `at`. */
function peakCorrelation(
  x: Float32Array,
  tpl: Float32Array,
  at: number,
  lagMax: number,
): number {
  let tNorm = 0;
  for (let i = 0; i < tpl.length; i++) tNorm += tpl[i]! * tpl[i]!;
  if (tNorm === 0) return 0;
  let best = -Infinity;
  for (let lag = -lagMax; lag <= lagMax; lag++) {
    const k = at + lag;
    if (k < 0 || k + tpl.length > x.length) continue;
    let dot = 0;
    let xNorm = 0;
    for (let i = 0; i < tpl.length; i++) {
      dot += x[k + i]! * tpl[i]!;
      xNorm += x[k + i]! * x[k + i]!;
    }
    if (xNorm > 0) best = Math.max(best, dot / Math.sqrt(tNorm * xNorm));
  }
  return best;
}

/** A14.4 step 2 on one recording: subtract the detected sounds, then detect taps in the residual.
 *  A tap whose onset lies inside a subtracted sound window is compared with the tap-only calibration clip
 *  (`tapTemplate`, onset at sample 0): it is kept as a reliable reference only when the high-passed residual there
 *  correlates with the high-passed clip at or above XCORR_MIN. Otherwise, or with no tap calibration, the residual
 *  cannot reliably identify the tap and the reference is marked ambiguous (its pairs then carry a null error). */
export function detectReferences(
  recording: Float32Array,
  soundTemplate: Float32Array,
  sounds: readonly Onset[],
  sampleRate: number,
  opts: { soundAnchorSamples?: number; tapTemplate?: Float32Array } = {},
): Reference[] {
  const { residual, windows } = subtractSounds(
    recording,
    soundTemplate,
    sounds,
    sampleRate,
    opts.soundAnchorSamples ?? 0,
  );
  const taps = detectTaps(residual, sampleRate);
  if (taps.length === 0) return taps;
  const hpResidual = highPass(residual, sampleRate);
  const hpTap = opts.tapTemplate && highPass(opts.tapTemplate, sampleRate);
  const lagMax = Math.ceil(sampleRate / TAP_HP_HZ); // one period at the cutoff: detector jitter, not a fit window
  return taps.map((t) => {
    const at = Math.round(t.timeSec * sampleRate);
    // A tap onset before the sound starts sits in clean signal; only an onset inside the sound depends on the residual.
    const overlapped = windows.some((w) => at >= w.start && at < w.end);
    if (!overlapped) return t;
    const reliable =
      hpTap !== undefined &&
      peakCorrelation(hpResidual, hpTap, at, lagMax) >= XCORR_MIN;
    return reliable ? t : { ...t, ambiguous: true };
  });
}

export type RecordingAnalysis = {
  sounds: Onset[];
  references: Reference[];
  pairs: PairRow[];
};

/** TECH_SPEC A14.4 steps 1-4 for one independent recording of one audible run (taps and speaker in one WAV). */
export function analyseRecording(args: {
  recording: Float32Array;
  sampleRate: number;
  soundTemplate: Float32Array; // speaker-only calibration clip
  soundAnchorSamples?: number; // acoustic onset inside soundTemplate
  tapTemplate?: Float32Array; // tap-only calibration clip, onset at sample 0
}): RecordingAnalysis {
  const sounds = detectOnsets(
    args.recording,
    args.soundTemplate,
    args.sampleRate,
    args.soundAnchorSamples ?? 0,
  );
  const references = detectReferences(
    args.recording,
    args.soundTemplate,
    sounds,
    args.sampleRate,
    {
      soundAnchorSamples: args.soundAnchorSamples,
      tapTemplate: args.tapTemplate,
    },
  );
  return {
    sounds,
    references,
    pairs: pairEvents(references, sounds),
  };
}
export type PairKind =
  'matched' | 'unmatched-reference' | 'unmatched-sound' | 'ambiguous';
export type PairRow = {
  kind: PairKind;
  referenceSec: number | null;
  soundSec: number | null;
  errorMs: number | null; // sound - reference, negative = early; null unless matched, never 0 for missing
  absErrorMs: number | null;
};

/** Direction-neutral association (A14.4 step 3): a pair is a candidate iff |sound - reference| <= pairMaxMs.
 *  A pair is accepted only when both sides have exactly one candidate (mutually unique). A reference or sound with
 *  several candidates, or a reference flagged ambiguous, is reported as 'ambiguous' on every side involved.
 *  A sound flagged ambiguous (detectOnsets) is handled the same way as a flagged reference.
 *  Never pairs by index, so an extra or missing onset cannot shift later pairs. */
export function pairEvents(
  references: readonly Reference[],
  sounds: readonly (number | Reference)[],
  pairMaxMs: number = PAIR_MAX_MS,
): PairRow[] {
  const soundSecs = sounds.map((s) => (typeof s === 'number' ? s : s.timeSec));
  const soundAmbiguous = sounds.map(
    (s) => typeof s !== 'number' && s.ambiguous === true,
  );
  const max = pairMaxMs / 1000;
  const refCands = references.map((r) =>
    soundSecs.flatMap((s, j) => (Math.abs(s - r.timeSec) <= max ? [j] : [])),
  );
  const soundCands = soundSecs.map((s) =>
    references.flatMap((r, i) => (Math.abs(s - r.timeSec) <= max ? [i] : [])),
  );
  const rows: PairRow[] = [];
  const row = (
    kind: PairKind,
    referenceSec: number | null,
    soundSec: number | null,
  ): PairRow => {
    const matched =
      kind === 'matched' && referenceSec !== null && soundSec !== null;
    const errorMs = matched ? 1000 * (soundSec - referenceSec) : null;
    return {
      kind,
      referenceSec,
      soundSec,
      errorMs,
      absErrorMs: errorMs === null ? null : Math.abs(errorMs),
    };
  };
  references.forEach((r, i) => {
    const cands = refCands[i]!;
    if (cands.length === 0)
      rows.push(
        row(r.ambiguous ? 'ambiguous' : 'unmatched-reference', r.timeSec, null),
      );
    else if (
      r.ambiguous ||
      cands.length > 1 ||
      soundCands[cands[0]!]!.length > 1 ||
      soundAmbiguous[cands[0]!]
    ) {
      rows.push(row('ambiguous', r.timeSec, null));
    } else rows.push(row('matched', r.timeSec, soundSecs[cands[0]!]!));
  });
  soundSecs.forEach((s, j) => {
    const cands = soundCands[j]!;
    if (cands.length === 0)
      rows.push(
        row(soundAmbiguous[j] ? 'ambiguous' : 'unmatched-sound', null, s),
      );
    else {
      const ownedByMatch =
        !soundAmbiguous[j] &&
        cands.length === 1 &&
        refCands[cands[0]!]!.length === 1 &&
        !references[cands[0]!]!.ambiguous;
      if (!ownedByMatch) rows.push(row('ambiguous', null, s));
    }
  });
  return rows;
}
