# Airchestra — Test case matrix

**Candidate plan, 2026-12-24.** All cases are planned **NOT RUN**; no implementation/testing evidence was supplied. The IDs below identify test cases only, not work items, requirements, GitHub issues or new PR gates. Owners are TASKS lanes (shared/integration = Prince coordinates with relevant owners; diagnostic L0/L1/L2/L3/L4/L6/L7 as appropriate; security Prince coordinates with affected lanes). Read [TEST_PLAN](TEST_PLAN.md) for status, evidence and classes: G = existing gate/checkpoint, S = existing spec detail, E = supplemental evidence, D = diagnostic, P = proposed security/process check awaiting approval. All thresholds and implementations stay in [TASKS](../TASKS.md), [TECH_SPEC](../TECH_SPEC.md), [CONTRACTS](../CONTRACTS.md), [INSTRUMENTS](../INSTRUMENTS.md), [FIXTURES](../FIXTURES.md) and [PRIVACY](../PRIVACY.md).

Each case is a scenario group: run its distinct configurations separately with dated evidence (e.g. devices and per instrument). If a scope or test condition is cut, cite the approved PLAN decision. Matrix rows guide selection; their expected results do not supersede source. Trace user criteria via [TRACEABILITY](TRACEABILITY.md), operational state via actual issue/PR and [HANDOFF](../HANDOFF.md), final review via [ACCEPTANCE](ACCEPTANCE.md).

## Shared and integration

| Case ID | Class | Existing authority / candidate | Setup and action | Expected observation / evidence |
|---|---|---|---|---|
| T-ALL-01 | G | AGENTS 7; TASKS applicable done-when | On actual clean assigned branch after approved L0, use locked dependencies; run npm run build and npm test once each; L6 also its E2E. Record failures and tested SHA. | Commands pass for ordinary lane PR; no missing/skipped required gate called PASS. Record output; L5 server typecheck where applicable. |
| T-ALL-02 | S | TECH_SPEC §16 | Review integrated CI with missing suite, failing check, failing smoke and successful main push in safe controlled CI/staging only. | L6 PR missing suite fails; pre-L6 main reports no deploy, failed check/smoke never deploys; same smoke-tested dist on main only, documented run/deployment identity. No secrets in PRs. |
| T-INT-01 | G | PLAN §5; TASKS day 10 | With integrated app, granted camera, real sound and tracking, individually play tabla, drumkit, keys; record and loop with prediction on, switch instruments. | All three pass L1/L2/L3/L6 end-to-end; pending failures open blockers; no synthetic substitute. Record enabled flags and actual evidence. |
| T-INT-02 | G | PLAN §5; TASKS day 16 | Individually exercise guitar, sitar and theremin, including mirror mode, real audio and keyboard/mouse where applicable. Exercise initial three again after integration. | Each enables only after own L1/L2/L6 checks; all six remain final mandatory; document affected regression and flag changes by Prince. |
| T-INT-03 | G | PLAN §5; TASKS days 17–22 | In integrated app with all required instruments and approved retained features, follow full user journey with both device mode and keyboard fallback; review issue state. | Working required flow and retained optional features, no hidden scope cut or readiness claim from partial preview. Link case evidence and approved decisions. |
| T-INT-04 | D | PRD §5; TECH_SPEC §11/13 | On physical browser, test one hand, dark/slow camera, leaving frame, hidden tab, BT latency warning with matching measured condition; restore normal settings. | As specified: default chord/open string, theremin loss and held volume, degraded status/keyboard, pause vision not loop, reported warning only if condition met. Record actual behavior, not guaranteed hardware. |

## L0 Foundation

