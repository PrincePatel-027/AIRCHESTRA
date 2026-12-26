import { describe, expect, it } from 'vitest';

import { detectOnsets, pairEvents } from './analyse';
import { ANALYSER_SYNTH_TOL_MS } from './constants';

// Seeded synthetic fixture (TECH_SPEC A14.4). It checks software logic only, not laptop latency.
const SR = 16000;

function rng(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function template(): Float32Array {
  const t = new Float32Array(320); // 20 ms decaying burst; onset anchor at sample 0
  for (let i = 0; i < t.length; i++)
    t[i] = Math.sin(2 * Math.PI * 1500 * (i / SR)) * Math.exp(-i / 80);
  return t;
}

function recordingWith(
  soundSecs: readonly number[],
  tpl: Float32Array,
): Float32Array {
  const r = rng(42);
  const rec = new Float32Array(Math.round(6.5 * SR));
  for (let i = 0; i < rec.length; i++) rec[i] = (r() - 0.5) * 0.04;
  for (const s of soundSecs) {
    const start = Math.round(s * SR);
    for (let i = 0; i < tpl.length; i++) rec[start + i] += tpl[i]!;
  }
  return rec;
}

const exact = (idx: number) => idx / SR;

describe('detectOnsets', () => {
  it('recovers known onset times within ANALYSER_SYNTH_TOL_MS', () => {
    const tpl = template();
    const truth = [0.53, 1.48, 2.501, 4.5].map((s) =>
      exact(Math.round(s * SR)),
    );
    const found = detectOnsets(recordingWith(truth, tpl), tpl, SR);
    expect(found).toHaveLength(truth.length);
    found.forEach((o, i) => {
      expect(Math.abs(o.timeSec - truth[i]!) * 1000).toBeLessThanOrEqual(
        ANALYSER_SYNTH_TOL_MS,
      );
    });
  });

  it('finds nothing in noise alone', () => {
    expect(detectOnsets(recordingWith([], template()), template(), SR)).toEqual(
      [],
    );
  });
});

describe('pairEvents', () => {
  const refs = [
    { timeSec: 0.5 },
    { timeSec: 1.5 },
    { timeSec: 2.5 },
    { timeSec: 3.5 },
    { timeSec: 5.4 },
    { timeSec: 5.6 },
  ];
  // late +30 ms, early -20 ms, near-zero +1 ms, (3.5 missing), extra at 4.5, one sound between two close references
  const sounds = [0.53, 1.48, 2.501, 4.5, 5.5];

  it('classifies early, late, near-zero, missing, extra and ambiguous, with null errors for non-matches', () => {
    const rows = pairEvents(refs, sounds);
    const matched = rows.filter((r) => r.kind === 'matched');
    expect(matched.map((r) => r.errorMs)).toEqual([
      expect.closeTo(30, 6),
      expect.closeTo(-20, 6),
      expect.closeTo(1, 6),
    ]);
    expect(matched.map((r) => r.absErrorMs)).toEqual([
      expect.closeTo(30, 6),
      expect.closeTo(20, 6),
      expect.closeTo(1, 6),
    ]);
    expect(
      rows
        .filter((r) => r.kind === 'unmatched-reference')
        .map((r) => r.referenceSec),
    ).toEqual([3.5]);
    expect(
      rows.filter((r) => r.kind === 'unmatched-sound').map((r) => r.soundSec),
    ).toEqual([4.5]);
    const amb = rows.filter((r) => r.kind === 'ambiguous');
    expect(amb).toHaveLength(3); // two references and the sound they both claim
    for (const r of [
      ...amb,
      ...rows.filter((r) => r.kind.startsWith('unmatched')),
    ]) {
      expect(r.errorMs).toBeNull();
      expect(r.absErrorMs).toBeNull();
    }
  });

  it('does not shift later pairs when an extra sound appears (never pairs by index)', () => {
    const rows = pairEvents([{ timeSec: 1 }, { timeSec: 3 }], [1.01, 2, 3.02]);
    expect(
      rows.filter((r) => r.kind === 'matched').map((r) => r.referenceSec),
    ).toEqual([1, 3]);
    expect(rows.filter((r) => r.kind === 'unmatched-sound')).toHaveLength(1);
  });

  it('reports a flagged-ambiguous reference as ambiguous even with one candidate sound', () => {
    const rows = pairEvents([{ timeSec: 1, ambiguous: true }], [1.01]);
    expect(rows.map((r) => r.kind)).toEqual(['ambiguous', 'ambiguous']);
  });

  it('end to end: detected onsets from a synthetic recording pair within tolerance', () => {
    const tpl = template();
    const truth = [0.53, 1.48, 2.501].map((s) => exact(Math.round(s * SR)));
    const detected = detectOnsets(recordingWith(truth, tpl), tpl, SR).map(
      (o) => o.timeSec,
    );
    const rows = pairEvents(
      [{ timeSec: 0.5 }, { timeSec: 1.5 }, { timeSec: 2.5 }],
      detected,
    );
    const expected = [30, -20, 1];
    rows.forEach((r, i) => {
      expect(r.kind).toBe('matched');
      expect(Math.abs(r.errorMs! - expected[i]!)).toBeLessThanOrEqual(
        ANALYSER_SYNTH_TOL_MS + 0.03,
      );
    });
  });
});
