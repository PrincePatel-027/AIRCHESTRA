# Airchestra — Acceptance and final sign-off

**Candidate procedure and blank evidence record, 2026-12-24.** Maintainer: Prince. This document is not an accepted release or certificate. No application was supplied; every check below is unchecked, all actual test results NOT RUN, signatory and release unset. No user study or academic mark implied. Use a copy of this record in the actual release/issue record on the exact tested revision; retain prior failed/deferred candidate records. Prince alone consolidates; lanes submit evidence using the existing PR/hand-off.

Authority: [PLAN](../PLAN.md) §5 for required and optional scope, [TASKS](../TASKS.md) done-when and integration checkpoints, [AGENTS](../../AGENTS.md) rule 7, [PRD](../PRD.md) user outcomes, [TECH_SPEC](../TECH_SPEC.md) parameters and methods, [CONTRACTS](../CONTRACTS.md)/[INSTRUMENTS](../INSTRUMENTS.md) API/geometry. [TRACEABILITY](TRACEABILITY.md) and [TEST_MATRIX](TEST_MATRIX.md) organize checks without redefining gates; [TEST_PLAN](TEST_PLAN.md) defines status and evidence, [SECURITY](SECURITY.md) and [RELEASE](RELEASE.md) guide candidate review. R3-03 is proposed process, not a new lane PR gate.

## 1. Candidate identity (fill actual values only)

| Field | Record |
|---|---|
| Candidate software version/tag if any | NOT CREATED |
| Repository / branch / tested commit SHA | NOT AVAILABLE |
| Build/lock/artifact digest and build-time public config | NOT RUN |
| CI integrated smoke run/step, deploy ID/URL and verified audience | NOT RUN |
| Current schema / compatibility / enabled instrument list | UNVERIFIED |
| Optional Worker revision, absent/demo/live config, actual origin review | UNVERIFIED |
| Approved candidate R1/R2/R3 decisions, actual scope/cut references | PENDING MAINTAINER REVIEW |
| Actual QA environment (OS, browser versions, camera/mic/output, actual rate, fixture revisions) | NOT RUN |
| Actual test record/PR/issue links | NOT AVAILABLE |
| Human reviewer/maintainer date/time | NOT SIGNED |

Do not place API keys, private project names, vocal/audio transcripts, participant names or raw camera imagery in this record. Use sanitized links and authorized access. A proposed version or document archive date is not a software version; refer to RELEASE.

## 2. Evidence summary by lane

For each row enter tested SHA/config, actual result, evidence link, unresolved issue and real reviewer. Existing gate authority in TASKS, not copied metric values here. Read TEST_MATRIX for case selection; all current result cells deliberately NOT RUN.

| Lane | Existing gate focus / checkpoint | Candidate result |
|---|---|---|
| L0 | L0 done-when: clock/instrument tests, startup mode and independence, main build/unit and manual device check | NOT RUN |
| L1 | Day-10 strike/ghost/idle timing fixtures and day-16 each instrument/mirror tests; day-4 spike and recorded constants decision | NOT RUN |
| L2 | Real/dev keyboard and offline render, cancel behaviour, sample loading and failure/retry, asset provenance | NOT RUN |
| L3 | Transport/recorder/quantize/rescale, storage round-trip/migration/recovery, drift, mixer, WebM if retained; supporting WAV/content proof | NOT RUN |
| L4 | Hum/beatbox/correction fixtures, empty stream, lyrics demo and content-free health, conditional scope | NOT RUN |
| L5 | Optional no-key demo and conditional live-key check, route/CORS/size/rate evidence if retained | NOT RUN |
| L6 | Mouse flow and smoke, permissions, sample status, storage UI and actual IndexedDB reload, mixer and optional demo/absence | NOT RUN |
| L7 | CSV/analyser/summary, method/report skeleton, direct research runs at later checkpoint; limitations | NOT RUN |

Universal build/unit gate and L6 E2E: T-ALL-01 / T-L6-01. Preview deploy evidence T-ALL-02; it is not equivalent to final acceptance. Existing allowed skip/fallback (TECH_SPEC §14.2) must be documented precisely; skipped mandatory evidence without approved fallback cannot be called passed.