| Case ID | Class | Existing authority / candidate | Setup and action | Expected observation / evidence |
|---|---|---|---|---|
| T-L0-01 | G | L0.1–L0.3; §14.2/§2 | Scaffold with pinned toolchain; Vitest clock normal/zero timestamp, instrument scale degrees/ties/mirror identity; first build with lazy imports. | Clock/geometry tests and build/unit gate pass; no extra live clock; log unresolved version/asset/dependency issues. |
| T-L0-02 | S | L0.3; TECH_SPEC §14.2 | Use isolated event bus subscribers, one throws, unsubscribe and ordering; test per DEV behavior. | Other handlers still called; unsubscribe correct; error surfaces as specified. |
| T-L0-03 | G | L0.4–L0.5; R1-01 | Inject media request spies and granted/refused streams. Cover before choice, keyboard, camera refused, mic refused, both refused, unknown supported permission and permitted device path. | Zero requests before either choice and on keyboard; independent device calls; refusal no automatic retry; other device usable; no mic stream safe; log the mock assertions. |
| T-L0-04 | G | L0 done-when; §11 | In fresh desktop Chrome/Brave site permission context, read first-run copy, choose device mode and allow supported devices; separate fresh context choose keyboard. | Real browser prompts only after device choice, video if granted; keyboard mode no prompt; log device/browser outcome. No claims from fake flags. |
| T-L0-05 | S | L0.6–L0.7; §4/§15–17 | Check self-host model/WASM paths, copy script, licences, build/preview headers and lock; verify actual GitHub settings if initialized. | Expected assets available same origin, no token in repo, rules/templates activated only with verified permissions; unresolved §18 items explicit. |

## L1 Vision and prediction

| Case ID | Class | Existing authority / candidate | Setup and action | Expected observation / evidence |
|---|---|---|---|---|
| T-L1-01 | S | L1.0, L1.1–4; §6/§14.2 | Pure tests for frame time choice/nonincreasing rejection, smoothing formula/reset, crossing boundaries/floor/re-arm/speed, predictor exact trajectory and no crossing/horizon cases. | Correct contracts, mirrored frame timing, velocity, no double latency subtraction, no out-of-window notes. |
| T-L1-02 | G | L1 day-10 done-when; FIXTURES §2–3 | Replay strike-tabla, strike-drumkit, strike-keys and labels incl boundary/re-arm, recorded rate and decimated fallback when available. | Correct events/note per label, predicted time within STRIKE_PREDICT_TOL_MS. Label/excluded counts and actual rates; no acoustic proof. |
| T-L1-03 | G | L1 day-10 done-when; L1.4 | Replay ghost approaches/control strikes plus idle/handedness fixture; distinguish confirmed and predicted. | Predicted ghosts emit cancel, no idle events, control strikes correctly handled; IDs/times logged. Attack audibility assessed by L2 separately. |
| T-L1-04 | G | L1.0b; TASKS day 4; §5/§14.4 | Record reference taps and spike click in Chrome/Brave with timestamps and external audio, analyser synthetic tests. | Signed LAT_TAP_TO_HEARD, actual time source/FPS, paired/unmatched counts and proposed PREDICT_HORIZON_MS/FRAME_LAG_MS values for Prince; not final on/off benchmark. |
| T-L1-05 | G | L1.7/10; day-16 per-item | Replay guitar labelled up/down strums, chord selection and mirrored replay. | Notes in crossing order and expected voicing; both directions and mirror same outcomes. Record labelled cases. |
| T-L1-06 | G | L1.8/10; day-16 per-item | Replay sitar plucks at labelled positions, open string, meend and mirrored replay. | Correct note events, bend values within BEND_TOL_ST and mirror matches. |
| T-L1-07 | G | L1.9/10; day-16 per-item | Replay theremin entry/sweep/loss/exit, volume and mirrored replay. | Correct on/off and bend/volume within BEND_TOL_ST/VOLUME_TOL; no strike prediction/log; hand loss safe. |
| T-L1-08 | E | L1.3/5; PRD US-9 b2 | Switch existing key and scale through transport:state while playing layouts, inspect mapped note names/events for keys, guitar, sitar. Compare prediction flag on/off detector events. | Key/scale applies without reload (input/output evidence); same detector, smoothing thresholds across prediction modes. Supplement current hum-oriented gate. |

## L2 Sound

