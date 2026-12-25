# Airchestra latency method (L7 draft)

**Status: DRAFT, UNVERIFIED on hardware.** This file restates [TECH_SPEC A14.4](../TECH_SPEC.md), [A12.2 and A12.8](../TECH_SPEC.md) and [FIXTURES A6](../FIXTURES.md) for the bench. If it disagrees with them, they win; report the difference to Prince. The hardware setup (section 3) is not verified: the day-4 spike has not been run. No measured value appears in this file.

## 1. What is measured

| Quantity                                       | Meaning                                                                                                | Source of truth        |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------ | ---------------------- |
| `ONSET_ERR` (ms)                               | audible onset minus independent reference onset, per matched event. Negative = early, positive = late. | independent recording  |
| `ABS_ONSET_ERR` (ms)                           | absolute value of `ONSET_ERR`. Its p95 (nearest rank) is the primary comparison number.                | independent recording  |
| `GHOST_RATE`, `MISSED_RATE`, `CLAMP_SHARE` (%) | predictor diagnostics from `hit:log`. They describe the predictor, not external timing.                | app log                |
| `COUNTERFACTUAL_ONSET_EST` (ms)                | optional estimate for the arm that was not played. Separate column, never pooled with direct data.     | app log + direct error |

App timestamps (`hit:log`, `vision:stats`) are never used as acoustic ground truth.

## 2. Procedure per audible run

1. Detect audible onsets in the independent WAV by normalised cross-correlation with a calibrated sound template (`XCORR_MIN`, peaks at least `TAP_MIN_IOI_MS` apart, parabolic refinement, template anchor at the actual acoustic onset). Implemented in `bench/analyse.ts` (`detectOnsets`).
2. Detect independent reference onsets (physical taps) with the high-pass transient detector (`TAP_HP_HZ`, `TAP_THRESHOLD`, `TAP_MIN_IOI_MS`). **NOT IMPLEMENTED in the skeleton.** It needs the real calibration clips. Until then, references are an input to `pairEvents`. Where a sound overlaps a tap, the plan is least-squares subtraction of the aligned template and inspection of the residual, never masking the sound interval. Unresolvable cases are marked ambiguous.
3. Associate without direction bias (`pairEvents`): a pair is a candidate if `|sound - reference| <= PAIR_MAX_MS`. A pair is accepted only when both sides have exactly one candidate. Anything with several candidates, and any reference flagged ambiguous, is reported as ambiguous. Pairing is by time, never by CSV row index.
4. `error_ms = 1000 * (sound - reference)`. Missing and ambiguous items have a null error, never zero.
5. Report signed mean/median/range, early and late counts, absolute mean/p50/p95/max, and attempted / matched / unmatched / ambiguous counts (`summariseArm`).

## 3. Setup (NOT VERIFIED)

Strike instruments (tabla, drumkit, keys) are tested one at a time with isolated hits. The camera strike line is aligned with a physical tap reference. An external microphone sits about equidistant from tap and speaker (FIXTURES A4 geometry). Reference-only and speaker-only calibration clips are recorded in the same setup and their hashes kept. Isolated trials are separated by more than twice `PAIR_MAX_MS` and by the sample tail.

| Item                              | Value         |
| --------------------------------- | ------------- |
| Laptop, OS, browser and version   | NOT AVAILABLE |
| Camera and frame rate             | NOT AVAILABLE |
| Output device, microphone         | NOT AVAILABLE |
| Tested commit SHA                 | NOT AVAILABLE |
| Measured acoustic path difference | NOT AVAILABLE |
| Calibration clip hashes           | NOT AVAILABLE |

## 4. Direct A/B comparison

Prediction on and off are separate audible runs in matched sessions, with alternated or counterbalanced order. Commit, browser, camera, output device, instrument, task, tempo and analysis settings stay constant; deviations are recorded. Planned minimum is `BENCH_REFERENCES_MIN` (100) attempted valid references per discrete instrument across both conditions. Improvement is a research result, not a required outcome. Matching rules are never tuned to favour prediction. Low or unequal matched coverage limits any improvement claim.

## 5. Other families

- **Guitar / sitar:** crossing-to-heard timing only with a validated, externally synchronised A/V reference whose crossing labels are independent of app timestamps. Otherwise acoustic timing is NOT MEASURED and fixture results are reported.
- **Theremin:** no predictor, no `hit:log`, no strike metrics. Continuous pitch and volume and hand-loss checks only. Any continuous step latency is NOT MEASURED unless separately validated.

## 6. Analyser validation

`bench/analyse.test.ts` uses a seeded synthetic fixture with known early, late and near-zero delays, one missing sound, one extra sound and an ambiguous cluster. Clean pairs must recover the signed delay within `ANALYSER_SYNTH_TOL_MS` (0.5 ms). This validates software logic, not laptop latency. Cases not yet covered: overlapping tap and sound with template subtraction (needs step 2), and cross-correlation under clipped or distorted recordings.

## 7. Data files

Per FIXTURES A6, results go in `docs/report/data/` as `bench-<instrument>-<browser>-<yyyymmdd>-<session>-<mode>-<run>` with `.csv`, `.wav`, `.result.csv`, `.meta.json` and `.labels.json`. A WAV over 20 MB stays outside git; the result CSV records its SHA-256. Runs are never overwritten and unmatched data is never deleted. `bench/` does not yet write `.result.csv`, `.meta.json` or `.labels.json`; that is follow-up work.
