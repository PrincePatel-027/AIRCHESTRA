# Airchestra: report skeleton (L7 draft)

Every section below is a placeholder. Nothing here is a result. Fill each section from real PRs, real commands and real measurements; write NOT AVAILABLE or NOT MEASURED where evidence does not exist. Keep four kinds of statement apart: **planned**, **implemented**, **directly measured** and **estimated**. Never invent citations: verify each against [related-work.md](related-work.md) or its source first.

| #   | Section                             | Source                                                     | Status                            |
| --- | ----------------------------------- | ---------------------------------------------------------- | --------------------------------- |
| 1   | Abstract                            | written last from sections 5 to 8                          | NOT WRITTEN                       |
| 2   | Problem and scope                   | [PRD](../PRD.md), [PLAN](../PLAN.md)                       | NOT WRITTEN                       |
| 3   | Related work                        | [related-work.md](related-work.md); verify every citation  | NOT WRITTEN                       |
| 4   | Architecture                        | [TECH_SPEC](../TECH_SPEC.md), [CONTRACTS](../CONTRACTS.md) | NOT WRITTEN                       |
| 5   | Method: predictive scheduling       | TECH_SPEC A6.3, A6.4                                       | NOT WRITTEN                       |
| 6   | Method: latency measurement         | [latency-method.md](latency-method.md)                     | DRAFT, hardware UNVERIFIED        |
| 7   | Results                             | `docs/report/data/` (FIXTURES A6)                          | NOT AVAILABLE (no device run yet) |
| 8   | Limitations and threats to validity | actual runs                                                | NOT AVAILABLE                     |
| 9   | Contribution statement              | [devlog.md](devlog.md) from merged PRs                     | IN PROGRESS (devlog)              |
| 10  | Verification evidence               | [quality/](../quality/) test matrix with real results      | NOT RUN                           |

## Results tables (empty by design)

Per strike instrument and per arm (prediction on, prediction off), same session, alternated order:

| Instrument | Arm | Attempted     | Matched | Unmatched ref | Unmatched sound | Ambiguous | Signed mean (ms) | p95 abs error (ms) |
| ---------- | --- | ------------- | ------- | ------------- | --------------- | --------- | ---------------- | ------------------ |
| tabla      | on  | NOT AVAILABLE |         |               |                 |           |                  |                    |
| tabla      | off | NOT AVAILABLE |         |               |                 |           |                  |                    |
| drumkit    | on  | NOT AVAILABLE |         |               |                 |           |                  |                    |
| drumkit    | off | NOT AVAILABLE |         |               |                 |           |                  |                    |
| keys       | on  | NOT AVAILABLE |         |               |                 |           |                  |                    |
| keys       | off | NOT AVAILABLE |         |               |                 |           |                  |                    |

Guitar and sitar acoustic timing: NOT MEASURED unless a validated synchronised A/V reference exists. Theremin: continuous checks only, no strike metrics.

Predictor diagnostics (from `hit:log`, not external timing): ghost rate, missed-prediction rate, clamp share: NOT AVAILABLE.

## Day-4 spike constants

`PREDICT_HORIZON_MS` and `FRAME_LAG_MS` in `src/contracts/constants.ts` are placeholders until Prince commits the measured values. This report must quote the committed values, not the placeholders.