| Case ID | Class | Existing authority / candidate | Setup and action | Expected observation / evidence |
|---|---|---|---|---|
| T-L2-01 | S | L2.1/4/5/7; §9.2/§14.2 | Check same supplied context/live vs offline, one-shot/bend/gain/layer choices; assets test against instrument definitions, approved manifest, format, length, onset and size. | Context identity, velocity curves; every enabled sample expected exists and conforms, future instrument reported; source/licence recorded; no implicit extra clock. |
| T-L2-02 | G | L2 done-when; L2.4–5 | Standalone src/sound/dev.html, play every applicable instrument with keyboard and compare exact note map, soft/hard events and sound. | Audibly correct/no click or pop; logs indicate expected layer/filter/gain; record per instrument, pending unavailable as blocker. |
| T-L2-03 | G | L2 done-when; §7.2 | Standalone offline render two bars via createInstruments on supplied OfflineAudioContext; test actual render and playback. | Render works and sounds as specified, record runtime path (Tone or plain fallback) and actual evidence. |
| T-L2-04 | G | L2 done-when; L2.3 | In authorized offline test render, cancel at/before scheduled onset; separately cancel later. Use waveform/onset inspection. | Pre/onset cancel no sound; later fade to silence over GHOST_FADE_MS with no click; do not claim late attack was never heard. |
| T-L2-05 | G | L2.6; L2 done-when | On Prince connection cache disabled measure loading→ready per instrument; inject one failed fetch/decode, play another ready set, remove failure and reselect. | SAMPLE_LOAD_S per set, error then loading/ready, evicted rejected promises and independent playback preserved. |

## L3 Studio and export

| Case ID | Class | Existing authority / candidate | Setup and action | Expected observation / evidence |
|---|---|---|---|---|
| T-L3-01 | G | L3.1–L3.5; L3 done-when; §14.2 | Unit round-trip context to loop and back, wrap/playback windows, quantize strengths, BPM rescale incl duration and bends; reanchor loopStart. | Stored time math, quantize from recordedOffset, restore exact raw at zero, same loop position on tempo change. |
| T-L3-02 | E | L3.2–L3.4; PRD US-4/7 | Arm a track; record controlled live events incl note:off, note:cancel/bend, unarmed/loop events; record second pass and undo; inspect emitted loop bend. | Only permitted live note source/instrument recorded; cancels dropped, two passes accumulate; one undo removes last take, bends re-emitted with note. Supplements recorder timing gate. |
| T-L3-03 | G | L3.6; L3 done-when; §10 | In-memory idb-keyval mock save/list/load/delete, last-opened status, raw and corrected clips, track name/mute/gain and prior schema migration. | Round-trip all contents, mirror default and last-opened, non-destructive migration; test actual IndexedDB separately at L6. |
| T-L3-04 | G | L3 done-when; §10/13 | Separately inject IDB open failure, quota write failure; verify active project and export; restore prior saved record without wiping. | Memory/quota status, active project remains usable, previous persisted content unchanged; record state and export assertions. |
| T-L3-05 | S | L3.6; §10/13 | Inject incompatible/migration-error record and one unavailable sample on load with other ready sets. | Original record retained, new project opens on migration failure; sample failure does not delete restored project or stop other instruments. |
| T-L3-06 | G | L3 done-when; L3.1/4 | Record four-bar beat on real integrated transport, compare against Transport position over stated five-minute check. | No drift as TASKS defines; log actual timeline comparison, configuration, not an invented tolerance. |
| T-L3-07 | G | L3 done-when (P6) | While looping known tracks mute/unmute, adjust volume and rename; inspect emitted events and project round-trip. | Mute stops within PLAYBACK_WINDOW_S, unmute returns, next note:on gain matches, mute/volume/name persist. |
| T-L3-08 | E | L3.7; §7.3/7.5; PRD US-14 | Offline render known allowed deterministic test input including muted and unmuted tracks, chosen loops and contracted tail; inspect WAV header/channel/rate/duration and decoded evidence; inject render fallback. | WAV matches §7.3/7.5, only unmuted content, chosen cycles plus specified tail, fallback or explicit failure. Byte size alone insufficient; L6 browser download separately. |
| T-L3-09 | G | L3.8; L3 done-when (P1); §7.4 | With permitted real camera canvas and mix, exportVideo(1), independently play/timestamp in Chrome; check both video and audio. | WebM plays camera+overlay and mixed audio, duration within a TARGET_FPS frame of one loop; note any missing duration header. |
| T-L3-10 | S | §7.4/13; L3.8 | Stub unsupported codec/no camera and MediaRecorder error; request only available exports and inspect app state after failure. | Video absent or rejects as specified; discard partial failure, restore metronome, WAV and project remain available. |

