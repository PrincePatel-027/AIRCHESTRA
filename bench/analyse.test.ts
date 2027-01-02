import { describe, expect, it } from 'vitest';

import {
  analyseRecording,
  detectOnsets,
  detectTaps,
  pairEvents,
} from './analyse';
import * as constants from './constants';

// Seeded synthetic fixture (TECH_SPEC A14.4). It checks software logic only, not laptop latency.
const SR = 16000;
// TECH_SPEC A12.8 ANALYSER_SYNTH_TOL_MS, written as the documented literal so a wrong implementation constant fails.
const TOL_MS = 0.5;

describe('bench constants match TECH_SPEC A12.8', () => {
  it('pins every normative value to the documented literal', () => {
    expect(constants.XCORR_MIN).toBe(0.5);
    expect(constants.PAIR_MAX_MS).toBe(400);
    expect(constants.TAP_MIN_IOI_MS).toBe(150);
    expect(constants.TAP_HP_HZ).toBe(2000);
    expect(constants.TAP_THRESHOLD).toBe(8);
    expect(constants.ANALYSER_SYNTH_TOL_MS).toBe(0.5);
    expect(constants.CLAMP_EPSILON_S).toBe(0.001); // A12.2 CLAMP_SHARE: more than 1 ms
  });
});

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
  it('recovers known onset times within 0.5 ms', () => {
    const tpl = template();
    const truth = [0.53, 1.48, 2.501, 4.5].map((s) =>
      exact(Math.round(s * SR)),
    );
    const found = detectOnsets(recordingWith(truth, tpl), tpl, SR);
    expect(found).toHaveLength(truth.length);
    found.forEach((o, i) => {
      expect(Math.abs(o.timeSec - truth[i]!) * 1000).toBeLessThanOrEqual(
        TOL_MS,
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
      expect(Math.abs(r.errorMs! - expected[i]!)).toBeLessThanOrEqual(TOL_MS);
    });
  });
});

// A14.4 step 2 on one WAV holding taps and speaker sounds (TEST_MATRIX T-L7-02).
// The speaker template has energy above TAP_HP_HZ, so an unsubtracted sound would look like a tap. Like a struck
// sample it has a noisy attack and two partials with no short common period (a pure 1500 + 3000 Hz pair would repeat
// every few ms and let correlation lock one period off).
function hfTemplate(): Float32Array {
  const r = rng(3);
  const t = new Float32Array(320); // 20 ms; onset anchor at sample 0
  for (let i = 0; i < t.length; i++)
    t[i] =
      (0.5 * Math.sin(2 * Math.PI * 1730 * (i / SR)) +
        0.5 * Math.sin(2 * Math.PI * 3110 * (i / SR))) *
        Math.exp(-i / 80) +
      (r() - 0.5) * 1.2 * Math.exp(-i / 40);
  return t;
}

/** Tap-only calibration clip: a sharp broadband transient, onset at sample 0. Every synthetic tap reuses it. */
function tapTemplate(): Float32Array {
  const r = rng(7);
  const t = new Float32Array(160); // 10 ms
  t[0] = 0.8;
  for (let i = 1; i < t.length; i++) t[i] = (r() - 0.5) * 1.6 * Math.exp(-i / 24);
  return t;
}

const at = (s: number) => exact(Math.round(s * SR)); // a time that falls on a sample

function wav(args: {
  taps?: readonly number[];
  sounds?: readonly number[];
  extra?: { atSec: number; clip: Float32Array }[];
  noise?: number;
}): Float32Array {
  const r = rng(99);
  const rec = new Float32Array(Math.round(6.5 * SR));
  const noise = args.noise ?? 0.02;
  for (let i = 0; i < rec.length; i++) rec[i] = (r() - 0.5) * 2 * noise;
  const add = (s: number, clip: Float32Array) => {
    const start = Math.round(s * SR);
    for (let i = 0; i < clip.length; i++) rec[start + i] += clip[i]!;
  };
  for (const s of args.taps ?? []) add(s, tapTemplate());
  for (const s of args.sounds ?? []) add(s, hfTemplate());
  for (const e of args.extra ?? []) add(e.atSec, e.clip);
  return rec;
}

const analyse = (rec: Float32Array, withTapCalibration = true) =>
  analyseRecording({
    recording: rec,
    sampleRate: SR,
    soundTemplate: hfTemplate(),
    tapTemplate: withTapCalibration ? tapTemplate() : undefined,
  });

describe('detectTaps (high-pass transient detector)', () => {
  it('recovers isolated tap onsets within 0.5 ms and finds none in noise alone', () => {
    const truth = [0.5, 1.7, 3.05, 5.2].map(at);
    const found = detectTaps(wav({ taps: truth }), SR);
    expect(found.map((t) => t.ambiguous)).toEqual(truth.map(() => undefined));
    expect(found).toHaveLength(truth.length);
    found.forEach((t, i) =>
      expect(Math.abs(t.timeSec - truth[i]!) * 1000).toBeLessThanOrEqual(
        TOL_MS,
      ),
    );
    expect(detectTaps(wav({}), SR)).toEqual([]);
  });

  it('a silent (all-zero) recording gives no taps, no sounds and no pairs', () => {
    const silent = new Float32Array(SR);
    expect(detectTaps(silent, SR)).toEqual([]);
    expect(analyse(silent)).toEqual({ sounds: [], references: [], pairs: [] });
  });
});