## 3. Required six-instrument sign-off

Prince checks each actual instrument against relevant L1/L2/L6 integration and existing PLAN final scope. For day 10, also check real recording/loop with L3; after day 16 retest initial three and full flow. Marking an item enabled is not proof. Use actual instrument-specific tested revision, environment, expected and actual, relevant source gates, evidence and outstanding real issues.

| Instrument | Planned cases (in addition to shared gates) | Enabled on candidate? | Integrated result / evidence |
|---|---|---|---|
| Tabla | T-L1-02/03, T-L2-01/02/05, T-L6-02, T-INT-01 | UNVERIFIED | NOT RUN |
| Drumkit | T-L1-02/03, T-L2-01/02/05, T-L6-02, T-INT-01 | UNVERIFIED | NOT RUN |
| Keys | T-L1-02/03, T-L2-01/02/05, T-L6-02, T-INT-01 | UNVERIFIED | NOT RUN |
| Guitar | T-L1-05, T-L2-01/02/05, T-L6-02/10, T-INT-02 | UNVERIFIED | NOT RUN |
| Sitar | T-L1-06, T-L2-01/02/05, T-L6-02/10, T-INT-02 | UNVERIFIED | NOT RUN |
| Theremin | T-L1-07, T-L2-02, T-L6-02/10, T-INT-02 | UNVERIFIED | NOT RUN |

Sample file loading cases apply only to sample-backed instruments; theremin is continuous/synth with no samples, no discrete prediction or hit metrics. Explicitly record this condition, not falsely passed sample/strike test. All six required; none may be cut. R1 initial flags are scaffold candidates, not evidence.

## 4. User acceptance walkthrough (actual integrated candidate)