## L4 Voice

| Case ID | Class | Existing authority / candidate | Setup and action | Expected observation / evidence |
|---|---|---|---|---|
| T-L4-01 | G | L4.1–2; L4 done-when | Call createVoice with empty stream; inspect absence of mic nodes and attempt capture with controlled transport. | No mic input graph, level zero and capture rejects safely. |
| T-L4-02 | S | L4.2; §8.1/14.2 | Mock timing/take windows, render lead, cancel, second call, changed loop/tempo, WAV/resampler/gate tests. | One loop next start; cancel/reject and no incorrect clip on change; WAV/resampling/gate matching spec, mic latency caveat. |
| T-L4-03 | G | L4.3; L4 done-when; FIXTURES §5 | Run approved labelled hum C-major fixture against Basic Pitch; separately fallback. | Expected snapped notes, mark fallback basic; report HUM_ONSET_TOL_MS (not gate); actual skip reason and required dev page fallback if §14.2 applies. |
| T-L4-04 | G | L4.4; L4 done-when; FIXTURES §5 | Use approved labelled beatbox loop and assert classes/offsets on mapped targets. | Expected kick/snare/hat mapping and BEATBOX_ONSET_TOL_MS per fixture, quantize and raw offsets distinct. Optional cut only by Prince. |
| T-L4-05 | G | L4.5–6; L4 done-when | Synthetic sweep against target scale and correction method; inspect returned new clip. | Within PITCH_CENTS_TOL, raw not mutated; report actual method/fallback if approved. L3 stores both; do not present synthetic accuracy as human singing quality. |
| T-L4-06 | G | L4.7; L4 done-when; PRIVACY §2 | Spy on network with absent URL, configured health, user-triggered selected take and mock both upstream demo flags individually. | No call without URL; health sends no media/text; no implicit upload before action; demo OR preserved. Use dummy content only. |

## L5 Optional lyrics server

| Case ID | Class | Existing authority / candidate | Setup and action | Expected observation / evidence |
|---|---|---|---|---|
| T-L5-01 | G | L5 done-when; §9.7 | With no key, run wrangler dev; call health and two content routes with approved dummy input, upstream spy. | Bundled valid responses, demo:true, no upstream. User action still necessary for requests; document actual server revision. |
| T-L5-02 | S | L5.2; §14.2/9.7 | Node handler tests allowed/denied origins and preflight, oversized WAV/transcript and mocked rate-limit refusal; oversized or rate-refused requests never reach upstream. | Configured CORS only; 413 size and 429 rate outcomes as specified; no logs/audio/text/key. Origin check not authentication. |
| T-L5-03 | G | L5 conditional live gate | Only if live readiness claimed after SECURITY review and Prince approval: authorized local key via secret and approved non-private pasted line to lyrics route. | Live suggestions from actual route, sanitized status/shape; if no key or not authorized, live UNVERIFIED, do not conflate demo with live. |

## L6 UI

