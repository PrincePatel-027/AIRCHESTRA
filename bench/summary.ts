import type { HitLog, InstrumentId } from '../src/contracts/types';
import type { PairRow } from './analyse';
import { CLAMP_EPSILON_S } from './constants';

export type Distribution = {
  mean: number;
  p50: number;
  p95: number;
  min: number;
  max: number;
};

export type ArmSummary = {
  attempted: number; // references in the run (matched + unmatched + ambiguous references)
  matched: number;
  unmatchedReference: number;
  unmatchedSound: number;
  ambiguous: number; // ambiguous rows, references and sounds counted separately from unmatched
  signed: (Distribution & { early: number; late: number }) | null; // ONSET_ERR; null when nothing matched
  absolute: Distribution | null; // ABS_ONSET_ERR; p95 is the primary comparison number
};

/** Nearest-rank percentile (A12.2): the ceil(p*n)-th smallest value. */
export function nearestRank(sorted: readonly number[], p: number): number {
  return sorted[Math.max(0, Math.ceil(p * sorted.length) - 1)]!;
}

function dist(values: readonly number[]): Distribution | null {
  if (values.length === 0) return null;
  const s = [...values].sort((a, b) => a - b);
  return {
    mean: s.reduce((a, b) => a + b, 0) / s.length,
    p50: nearestRank(s, 0.5),
    p95: nearestRank(s, 0.95),
    min: s[0]!,
    max: s[s.length - 1]!,
  };
}

/** Direct onset metrics for one arm (one mode). Missing and ambiguous rows have null error and are counted, never zero. */
export function summariseArm(rows: readonly PairRow[]): ArmSummary {
  const matched = rows.filter((r) => r.kind === 'matched');
  const errs = matched.map((r) => r.errorMs as number);
  const signed = dist(errs);
  const ambiguousRefs = rows.filter(
    (r) => r.kind === 'ambiguous' && r.referenceSec !== null,
  ).length;
  const unmatchedReference = rows.filter(
    (r) => r.kind === 'unmatched-reference',
  ).length;
  return {
    attempted: matched.length + unmatchedReference + ambiguousRefs,
    matched: matched.length,
    unmatchedReference,
    unmatchedSound: rows.filter((r) => r.kind === 'unmatched-sound').length,
    ambiguous: rows.filter((r) => r.kind === 'ambiguous').length,
    signed: signed && {
      ...signed,
      early: errs.filter((e) => e < 0).length,
      late: errs.filter((e) => e > 0).length,
    },
    absolute: dist(matched.map((r) => r.absErrorMs as number)),
  };
}

export type PredictorDiagnostics = {
  ghostRatePct: number | null; // ghosts / (hits + ghosts)
  missedRatePct: number | null; // missed-predictions / (hits + missed-predictions); not a missed physical gesture rate
  clampSharePct: number | null; // predicted rows whose predictedStart > predictedTime + 1 ms
};

const pct = (n: number, d: number): number | null =>
  d === 0 ? null : (100 * n) / d;

/** Log-derived diagnostics (A12.2). They describe the predictor, not external timing. */
export function predictorDiagnostics(
  hits: readonly HitLog[],
): PredictorDiagnostics {
  const count = (o: HitLog['outcome']) =>
    hits.filter((h) => h.outcome === o).length;
  const predicted = hits.filter(
    (h) => h.predictedTime !== undefined && h.predictedStart !== undefined,
  );
  const clamped = predicted.filter(
    (h) => h.predictedStart! - h.predictedTime! > CLAMP_EPSILON_S,
  ).length;
  return {
    ghostRatePct: pct(count('ghost'), count('hit') + count('ghost')),
    missedRatePct: pct(
      count('missed-prediction'),
      count('hit') + count('missed-prediction'),
    ),
    clampSharePct: pct(clamped, predicted.length),
  };
}

/** Optional separate diagnostic (COUNTERFACTUAL_ONSET_EST): direct signed error + (other start - active start) in ms.
 *  Null unless both logged starts exist. Never pooled with direct observations of the other arm. */
export function counterfactualOnsetEstMs(
  directSignedErrorMs: number | null,
  activeStartSec: number | undefined,
  otherStartSec: number | undefined,
): number | null {
  if (
    directSignedErrorMs === null ||
    activeStartSec === undefined ||
    otherStartSec === undefined
  )
    return null;
  return directSignedErrorMs + 1000 * (otherStartSec - activeStartSec);
}

export type RunSummary =
  | { kind: 'strike'; direct: ArmSummary; diagnostics: PredictorDiagnostics }
  | { kind: 'continuous'; strike: null; note: string }
  | { kind: 'not-measured'; reason: string };

/** Summary of one run. Theremin never gets strike metrics. A run with no independent recording is NOT MEASURED. */
export function summariseRun(args: {
  instrument: InstrumentId;
  pairs: readonly PairRow[] | null; // null = no independent recording
  hits: readonly HitLog[];
}): RunSummary {
  if (args.instrument === 'theremin') {
    return {
      kind: 'continuous',
      strike: null,
      note: 'continuous pitch/volume and hand-loss checks only; no strike metrics',
    };
  }
  if (args.pairs === null)
    return {
      kind: 'not-measured',
      reason: 'no independent recording for this run',
    };
  return {
    kind: 'strike',
    direct: summariseArm(args.pairs),
    diagnostics: predictorDiagnostics(args.hits),
  };
}