Run with an authorized test project, supported desktop browser and permitted media/samples; real physical checks and separate device-refusal/keyboard context. Human review confirms what was seen/heard; automation verifies specified behavior, not replacing human evidence of real audio or device. Every group has a link to exact criterion in [TRACEABILITY](TRACEABILITY.md#1-user-story-coverage); record case IDs/actual evidence in PR/issue/release instead of checking a box without proof.

| Scenario | Story coverage | What reviewer must observe |
|---|---|---|
| Read consent, choose devices; separately choose keyboard and refuse each independently | US-17, US-18, US-5 | Exact copy, explicit selection, no premature prompt, available independent features, no camera-dependent video without camera |
| Play all six verified instruments and keyboard/mouse fallback, switch while looping | US-1, US-2, US-3, US-4, US-5 | Correct notes/lights/family/mirror, honest ghost behavior, sample-failure retry, no lost project. Acoustic evaluation separately (US-2 research). |
| Arm, record, overdub/undo, quantize, mix, rename track and change tempo/key/scale | US-6, US-7, US-8, US-9 | Stable loop/transport and reversible quantize; audible mix, data survives; note/bend playback, expected live parameter effects |
| Voice capture | US-10, US-11, US-12 | Representative permitted fixture/actual take to selected compatible track, correction and raw take preserved; approved optional scope/fallback applies |
| Optional lyrics | US-13 | No configured route/unreachable panel absent; when retained show explicit selected request and demo/live status; no automatic transfer |
| Save and reopen actual browser project; inject storage failure separately | US-16 | Restore notes/settings/clips; current project/export and prior record preserved on failure |
| WAV export and authorized camera video where retained | US-14, US-15 | Download and listen/inspect contents, correct cycles and contracted tail for WAV; video contains camera+mix and timing per gate. No camera video export. |
| Recovery and design review | PRD §5; DESIGN | Appropriate available mode and meaningful status, screen focus/theme/labels, actual conditions and limitations disclosed |

No uncontrolled recordings, real-user private data, or external protected music; fixture/licence boundaries still apply. If case was stubbed or synthetic, mark evidence accordingly; for each unverified material outcome create/locate actual issue and decide next step. Partial gate-to-criterion mappings are documented in TRACEABILITY; candidate E cases help confirm actual behavior, not a new mandatory lane PR gate. This walkthrough is suggested human sign-off evidence, not a proposed added lane PR gate.

## 5. Optional scope and pending decisions

Keep PLAN §5 cut order; decision record below is blank, not permission to cut. Record actual approved decision, retained/fallback/removed, changed UI/tests/report and corresponding result. Untested feature is neither automatically cut nor passed.

| Optional item (in PLAN order) | Candidate decision / evidence |
|---|---|
| Lyrics cleanup | PENDING / no cut approved here |
| Pitch correction fallback (plain snap-to-note) | PENDING / no fallback cut approved here |
| Beatbox-to-drums | PENDING / no cut approved here |
| Video export | PENDING / no cut approved here |

Existing-project rename R2-01 pending resolution before affected L3/L6 task. Track rename is already contracted. R3-01 traceability supporting tests, R3-02 hardening and R3-03 release procedure are candidate review items. Do not create an API or mandatory test requirement silently. Record actual approval/change reference and owner for each.

## 6. Research and reporting acceptance

- [ ] Day-4 external spike result and actual per-browser time source/conditions; Prince's recorded constant updates (no placeholders claimed as measured).
- [ ] L7 actual method report authored from verified hardware, fixture labels/calibration and independent recording setup; no synthetic output called real audio.
- [ ] Direct matched prediction-on/off strike results for primary browser with signed/absolute metrics, attempted/matched/unmatched/ambiguous counts and mode ordering. Report per instrument, p95 absolute primary metric, diagnostics separate from external error; do not infer competitor performance.
- [ ] Guitar/sitar independent synchronized external timing only when valid or NOT MEASURED with reason; theremin continuous pitch/volume and hand-loss checks, no discrete prediction benchmark.
- [ ] Uncertainty, negative results and limitations in report; no claim of improvement if not demonstrated. Prediction kept on/off per PLAN. Do not invent user-study results.
- [ ] Actual contributions (human/AI) and verified/UNVERIFIED references from devlog and related work; privacy/licence of evidence checked.

Research tests and real bench separate from passed unit/CI tests. If planned research cannot be completed, record incomplete/unmeasured evidence and limitation; no fabricated claim. Final declaration requires actual required functional gates; PLAN does not require a favorable research result.

## 7. Release decision and accountability

Review these existing requirements/candidate release considerations on actual candidate; checkboxes blank until evidence. They organize review, do not introduce a new lane PR gate.

- [ ] Exact candidate SHA/build/config and deployment/target/audience verified.
- [ ] All existing required TASKS gates and applicable retained optional gates proven; no missing scope silently hidden, all six enabled/verified.
- [ ] L6 and same-build integrated main smoke evidence present for any CI deployment; physical device and fallback checks separate; main preview not conflated with final.
- [ ] User-outcome coverage including partial verification mapped; R2-01 and any contract change decision recorded, material gaps resolved or explicitly incomplete.
- [ ] Storage restore/non-destructive failure and local/export/permission flow evidence, privacy/asset licence review; actual security findings resolved or affected release blocked. Proposed hardening status explicit; no claim of certified security or unverified CSP.
- [ ] Bench and report evidence truthful, no unverified success or fabricated contributions; known limitations included.
- [ ] Current issues reviewed, required failure or material unauthorized exposure/data-loss risk not waived; optional scope approved via PLAN only.
- [ ] Compatible known-good recovery target and data-safety limitations documented if deploy exists; no assumption rollback restores local records.
- [ ] Actual release notes, changelog/devlog and associated evidence links updated after real decision.

**Decision (blank):** PENDING — ACCEPT FINAL / CONTINUE DEVELOPMENT PREVIEW (only if eligible) / BLOCK / DEFER.  
**Reason and remaining work:** NOT RECORDED.  
**Prince (maintainer), date/time:** NOT SIGNED.  
**Actual tester(s)/reviewer(s), role and evidence:** NOT AVAILABLE.  
**Exact accepted SHA/artifact/deployment/tag:** NOT AVAILABLE.  
**Follow-up owner, issue reference, target milestone:** NOT AVAILABLE.

If a required outcome or mandatory gate is missing, the final release remains incomplete regardless of demo deadline. Document partial progress transparently; never sign on behalf of Prince or substitute an AI self-review. Final accepted result requires a new actual sign-off on the applicable revision if config, scope or implementation changes. No test or approval in this blank record has been performed.