| Case ID | Class | Existing authority / candidate | Setup and action | Expected observation / evidence |
|---|---|---|---|---|
| T-L6-01 | G | L6 full flow and smoke; §14.5 | Stub vision/voice, mouse through studio; actual Chromium E2E: add/arm tabla, record prescribed keyboard hits, stop/play, assert timeline and WAV download. | Full mouse flow, smoke asserts note count and file name/size per spec. Fake capture not real device or audio-content proof. |
| T-L6-02 | E | L6.1–4; PRD US-3/5/10 | With stub interfaces, enumerate enabled picker and key/mouse mapping, select instrument during looping, inject representative Voice results to destination. | Exact enabled list (no unavailable instrument), expected keys/note names/time source/off and no repeat, switch preserves project/playback; addNotes destination and raw clip mapping. |
| T-L6-03 | G | L6 camera/mic/both/keyboard done-when; §11/13 | Run separately stubbed camera refusal (granted mic), mic refusal (granted camera), both, explicit keyboard-only; play/record/loop/export existing content. | Camera refusal hides WebM but voice available; mic refusal disables voice/lyrics with reason but gesture works; both/keyboard audio usable; no prompts in explicit keyboard by L0. |
| T-L6-04 | G | L6 lyrics done-when; L6.3 | Mock separate unset URL, health unreachable, configured demo flag from either response, and present route; compare before/after user action. | Unavailable panel absent, configured demo suggestions labelled demo; no spontaneous content request. No live key in CI. |
| T-L6-05 | G | L6 sample state done-when; L6.6 | Inject sound:status loading→error; select another ready instrument, retry failed selection then ready. | Failing instrument disabled with Retry, event reselect and state transition, other tracks/interface use continues. |
| T-L6-06 | G | L6 storage done-when; L6.6 | Inject getter at mount and storage bus statuses memory/quota; check message and export affordance. Separate migration case per §13. | Initial status not missed, visible plain recovery copy, export still available. Original record unchanged (L3 separately). |
| T-L6-07 | G | L6 real IDB reload gate | Use clean browser context, actual IndexedDB app; create representative note/track settings and approved fixture clip; reload same context. | Actual persisted values restored including clip/track name and export remains functional. A mock map alone cannot pass. |
| T-L6-08 | G | L6 mixer done-when; P6 | In integration, mute/unmute and change volume with audible output and updated lane; rename, reload. | UI and heard change, restored track name; L3 event/round-trip tests referenced. |
| T-L6-09 | E | L6.7; PRIVACY §5; DESIGN | Inspect exact first-run and storage copy, keyboard alternative, permissions status; six layouts in both themes, focus, text inputs, narrow reflow, screen reader labels where available. | Copy matches file, control labels usable, no misleading measurements/secret or clipped critical controls; design review screenshot sanitized; no mobile support claim. |
| T-L6-10 | S | L6.2/5; §9.5/14.2 | Mock typed hand frames, note events, mirrorInstrument and stats. Exercise overlay transform, no double flip, computed names, hide debug without flag. | Geometry source matches L1; correct canvas/video guard; actual stats or unavailable, no invented values. |

## L7 Bench and report

| Case ID | Class | Existing authority / candidate | Setup and action | Expected observation / evidence |
|---|---|---|---|---|
| T-L7-01 | G | L7.1; L7 done-when | CSV writer against L1 stub with valid discrete logs and vision stats; continuous theremin example. | Required timing columns and mode, both latency fields separate, no strike hit metrics for theremin. |
| T-L7-02 | G | L7.2; §14.4; L7 done-when | Run deterministic synthetic analyser cases early, late, near-zero, extra/missing and ambiguous, overlap/cross-correlation; test summary math. | Clean matches within ANALYSER_SYNTH_TOL_MS, signed/abs summaries, null unmatched/ambiguous; no imputed zero, estimated columns separate. |
| T-L7-03 | G | L7.2/6; L7 done-when | Inspect authored latency-method with verified actual hardware setup and report skeleton at date in TASKS; review artifacts and source verification. | Method and skeleton exist, no invented data or citations. Later final report distinguishes planned/direct/estimated and actual authorship; until setup/data exist NOT RUN. |
| T-L7-04 | G | PLAN §5; TASKS days 23–26; §12.2/14.4; FIXTURES §6 | Primary-browser direct matched independent prediction-on/off strike runs for three strike instruments; balanced mode order/settings, calibration, reference count, record per-run matching. | Per arm signed ONSET_ERR, p95 ABS_ONSET_ERR, attempted/matched/unmatched/ambiguous and diagnostic ghost/missed/clamp; improvement is research result, not required success; no counterfactual substituting an arm. |
| T-L7-05 | G | TASKS L7.3; days 23–26 | Validate independent synchronized A/V crossing reference for guitar/sitar and separate continuous theremin controls, hand loss, pitch and volume; retain approved fixture evidence. | Acoustic results for guitar/sitar only if method valid; otherwise NOT MEASURED with reason; theremin continuous metrics, no fabricated onset/strike arm. |

## Diagnostic and compatibility

