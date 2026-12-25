import { PAIR_MAX_MS, TAP_MIN_IOI_MS, XCORR_MIN } from './constants';

// TECH_SPEC A14.4, steps 1 (audible onsets by normalised cross-correlation) and 3-4 (symmetric pairing, signed error).
// Tap detection with the TAP_HP_HZ high-pass and template subtraction (step 2) is NOT implemented in this skeleton:
// it needs the real calibration clips from FIXTURES A4/A6. Reference onsets are therefore an input here.

export type Onset = { timeSec: number; correlation: number };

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

  return kept.map((k) => {
    const y0 = c[k - 1]!;
    const y1 = c[k]!;
    const y2 = c[k + 1]!;
    const denom = y0 - 2 * y1 + y2;
    const delta = denom === 0 ? 0 : (0.5 * (y0 - y2)) / denom;
    return {
      timeSec: (k + delta + anchorSamples) / sampleRate,
      correlation: y1,
    };
  });
}

export type Reference = { timeSec: number; ambiguous?: boolean }; // independent reference onset (tap / labelled crossing)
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
 *  Never pairs by index, so an extra or missing onset cannot shift later pairs. */
export function pairEvents(
  references: readonly Reference[],
  soundSecs: readonly number[],
  pairMaxMs: number = PAIR_MAX_MS,
): PairRow[] {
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
      soundCands[cands[0]!]!.length > 1
    ) {
      rows.push(row('ambiguous', r.timeSec, null));
    } else rows.push(row('matched', r.timeSec, soundSecs[cands[0]!]!));
  });
  soundSecs.forEach((s, j) => {
    const cands = soundCands[j]!;
    if (cands.length === 0) rows.push(row('unmatched-sound', null, s));
    else {
      const ownedByMatch =
        cands.length === 1 &&
        refCands[cands[0]!]!.length === 1 &&
        !references[cands[0]!]!.ambiguous;
      if (!ownedByMatch) rows.push(row('ambiguous', null, s));
    }
  });
  return rows;
}
