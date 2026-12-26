import { describe, expect, it } from 'vitest';

import type { PairRow } from './analyse';
import type { HitLog } from '../src/contracts/types';
import {
  counterfactualOnsetEstMs,
  nearestRank,
  predictorDiagnostics,
  summariseArm,
  summariseRun,
} from './summary';

const m = (errorMs: number): PairRow => ({
  kind: 'matched',
  referenceSec: 1,
  soundSec: 1 + errorMs / 1000,
  errorMs,
  absErrorMs: Math.abs(errorMs),
});
const none = (
  kind: PairRow['kind'],
  ref: number | null,
  snd: number | null,
): PairRow => ({
  kind,
  referenceSec: ref,
  soundSec: snd,
  errorMs: null,
  absErrorMs: null,
});

describe('summariseArm', () => {
  it('computes signed and absolute metrics and counts non-matches without imputing zero', () => {
    const rows = [
      m(-10),
      m(20),
      m(30),
      m(40),
      none('unmatched-reference', 2, null),
      none('unmatched-sound', null, 3),
      none('ambiguous', 4, null),
      none('ambiguous', null, 4.1),
    ];
    const s = summariseArm(rows);
    expect(s).toMatchObject({
      attempted: 6,
      matched: 4,
      unmatchedReference: 1,
      unmatchedSound: 1,
      ambiguous: 2,
    });
    expect(s.signed).toMatchObject({
      mean: 20,
      p50: 20,
      min: -10,
      max: 40,
      early: 1,
      late: 3,
    });
    expect(s.absolute).toMatchObject({ mean: 25, p50: 20, p95: 40, max: 40 });
  });

  it('returns null distributions when nothing matched', () => {
    expect(summariseArm([none('unmatched-reference', 1, null)])).toMatchObject({
      matched: 0,
      signed: null,
      absolute: null,
    });
  });

  it('uses nearest-rank percentiles', () => {
    const v = Array.from({ length: 20 }, (_, i) => i + 1);
    expect(nearestRank(v, 0.95)).toBe(19);
    expect(nearestRank(v, 0.5)).toBe(10);
  });
});

describe('predictorDiagnostics', () => {
  const h = (
    outcome: HitLog['outcome'],
    predictedTime?: number,
    predictedStart?: number,
  ): HitLog => ({
    instrument: 'tabla',
    note: 60,
    predict: true,
    outcome,
    predictedTime,
    predictedStart,
  });
  it('computes ghost, missed and clamp rates from hit:log rows', () => {
    const d = predictorDiagnostics([
      h('hit', 1, 1),
      h('hit', 2, 2.01),
      h('ghost', 3, 3),
      h('missed-prediction'),
      h('hit', 4, 4),
    ]);
    expect(d.ghostRatePct).toBeCloseTo(25); // 1 / (3 + 1)
    expect(d.missedRatePct).toBeCloseTo(25); // 1 / (3 + 1)
    expect(d.clampSharePct).toBeCloseTo(25); // 1 of 4 predicted rows clamped by > 1 ms
  });
  it('is null, not zero, with no rows', () => {
    expect(predictorDiagnostics([])).toEqual({
      ghostRatePct: null,
      missedRatePct: null,
      clampSharePct: null,
    });
  });
});

describe('counterfactualOnsetEstMs', () => {
  it('adds the start difference to the direct error, and is null when an input is missing', () => {
    expect(counterfactualOnsetEstMs(10, 1.0, 1.03)).toBeCloseTo(40);
    expect(counterfactualOnsetEstMs(null, 1, 1)).toBeNull();
    expect(counterfactualOnsetEstMs(10, undefined, 1)).toBeNull();
  });
});

describe('summariseRun', () => {
  it('omits strike metrics for theremin', () => {
    const r = summariseRun({ instrument: 'theremin', pairs: [m(5)], hits: [] });
    expect(r.kind).toBe('continuous');
    expect(r).toMatchObject({ strike: null });
    expect(JSON.stringify(r)).not.toContain('ghostRate');
  });
  it('marks a run without an independent recording NOT MEASURED', () => {
    expect(
      summariseRun({ instrument: 'drumkit', pairs: null, hits: [] }).kind,
    ).toBe('not-measured');
  });
  it('summarises a strike run directly', () => {
    expect(
      summariseRun({ instrument: 'keys', pairs: [m(10)], hits: [] }).kind,
    ).toBe('strike');
  });
});