| Case ID | Class | Existing authority / candidate | Setup and action | Expected observation / evidence |
|---|---|---|---|---|
| T-DIAG-01 | D | TECH_SPEC §12.3; PRD §7 | Measure tracking/engine/overlay time and missed frames on full UI at actual camera rate; jitter on lit still fixture. | Report BUDGET_TRACK_MS, BUDGET_ENGINE_MS, BUDGET_OVERLAY_MS, MISSED_FRAMES/MAX, JITTER_MAX with hardware/settings; no invented passing measurements. |
| T-DIAG-02 | D | §12.3–12.4; PRD §7 | Measure cold/warm start in permitted device mode, build gzip entry JS/CSS and decoded cache size, sample set limits. | Report BUDGET_COLD_START_S, BUDGET_WARM_START_S, BUNDLE_INITIAL_KB_GZ, DECODED_SAMPLES_MAX_MB; sample loading gate separately T-L2-05. |
| T-DIAG-03 | D | §12.3; §11; PRD §7 | Measure hum warm inference, pitch-correction worker, four-loop render+encode under stated methods on target hardware. | BUDGET_HUM_RTF, BUDGET_PSOLA_RTF, BUDGET_EXPORT_RTF with mode/sample/clip length; report limitations and regression. |
| T-DIAG-04 | D | §11/18; FIXTURES §4 | Controlled Chrome/Brave comparison of clock step, WebGL jitter, offline sample reads and worklet test, WebM duration and captureTime; record exact browser settings. | Document actual platform differences or UNVERIFIED, no forced browser security weakening; use Chrome primary unless spike warrants comparison. |

## Security review and proposed hardening

| Case ID | Class | Existing authority / candidate | Setup and action | Expected observation / evidence |
|---|---|---|---|---|
| T-SEC-01 | E | PRIVACY §1–5; §9.4/9.7/§17 | Dedicated fresh test context inspect request destinations, methods and presence only of dummy content before start, during local play/capture, and deliberate Lyrics help (both demo/live mock). | No implicit camera/hand/project/media/text upload; configured health content-free; selected take/transcript only after action; no route means none. Sanitize traces. |
| T-SEC-02 | P | SECURITY controls and R3-02 | In local/staging only, submit harmless special characters as track/project names and mock transcript/suggestion responses; inspect DOM and download name. | Displayed as text, no unexpected HTML execution, safe local filename. Candidate check, not an API change. |
| T-SEC-03 | P | SECURITY controls and R3-02; §9.7 | Locally inject malformed or oversized request shapes, unsupported WAV/language, missing/unapproved Origin, unexpected methods and mock upstream errors. | Reject inappropriate requests without calling upstream or storing/logging content, generic errors; size/rate gates T-L5-02 remain existing. Exact new rejection policy pending approval. |
| T-SEC-04 | P | SECURITY controls and R3-02; §17–18 | Check deployed headers and proposed CSP in local/staging using report-only/local diagnostics first; verify GPU/CPU, WASM, TF.js, Worker/worklet, export, optional connect-src with exact configured origin. | Existing headers correct; no new CSP enforced until functionality and restrictions verified. No external violation reporting configured. Document UNVERIFIED if incompatible. |
| T-SEC-05 | E | AGENTS 8/9; §4/17; SAMPLES/FIXTURES | Inspect actual diff/lock/dependency advisories, asset origin/licence/hash, workflow secrets/config and built dist for unintended credentials; no live requests needed. | No secret artifacts or unapproved content; known findings triaged; verify least-privilege deploy identity and separate Worker secret. Never print a secret in evidence. |
| T-SEC-06 | P | SECURITY controls and R3-02; §10/13 | Use clean dedicated profile and benign corrupted/malformed stored records, unreasonable numeric fields and controlled failures; verify delete only named record. | No execution or silent erase/overwrite; reject unsafe state non-destructively; preserve known good data and recovery/export. New validation tests require approval. |
| T-SEC-07 | P | SECURITY incident response; RELEASE rollback | Tabletop with made-up incident and no real credential: isolate optional service, identify affected revision, decide rollback compatibility and sanitized private notification. | Prince has documented safe containment/handoff, no accidental real deployment or user data wipe; no live incident claimed. |

## Record results

Use the evidence fragment in [TEST_PLAN](TEST_PLAN.md#5-evidence-statuses-and-reporting) inside actual PR/issue, not in this baseline. Do not mark rows PASS because documentation exists. For scope under candidate R3 decisions, see [DECISIONS](../DECISIONS.md#priority-2-quality-security-and-release-planning-2026-12-24).
