# Airchestra — Requirements traceability matrix (RTM)

**Candidate planning baseline, 2026-12-24.** The [PRD §4](../PRD.md#4-user-stories-and-acceptance-criteria) contains 18 original US identifiers. This matrix indexes all 33 bullet items in their existing order (including US-17's reference-only bullet and US-2's research bullet). `US-n/bk` means the kth bullet under that existing story; it is a locator, not a new requirement/work item ID. If PRD criteria are revised through Prince, update locators and links in the same approved change. Refer to the story, exact criterion and the approved revision, not just ordinal.

**Status of all rows: planned / NOT RUN.** Mapped means a case is identified, not passed. Some existing PRD-to-gate references only demonstrate part of the outcome: these are explicitly partial. Supplementary cases E are recommended test evidence, not extra mandatory lane gates. Candidate R3-01 records the decision to review these gaps before changing any gate. Source authority remains PRD for outcomes, TASKS done-when and AGENTS rule 7 for lane PR gates, TECH_SPEC for thresholds and methods. Case definitions: [TEST_MATRIX](TEST_MATRIX.md); evidence/status rules: [TEST_PLAN](TEST_PLAN.md). Every case ID is a test scenario reference, not an issue number. GitHub issues/PRs own live work status.

## 1. User story coverage

| PRD bullet | Outcome (source wording, minus gate references) | Existing task/spec authority | Planned case IDs | Coverage notes |
|---|---|---|---|---|
| US-1/b1 | Each pad or string sounds the note its geometry says, with no click or pop, for every enabled instrument. | L2 done-when; L1 fixtures; L6.4 | T-L1-02, T-L1-05, T-L1-06, T-L1-07, T-L2-01, T-L2-02, T-L6-02 | Mapped; require applicable instrument evidence, not just visual lights. |
| US-1/b2 | A movement slower than the speed floor, or outside a pad's `x` range, makes no sound; a hand held still makes no sound. | L1 day 10; L1.2; §14.2 | T-L1-01, T-L1-02, T-L1-03 | Mapped. |
| US-1/b3 | Hitting harder is louder and brighter than hitting softly. | L2 done-when; L2.5 | T-L2-01, T-L2-02 | Mapped; velocity-layer/curve evidence + audible dev check. |
| US-2/b1 | On the recorded strike takes the sound is scheduled within `STRIKE_PREDICT_TOL_MS` of the labelled contact, both at the rate the camera recorded and at `FALLBACK_FPS`. | L1 day 10; FIXTURES §3 | T-L1-02 | Mapped; fixture label, not actual heard time. |
| US-2/b2 | A hand that stops short of the surface does not leave a note hanging. | L1 day 10; L2 done-when CR4 | T-L1-03, T-L2-04 | Mapped; after onset ghost may already have sounded. |
| US-2/b3 | The report uses direct signed and absolute onset measurements against external reference data; fixture timing alone does not establish acoustic delay or competitor performance. | PLAN §5; TASKS L7.2–3, days 23–26 | T-L7-02, T-L7-04, T-L7-05 | Research: matched independent audio runs, no improvement guarantee. |
| US-3/b1 | The picker offers exactly the enabled instruments, and choosing one loads its sounds while the song keeps playing. | L6 mouse-flow gate; L2.6; L6.1 | T-L6-01, T-L6-02, T-L2-05, T-INT-01 | Partial direct gate: picker/switch continuity requires supplemental E case. |
| US-3/b2 | An instrument whose samples fail is unavailable with a Retry action; ready instruments and the project remain usable. | L2 & L6 done-when; R1-03 | T-L2-05, T-L6-05 | Mapped. |
| US-4/b1 | Each of guitar, sitar and theremin appears in the picker only once its own recorded take gives the expected notes, bends and, for the theremin, volume. | L1 day 16; L2/L6 checks; PLAN §5 | T-L1-05, T-L1-06, T-L1-07, T-L2-02, T-L6-10, T-INT-02 | Mapped per instrument, mirror, staged enablement. |
| US-4/b2 | Bends recorded into a loop play back with the note. | L3 done-when recorder/BPM; L3.3–4 | T-L3-01, T-L3-02 | Partial: rescale not proof of emitted playback bend; supplemental E. |
| US-5/b1 | Every enabled instrument is playable from the keyboard, with the same note numbers. | L6 mouse-flow gate; L6.4 | T-L6-01, T-L6-02, T-INT-02 | Partial: one smoke path not every instrument; E and per-instrument checks. |
| US-5/b2 | With the camera refused, keyboard mode opens, granted microphone features remain enabled, and camera video export is hidden. | L0 startup; L6 refusal gate | T-L0-03, T-L0-04, T-L6-03 | Mapped. |
| US-6/b1 | A recorded 4-bar beat still lines up after five minutes of looping. | L3 five-minute done-when | T-L3-06 | Mapped; actual transport evidence. |
| US-6/b2 | Notes land where they were played: the stored loop position round-trips. | L3 recorder timing gate | T-L3-01 | Mapped. |
| US-7/b1 | Recording again on an armed track adds to it instead of replacing it, and one pass is one undo. | L3 recorder timing gate; L3.3 | T-L3-01, T-L3-02 | Partial: round-trip timing alone does not verify overdub/undo; E. |
| US-7/b2 | Muting a track takes it out of what I hear, its volume slider changes its level, and a track I renamed keeps that name. | L3/L6 P6 done-when | T-L3-07, T-L6-07, T-L6-08 | Mapped; track rename ≠ project rename R2-01. |
| US-8/b1 | Pulling quantize up snaps notes toward the grid; pulling it back to zero gives exactly what was played. | L3 quantize maths gate | T-L3-01 | Mapped. |
| US-9/b1 | Changing tempo keeps every note in the same musical place, and the loop keeps playing from where it was. | L3 BPM rescale and round-trip; §14.2 | T-L3-01, T-L3-03 | Mapped; reanchor and note/bend/duration math. |
| US-9/b2 | Changing key or scale changes what keys, guitar and sitar sound, and what a hum snaps to, with no reload. | L4 hum gate; L1.3; L6.2 | T-L4-03, T-L1-08, T-L6-10 | Partial: static hum fixture not live key/scale change; E. |
| US-10/b1 | A hummed scale comes back as that scale's notes on the chosen instrument's track. | L4 hum gate; L6.3 | T-L4-03, T-L6-02 | Partial: output notes fixture not insertion onto selected track; E. |
| US-11/b1 | Mouth kick, snare and hat become the mapped drumkit or tabla notes, on the grid. | L4 beatbox gate; L6.3 | T-L4-04, T-L6-02 | Mapped fixture output; addNotes wiring supported; optional cut step 3 only. |
| US-12/b1 | A corrected take sits within `PITCH_CENTS_TOL` of the scale notes, and the raw take is still there if I prefer it. | L4 sweep gate; L3 round-trip; L6.3 | T-L4-05, T-L3-03, T-L6-02 | Mapped numerical sweep with raw storage; no broad claim of vocal quality; fallback subject to cut order. |
| US-12/b2 | Correction never replaces the original: `rawClip` stays on the track. | L3 round-trip; L4.6 | T-L4-05, T-L3-03 | Mapped raw preservation. |
| US-13/b1 | With no route configured or reachable, the panel is absent; with demo data it labels the suggestions demo. | L4/L5/L6 done-when; PRIVACY §2 | T-L4-06, T-L5-01, T-L5-03, T-L6-04, T-SEC-01 | Mapped conditional demo/absent route; live only if authorized/claimed; first cut. |
| US-14/b1 | Exporting writes a WAV file the browser downloads, containing the unmuted tracks for the chosen number of loops. | L6 smoke; L3.7; §7.3/7.5 | T-L6-01, T-L3-08 | Partial: filename/size is not content or chosen loop count; E verifies decoded output. |
| US-15/b1 | The downloaded WebM plays in Chrome with my hands on screen and the song's audio, and it is one loop long, not a second more. | L3 video gate P1; §7.4 | T-L3-09, T-L3-10 | Mapped; only when camera/codec available, approved optional cut step 4. |
| US-16/b1 | Closing the tab and reopening the page restores the last project with its tracks, takes and settings. | L3 round-trip; L6 actual IDB reload | T-L3-03, T-L6-07 | Mapped. |
| US-16/b2 | When storage is unavailable or full, keep the current project in memory, show the correct status and allow export; do not silently overwrite stored data. | L3/L6 recovery gates; §10/13 | T-L3-04, T-L3-05, T-L6-06 | Mapped; prior persisted data and export. |
| US-17/b1 | The first screen explains device permissions and optional content transfer. Start playing requests supported devices independently only after selection; choosing keyboard instead requests neither. | L0 startup; L6 keyboard-only; PRIVACY §5 | T-L0-03, T-L0-04, T-L6-03, T-L6-09, T-SEC-01 | Mapped device behavior; exact copy and privacy review supplement. |
| US-17/b2 | Reference to PRIVACY §5 exact words and R1-01 startup entry point. | PRIVACY §5; DECISIONS R1-01 | T-L6-09, T-L0-03 | Reference bullet, not separate product acceptance gate. |
| US-18/b1 | Camera denied: with granted mic, keyboard play, record/loop, audio export and voice work; video export is hidden. | L0 independent requests; L6 camera-refused | T-L0-03, T-L6-03 | Mapped. |
| US-18/b2 | Mic denied: granted camera and gesture play remain usable; capture/lyrics panels show the reason; existing content can be played and exported. | L0 independence; L4 empty stream; L6 mic-refused | T-L0-03, T-L4-01, T-L6-03 | Mapped. |
| US-18/b3 | Both denied or deliberately keyboard-only: keyboard play, record, loop and WAV export remain usable, with no automatic re-prompt; explicit keyboard mode makes no media request. | L0 startup; L6 both/keyboard cases | T-L0-03, T-L0-04, T-L6-03 | Mapped. |

## 2. Edge-case cross-reference

These are the 12 cases in PRD §5; some are explicitly ungated or conditional. Do not treat diagnostic checks as lane gates.

| Existing PRD edge case | Relevant case IDs | Scope |
|---|---|---|
| Camera refused/missing | T-L0-03, T-L6-03 | Existing refusal/fallback gates |
| Microphone refused/missing | T-L0-03, T-L4-01, T-L6-03 | Existing refusal/empty stream gates |
| Both denied or keyboard-only | T-L0-03, T-L6-03 | Separate both refusal and deliberate keyboard choice |
| Camera below FALLBACK_FPS | T-L1-02, T-INT-04, T-DIAG-01 | Fixture rate gate; physical warning diagnostic |
| One hand | T-L1-05, T-L1-06, T-L1-07, T-INT-04 | Family fixtures plus physical observation |
| Left-handed player | T-L1-05, T-L1-06, T-L1-07, T-INT-02 | Mirrored fixtures + integration; tabla/drumkit/keys identity |
| Dark room | T-INT-04, T-DIAG-01 | Ungated observation; lit fixture jitter not proof in dark |
| Hand leaves mid-note | T-L1-03, T-L1-07, T-INT-04 | Idle/theremin reset after contract loss |
| Tab hidden mid-song | T-INT-04 | Ungated manual observation |
| Bluetooth output | T-INT-04, T-DIAG-04 | Warning only against actual output value |
| Storage full/unavailable | T-L3-04, T-L6-06 | Required failure and recovery |
| Lyrics down | T-L6-04 | Panel hidden; optional route conditional |

## 3. Success metrics traceability

PRD §7's measures below refer to named values/definitions in TECH_SPEC §12 (not new thresholds). All values **NOT MEASURED** until valid external or runtime evidence is recorded. Some are software fixture tolerances, not physical measurements. When implemented, benchmark/report metrics and software diagnostic values must remain distinguishable.

| PRD metric family | Case IDs | Evidence type |
|---|---|---|
| ONSET_ERR, ABS_ONSET_ERR, unmatched and ambiguous observations | T-L7-02, T-L7-04, T-L7-05 | Synthetic logic check plus separate independent direct on/off recordings; continuous theremin excluded from discrete stats |
| LAT_TAP_TO_HEARD | T-L1-04 | Actual day-4 external recording and mode/time-source metadata |
| GHOST_RATE, MISSED_RATE, CLAMP_SHARE | T-L1-03, T-L7-01, T-L7-04 | Diagnostic event logs, not external missed gesture count |
| BUDGET_TRACK_MS, MISSED_FRAMES / MISSED_FRAMES_MAX, BUDGET_ENGINE_MS, BUDGET_OVERLAY_MS | T-DIAG-01 | Runtime budgets; record actual hardware & FPS |
| BUDGET_COLD_START_S, BUDGET_WARM_START_S | T-DIAG-02 | Measured cold/warm start in device mode |
| SAMPLE_LOAD_S | T-L2-05 | Per-instrument actual load test |
| BUNDLE_INITIAL_KB_GZ, DECODED_SAMPLES_MAX_MB | T-DIAG-02 | Actual build and cache metrics |
| BUDGET_EXPORT_RTF | T-DIAG-03 | Actual render + encode time |
| STRIKE_PREDICT_TOL_MS | T-L1-02 | Fixture scheduled time vs label, not acoustic timing |
| PITCH_CENTS_TOL, BEATBOX_ONSET_TOL_MS, HUM_ONSET_TOL_MS | T-L4-05, T-L4-04, T-L4-03 | Synthetic/approved voice fixture results; hum onset reported not gated |
| BUDGET_HUM_RTF, BUDGET_PSOLA_RTF | T-DIAG-03 | Actual warm inference/worker timing |

No user study is planned in PRD; no invented perception score, universal competitor claim, or user-study result.

## 4. Coverage gaps requiring maintainer review

A direct mapped check may still require a real case instance, not just a stub. The partial rows are explicit rather than overstating traceability:

- US-3/b1 and US-5/b1: verify picker matches enabled set, per-instrument keyboard mappings and continued playback when switching (T-L6-02).
- US-4/b2 and US-7/b1: show recorded bends re-emitted with a note, overdub/undo, event source/cancel handling rather than only timing round-trip (T-L3-02).
- US-9/b2 and US-10/b1: verify live key/scale changes in layout plus selected-track insertion (T-L1-08, T-L6-02).
- US-14/b1: inspect actual offline audio contents and chosen loops, not only file type/size (T-L3-08).
- US-17/b1 and UX/transfer status: exact copy/safe controls and dummy content-free/intentional transfer evidence (T-L6-09, T-SEC-01), in addition to existing required startup tests.

These are supplemental evidence cases; R3-01 is a candidate request to strengthen named formal gates only if Prince decides. No gate or user story was edited. R2-01 existing-project rename still requires a decision: PRD inventory lists a screen action with no contracted API. It is not an additional user story and must not be assigned to L3/L6 until authorized. Track rename is already gated. See [DECISIONS](../DECISIONS.md#priority-0-round-2-onboarding-and-design-2026-12-24).

## 5. Keeping the matrix truthful

Author or reviewer uses case IDs in PR evidence and real issue references. When a PRD outcome changes, Prince records decision, updates the affected source and mappings, and tells lanes. Review every partial or unmapped item at sign-off. Report counts of mapped bullets separately from passed tests; no percentage of implementation can be inferred from documentation coverage. Integration evidence and final acceptance are reviewed on a specific candidate revision ([ACCEPTANCE](ACCEPTANCE.md)).