describe('analyseRecording (A14.4 steps 1-4 on one WAV)', () => {
  it('an isolated speaker sound is not taken as its own tap: it is subtracted and stays an unmatched sound', () => {
    const rec = wav({ sounds: [at(2)] });
    // The hazard: without subtraction the sound itself crosses the tap threshold (a fake near-zero reference).
    expect(detectTaps(rec, SR)).toHaveLength(1);
    const { references, pairs } = analyse(rec);
    expect(references).toEqual([]);
    expect(pairs.map((p) => p.kind)).toEqual(['unmatched-sound']);
    expect(pairs[0]!.errorMs).toBeNull();
  });

  it('recovers early, late, near-zero and overlapping (tap inside the sound) delays, with one missing and one extra', () => {
    const taps = [0.5, 1.5, 2.5, 3.5, 4.5].map(at);
    // 0.5: sound 10 ms early (tap inside the sound window); 1.5: +30 ms late; 2.5: 2 ms early (inside);
    // 3.5: -20 ms early (tap inside, tail of the sound); 4.5: missing sound; 5.6: extra sound with no tap.
    const sounds = [at(0.49), at(1.53), at(2.498), at(3.48), at(5.6)];
    const { references, pairs } = analyse(wav({ taps, sounds }));
    expect(references.map((r) => r.ambiguous)).toEqual(
      taps.map(() => undefined),
    );
    const matched = pairs.filter((p) => p.kind === 'matched');
    const expected = [-10, 30, -2, -20];
    expect(matched.map((p) => p.referenceSec)).toEqual(
      taps.slice(0, 4).map((t) => expect.closeTo(t, 3)),
    );
    matched.forEach((p, i) =>
      expect(Math.abs(p.errorMs! - expected[i]!)).toBeLessThanOrEqual(TOL_MS),
    );
    const missing = pairs.filter((p) => p.kind === 'unmatched-reference');
    expect(missing.map((p) => p.referenceSec)).toEqual([
      expect.closeTo(4.5, 3),
    ]);
    const extra = pairs.filter((p) => p.kind === 'unmatched-sound');
    expect(extra.map((p) => p.soundSec)).toEqual([expect.closeTo(5.6, 3)]);
    for (const p of [...missing, ...extra]) expect(p.errorMs).toBeNull();
  });

  it('a residual the template cannot explain is ambiguous, never a near-zero match', () => {
    // The recorded sound differs from the calibration template (an extra 4.5 kHz partial), so its residual
    // crosses the tap threshold at the sound attack although no tap was made there.
    const partial = new Float32Array(320);
    for (let i = 0; i < partial.length; i++)
      partial[i] = 0.5 * Math.sin(2 * Math.PI * 4500 * (i / SR)) * Math.exp(-i / 80);
    const rec = wav({ sounds: [at(2)], extra: [{ atSec: at(2), clip: partial }] });
    const { references, pairs } = analyse(rec);
    expect(references).toHaveLength(1);
    expect(references[0]!.ambiguous).toBe(true);
    expect(pairs.map((p) => p.kind)).toEqual(['ambiguous', 'ambiguous']);
    for (const p of pairs) expect(p.errorMs).toBeNull();
  });

  it('without a tap-only calibration clip, a tap inside a sound window is ambiguous; an isolated tap still matches', () => {
    const taps = [at(1), at(3)];
    const sounds = [at(0.995), at(3.04)]; // first tap inside its sound, second before it
    const { references, pairs } = analyse(wav({ taps, sounds }), false);
    expect(references.map((r) => r.ambiguous)).toEqual([true, undefined]);
    expect(pairs.filter((p) => p.kind === 'ambiguous')).toHaveLength(2);
    const matched = pairs.filter((p) => p.kind === 'matched');
    expect(matched).toHaveLength(1);
    expect(Math.abs(matched[0]!.errorMs! - 40)).toBeLessThanOrEqual(TOL_MS);
  });

  it('overlapping taps and sounds (closer than TAP_MIN_IOI_MS) give ambiguous rows with null errors, not a value', () => {
    const taps = [at(2), at(2.08)];
    const sounds = [at(2.02), at(2.1)];
    const { sounds: found, references, pairs } = analyse(wav({ taps, sounds }));
    expect(references).toHaveLength(1); // the second tap is inside the first tap's refractory time
    expect(found).toHaveLength(1); // the two sounds fold into one onset ...
    expect(found[0]!.ambiguous).toBe(true); // ... which is flagged, so it is never paired as a clean +100 ms
    expect(pairs.map((p) => p.kind)).toEqual(['ambiguous', 'ambiguous']);
    for (const p of pairs) expect(p.errorMs).toBeNull();
  });
});
