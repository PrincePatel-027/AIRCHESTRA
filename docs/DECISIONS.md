# Decisions on the plan review

The original review dispositions below are historical. Later dated decisions supersede affected wording; PLAN, CONTRACTS, TASKS and TECH_SPEC define the current candidate specification.

One entry per finding in `docs/review/plan-review.md`; every finding number 1-46 appears exactly once below. 28 are applied, 18 are handed to later documents, none is rejected. Where the change differs from the review's suggested fix, the entry says how and why. Contract change requests raised by later documents are resolved at the end (CR1-CR7).

## Applied

**1. Latency compensated twice.** CONTRACTS.md "Time" and `clock.ts` comments: `perfToAudio` returns heard time, and `outputLatency()` is for display and the bench only, never subtracted. PLAN.md §3 step 3 no longer subtracts output latency. TASKS.md L1.4; AGENTS.md rule 4.

**2. `perfToAudio` before audio starts.** CONTRACTS.md `clock.ts`: guard on `performanceTime > 0` (and both fields defined), fallback `ctx.currentTime + (perfMs - performance.now()) / 1000`, plus a required `clock.test.ts` zero-timestamp case. TASKS.md L0.3.

**3. 50 ms horizon against a longer pipeline.** As ruled. CONTRACTS.md `constants.ts`: `PREDICT_HORIZON_MS` is a placeholder (120) whose comment says the day-4 spike replaces it with the measured p95 tap-to-heard latency, rounded up to 5 ms; `TARGET_FPS` 60 with `FALLBACK_FPS` 30. TASKS.md L1.0b defines the spike; PLAN.md §3 and §5. The review asked writer C to define the measurement; the spike task now defines it.

**4. History window in frames.** As ruled. `PREDICT_HISTORY_FRAMES` is replaced by `PREDICT_HISTORY_MS` = 100 (CONTRACTS.md), tuned by L1 inside 80-120 against the strike fixtures, which tests run at the recorded rate and decimated to 30 fps (TASKS.md L1.4). The justification against fixtures is L1's job rather than writer C's.

**5. Tone.js on the app's AudioContext.** CONTRACTS.md "main.ts wiring order" step 1 and its closing rule; TASKS.md L0.5 and L2.1; AGENTS.md rule 4; PLAN.md "One clock rule". The live path never creates a Tone context; an offline rack may wrap the OfflineAudioContext it is handed in `Tone.OfflineContext`, which builds no second clock for live audio.

**6. Offline export cannot reuse the live graph.** CONTRACTS.md `api.ts`: `InstrumentRack` and `CreateInstruments = (ctx: BaseAudioContext) => Promise<InstrumentRack>`. L3 cannot import `src/sound/`, so `main.ts` hands `createInstruments` and the live rack to `createStudio`; `startSound` now returns the live rack. TASKS.md L2.1-L2.2 and L3.7 (render in `Tone.Offline`, falling back to a plain OfflineAudioContext; WAV encoding is L3's own).

**7. Voice cannot learn key or scale.** CONTRACTS.md: the `transport:state` payload is now `TransportState` with `key`, `scale`, `timeSig`, `loopBars`, `loopStart` and `loopDuration`, and the bus table lists voice as a consumer. Chose `transport:state` over `project:changed` because voice also needs the loop timing to start takes on bar 1, and `Project` carries audio Blobs voice has no use for.

**8. Camera frames lack a capture timestamp.** CONTRACTS.md "Frame timestamps": the tracker runs from `requestVideoFrameCallback` and uses `captureTime` when present, else `presentationTime`, minus `FRAME_LAG_MS[field]` measured on day 4; `HandFrame.timeSource` records the field. PLAN.md "One clock rule"; TASKS.md L1.0 and L1.0b. Differs from the review: `expectedDisplayTime` is not used, because it is when the frame is expected on screen, later than capture, so it would add latency rather than remove it. Whether Chromium fills `captureTime` for a camera stays unverified; the spike records it.

**9. `z` is not 0-1.** CONTRACTS.md `Landmark` comment: `x` and `y` are 0-1 in the mirrored image, `z` is MediaPipe's wrist-origin relative depth, not 0-1, and never part of a strike test. INSTRUMENTS.md §1 defines the crossing test in the image plane; TASKS.md L1.2.

**13. `outputLatency + baseLatency` can double-count.** Sum kept. CONTRACTS.md `clock.ts` comment; TASKS.md L7.1 logs `ctx.outputLatency` and `ctx.baseLatency` as separate CSV columns.

**14. `NoteEvent.time` meant two things.** CONTRACTS.md: `Seconds` (context time) and `LoopSeconds` (loop time); new `TrackNote` (`offset`, `recordedOffset`) and `VocalClip`; `Track.notes` is `TrackNote[]`. Loop time is produced by `recorder.ts` and by voice takes (which start on a loop start) and read back only by `playback.ts` and the export. AGENTS.md rule 4 names both domains. Differs from the review: it said "convert only in playback.ts", but the recorder must convert in the other direction, so both studio files are named.

**15. The drum note map existed nowhere.** `docs/INSTRUMENTS.md` created with geometry, General MIDI drumkit numbers, tabla numbers and sample file names. CONTRACTS.md adds `src/contracts/instruments.ts` as its transcription, so L1, L2 and L6 import one data file (L6 could not import L1's `layouts.ts` under AGENTS rule 3).

**16. `api.ts` had no author.** CONTRACTS.md now holds the literal TypeScript of `src/contracts/api.ts`: `InstrumentRack`, `CreateInstruments`, `Studio` (with `setExportCanvas`) and `Voice`. The module entry table is updated: `startSound` returns the rack, and `createStudio`, `createVoice`, `mountUI` and `startBench` take what they need. TASKS.md L0.3 copies it.

**17. Circular fixture dependency.** TASKS.md L1.0: the tracker and landmark recorder are L1's first PR (days 3-4), and Prince records the five fixtures with it on day 4. L7.5 keeps only extra takes.

**18. L2 exported latency across a lane boundary.** TASKS.md: L2.7 deleted. Differs from the review: no bus event replaces it, because `clock.ts` already exports `outputLatency(ctx)` and the UI (which now has `ctx`) and the bench call it directly. Sample loading state moves to a new `sound:status` bus event instead of a `soundStatus` export the UI could not import.

**19. Video export needs L6's canvas.** CONTRACTS.md `Studio.setExportCanvas(canvas)`; TASKS.md L6.2 calls it from `mountUI`, and L3.8 records from it.

**20. `public/samples/` had two owners.** TASKS.md table: L2 owns `public/samples/**`, `LICENSES.md` included; L7.4 hands files to L2. AGENTS.md rule 9; INSTRUMENTS.md §6.

**21. Lane ownership unresolved.** As ruled. TASKS.md table and the paragraph under it: Prince owns L0, L5 and every review and merge; agent accounts 1-5 take L1, L2, L3, L4 and L6; L7 goes to the teammate with Prince as backup. Nothing on the critical path waits for L7: fixtures and the spike moved to L1 and Prince.

**23. Scale names with no intervals.** INSTRUMENTS.md §3: interval table for major, minor, bhairav, yaman and kafi, one sentence owning the 12-TET simplification, and the `degreeToMidi` / `snapToScale` helpers.

**24. `ControlChange` overlapped `PitchBend`.** CONTRACTS.md: `ControlChange.param` is `'volume' | 'filter'`; pitch goes through `PitchBend` only.

**25. Playwright outside the gate.** TASKS.md L0.1 adds the `test:e2e` script and L6's done-when names it; AGENTS.md rule 7 makes it L6-only; PLAN.md §4.

**32. `docs/INSTRUMENTS.md` missing.** Created (see 15). It also carries the beatbox class map (§5) and the sample file format (§6).

**39. Six instruments in one month.** As ruled, replacing the review's "three core, three stretch" fix: all six stay. tabla, drumkit and keys work end to end by day 10; guitar, sitar and theremin by day 16; each ships on its own through `ENABLED_INSTRUMENTS` (CONTRACTS.md `constants.ts`). PLAN.md §1, §5, §6; TASKS.md L1.7-L1.9, L2.4 and the checkpoints; INSTRUMENTS.md gives each instrument's day.

**40. Cut order.** As ruled. PLAN.md §5: lyric cleanup, then pitch correction drops to plain snap-to-note resampling with no formant work, then beatbox, then video export; hit prediction is never cut. TASKS.md L4.6 names the fallback.

**41. Measurement too late to set a constant.** As ruled. TASKS.md L1.0b (day-4 latency spike) and the dates table; PLAN.md §5 day 4; both measured constants live in one place in `constants.ts`.

**42. No buffer for the report.** TASKS.md L7.6: report skeleton by day 5, filled continuously from PR descriptions; dates table; PLAN.md §5 day 5.

**43. The prediction result was self-reported.** As ruled. PLAN.md §3 metrics and TASKS.md L7.2: the primary ground truth is one audio recording containing the acoustic tap and the synthesised sound, cross-correlated against the exact sample that played; phone slow-motion is secondary. CONTRACTS.md `HitLog` is labelled self-reported. INSTRUMENTS.md §6 requires samples trimmed so the attack starts within 1 ms.

**44. Prediction off must be a fair baseline.** PLAN.md §3; TASKS.md L1.5 (`?predict=0` changes only when `note:on` is scheduled) and L7.3 (both arms from one session). CONTRACTS.md `HitLog` gains `predict` and `reactiveTime`, so every hit carries both arms' start times.

## Rejected

None.

## Handed to later docs

The three-round writing plan is not in the repo, so these target file names are assumed: `docs/PRD.md` (writer A), `docs/design/DESIGN.md`, `docs/design/tokens.css` and `docs/design/mockup-studio.html` (writer B), `docs/TECH_SPEC.md` (writer C). Rename them if the plan uses others.

**10. Basic Pitch's own tfjs 3.x and missing model files.** Target: `docs/TECH_SPEC.md` (dependency pins, model hosting and licence). When settled, the L0.2 install line and the L0 asset list in TASKS.md change in Round 2. Today's L0.2 installs no tfjs directly, so only basic-pitch's tfjs 3.x would be installed; a second copy appears only if tfjs 4 is added.

**11. Brave fingerprinting defences.** Target: `docs/TECH_SPEC.md` (browser support) and `docs/report/latency-method.md`. The review's fix also asks for an L7 day-3 task and a PLAN line naming the browser the numbers come from; those were not applied because finding 11 was outside the list for this pass. The day-4 spike already runs in both Chrome and Brave (TASKS.md L1.0b).

**12. MediaPipe WASM and model hosting.** Target: `docs/TECH_SPEC.md` (self-hosted WASM and `.task` pinned to the installed version, CPU-delegate fallback, model size).

**22. Two sources of truth for acceptance.** Target: `docs/PRD.md`, through writer A's brief: PRD criteria are user-visible outcomes, the TASKS.md "done when" lines stay the only PR gate, and Round 2 traces every PRD criterion to one of them.

**26. Writer B needs writer A's screen list.** Target: the Round 1 briefs for `docs/PRD.md` and `docs/design/DESIGN.md`, seeded with the review's screen inventory before the round starts.

**27. Metrics and budgets written twice.** Target: `docs/TECH_SPEC.md` owns every number with a unit and `docs/PRD.md` cites its names. `PREDICT_HORIZON_MS` and `FRAME_LAG_MS` are now measured values in `constants.ts`, so both documents cite them rather than restate them.

**28. Writers restating PLAN.** Target: every Round 1 brief (`docs/PRD.md`, `docs/design/DESIGN.md`, `docs/TECH_SPEC.md`): link to PLAN.md sections for scope, cut order, schedule and risks.

**29. Premises a writer cannot fix.** Target: every Round 1 document opens with a "Contract change requests" section; each request is resolved in this file under a new heading when it arrives.

**30. Round 2 is one agent doing six jobs.** Target: `README.md` and the L0-L7 lane prompts (Round 2b). This pass covered 2a's scope (the four frozen files, `api.ts`, this file) plus `docs/INSTRUMENTS.md`; 2b should be written from this output.

**31. The optional mockup can swallow a day.** Target: `docs/design/mockup-studio.html`, made last, after `tokens.css` and `DESIGN.md`.

**33. No sample sourcing plan.** Target: `docs/SAMPLES.md`. INSTRUMENTS.md §4 and §6 list the exact files it must source.

**34. No fixture documentation.** Target: `docs/FIXTURES.md`. TASKS.md L1.0 already fixes the strike-fixture label (the crossing interpolated from the full recorded trajectory); the acoustic label belongs to the bench (L7.2).

**35. No privacy statement.** Target: `docs/PRIVACY.md`.

**36. No related work.** Target: `docs/report/related-work.md`.

**37. No dev log.** Target: `docs/report/devlog.md`.

**38. No troubleshooting guide.** Target: `docs/TROUBLESHOOTING.md`.

**45. No accuracy ceiling stated.** Target: `docs/report/related-work.md` (perception literature on noticeable timing error) and the results chapter of the report in `docs/report/`.

**46. Say who wrote the code.** Target: `docs/report/devlog.md` and the method chapter of the report in `docs/report/`.

## Changes not from the review

Writing the literal `api.ts` and bus table exposed places where two lanes would otherwise guess differently. Each is closed in CONTRACTS.md unless another file is named.

- **D1.** The UI emitted keyboard `note:on` with a context time but had no AudioContext: `mountUI` deps gain `ctx`, and keyboard notes use `perfToAudio(ctx, event.timeStamp)` (TASKS.md L6.4).
- **D2.** L6 could not reach L1's layouts or L2's `soundStatus` under AGENTS rule 3: geometry moved to `src/contracts/instruments.ts`, and two bus events were added, `sound:status` and `vision:stats`.
- **D3.** The recorder would have re-recorded loop playback: it records only `'gesture'` and `'keyboard'` notes of the armed track's instrument (TASKS.md L3.3).
- **D4.** Track volume: `NoteEvent.gain`, applied after the velocity curve, so turning a track down does not switch it to softer velocity layers.
- **D5.** Vocal clips need a loop position and the raw take kept: `VocalClip`, with `Track.clip` and `Track.rawClip` replacing `Track.audio`.
- **D6.** Sitar meend and theremin pitch would vanish from loops: `TrackNote.bends`, re-emitted by playback. Theremin volume stays live-only.
- **D7.** Quantize undo survives a reload: `TrackNote.recordedOffset` and `Track.quantize`.
- **D8.** Offsets in seconds break on a tempo change: `setBpm` rescales stored notes; vocal clips are not time-stretched.
- **D9.** MediaPipe labels handedness as if the image were mirrored: the tracker swaps the label so `'Right'` is the user's right hand; L1 confirms it with the first fixture.
- **D10.** The browser's echo cancellation, noise suppression and auto gain damage hums and beatbox transients: all three are off in the mic request (wiring step 2). Voice takes are shifted by the measured render lead (TASKS.md L4.2).
- **D11.** Voice was listed as a `note:on` emitter with no use for it: voice emits no note events, and hum and beatbox results reach tracks through `Studio.addNotes`.
- **D12.** Keys, guitar and sitar notes depend on key and scale: `degreeToMidi` and `snapToScale` live in `instruments.ts` so L1, L4 and L6 compute the same notes.
- **D13.** Types and constants the interfaces needed: `Key`, `Scale`, `PlayableInstrumentId`, `Project.timeSig`, `DEFAULT_LOOP_BARS`.
- **D14.** The latency spike and the L2 sound test page are standalone dev pages, not part of the build; they may create their own AudioContext (wiring order, closing rule; AGENTS.md rule 4).

## Contract change requests (from TECH_SPEC.md, accepted 2026-12-24)

Raised in the "Contract change requests" section of `docs/TECH_SPEC.md` (finding 29) and accepted by Prince on 2026-12-24. Each entry names the files and what changed.

**CR1. `HitLog` records when the predicted note really starts.** CONTRACTS.md `types.ts`: `HitLog` gains `predictedStart?: Seconds`, which is `max(predictedTime, ctx.currentTime when its note:on was emitted, or with ?predict=0 would have been)`. TASKS.md L1.4 lists it among the logged times; L7.3 derives the inaudible arm from `predictedStart` and `reactiveTime` instead of `predictedTime`. Why: a prediction nearer than the render lead is already in the past and starts at `ctx.currentTime`, so `predictedTime` is not when the predicted arm sounded.

**CR2. L6's first-run start screen; one refused device no longer disables the other.** CONTRACTS.md "Module entry points": `src/ui/index.ts` also exports `showStart(root: HTMLElement): Promise<void>`, and `mountUI`'s `deps` gain `media: { camera: boolean; mic: boolean }`. CONTRACTS.md "main.ts wiring order": step 1 awaits `showStart`, and its Start click creates the AudioContext; step 2 then requests camera and mic, separately if the combined request fails; step 3 needs a camera; step 4 starts vision only with a camera, gives `createVoice` an empty `MediaStream` without a microphone, and passes `media` to `mountUI`. TASKS.md: L0.4 (`showStart` stub), L0.5, L0 done-when, L6.7 (L6 owns the start screen) and L6 done-when (the smoke test clicks Start). Why: the first click came before `mountUI` existed, and one combined request fails as a whole when either device is refused.

**CR3. Re-arm for both crossing directions.** INSTRUMENTS.md §1: a point can cross a line from side S only after it has been at least 0.03 into side S since its last hit on that line. Strike is unchanged; strum and pluck no longer drop a stroke that follows one in the other direction.

**CR4. A testable ghost-cancel check for L2.** TASKS.md L2 done-when: "`note:cancel` within 40 ms is inaudible" is replaced by "a `note:cancel` whose `time` is at or before its note's start produces no sound, and a later one fades to silence over `GHOST_FADE_MS` with no click, both checked in the offline render". Why: a ghost is decided after its predicted time plus `GHOST_WINDOW_MS`, so a percussive attack has already been heard.

**CR5. Exact installs and asset ownership.** TASKS.md: the L0 row of the lane table now owns `.github/`, `scripts/`, `public/models/`, `public/mediapipe/` and `public/_headers`; L0.1 adds `"strict": true` and pins `typescript` to 6.0.3 (the template installs 7.x, outside `typescript-eslint`'s supported range); L0.2 installs with `--save-exact` at the versions in TECH_SPEC.md §2 and adds `@tensorflow/tfjs` (3.x); a new L0.6 sets up the assets of TECH_SPEC.md §4, and the old L0.6 (copy AGENTS.md, push `main`, create the branches) is now L0.7 so the assets land before the push. This settles the TASKS.md parts of findings 10 and 12.

**CR6. Keys send `note:off`.** INSTRUMENTS.md §4.3: a new keys hit sends `note:off` for that hand's previous keys note, at the new note's `time`.

**CR7. Sample voices instead of Tone's `Sampler`.** TASKS.md L2.4: keys, guitar and sitar are sample voices on native Web Audio nodes with per-voice pitch, gain and lowpass, the sitar bent per note by `note:bend`. PLAN.md §4 (Audio row) and the §3 architecture sketch no longer name the Sampler; INSTRUMENTS.md §4.3 says the sample voice fills the notes between files. Why: in `tone` 15.1.22 a `Sampler` voice's pitch is fixed when it starts and its sources are private, so a per-note `note:bend` and the per-hit lowpass of TASKS L2.5 have nothing to act on.

## PRD change requests (from docs/PRD.md, accepted 2026-12-24)

Raised as CCR-P1 to CCR-P6 in the "Contract change requests" section of `docs/PRD.md`, which wrote user-visible outcomes it could not trace to any "done when" line (finding 22 keeps those lines the only PR gate, and finding 29 says each request is resolved here). All six accepted by Prince on 2026-12-24, with the text he supplied. Each entry names the files and what changed.

**P1. Video export has a gate.** TASKS.md L3 done-when adds: `exportVideo(1)` returns a WebM that plays in Chrome with both the camera-and-overlay picture and the mixed audio, whose duration matches one loop cycle within one frame at `TARGET_FPS`, played and timed by hand and reported in the PR. Why: video export is built (L3.8), panelled (L6.3) and fourth in the cut order, but no done-when line mentioned it, and L6's smoke test downloads a `.wav` only, so a silent or pictureless WebM passed every gate in the repo.

**P2. The lyrics feature has a user-visible gate.** TASKS.md L5 done-when adds the demo-mode answer (`demo: true` with the bundled suggestions) and one real call with `GROQ_API_KEY` set returning suggestions for a pasted line; L6 done-when adds the panel showing demo-labelled suggestions when the route is in demo mode and being absent with no `VITE_LYRICS_API_URL`; L6.3 now says the panel labels a `demo: true` response. Why: L5's gate covered the two routes and L4's covered hum, beatbox and correction, so nothing covered the only part of the feature a user or an examiner sees.

**P3. The refused-device paths are tested.** TASKS.md L6 done-when adds two tests with `media` stubbed: a refused camera (keyboard mode plays, records, loops and exports audio end to end, voice panels still enabled) and a refused microphone (hum, beatbox, vocal and lyrics panels disabled with their reason, everything else unaffected). Why: CR2 split the two `getUserMedia` requests and `mountUI` already receives `media`, but no gate checked either branch, and a blocked camera in a viva room is the likeliest first run there is.

**P4. Theremin volume is inside the day-16 gate.** TASKS.md L1 day-16 done-when now reads notes and bends within `BEND_TOL_ST`, plus, for the theremin, `control` volume values within `VOLUME_TOL`. Why: volume is the entire job of the theremin's second hand (INSTRUMENTS.md §4.6) and TECH_SPEC.md §12.5 already carried `VOLUME_TOL` for this check, so a theremin whose volume hand did nothing would have passed.

**P5. Left-handed mirror.** A project setting, off by default.
- CONTRACTS.md `constants.ts`: `DEFAULT_MIRROR_HANDS = false`.
- CONTRACTS.md `types.ts`: `Project.mirrorHands: boolean`, and `TransportState.mirrorHands: boolean` because vision consumes `transport:state` and not `project:changed` (the same reason finding 7 put `key` and `scale` there). A stored project written before the field loads as `false` under the migration rule TECH_SPEC.md §10 already states, so no spec change was needed.
- CONTRACTS.md `api.ts`: `Studio.setMirrorHands(on: boolean): void`.
- INSTRUMENTS.md §1 gains the "Left-handed mirror" rule and §2 exports `mirrorInstrument(def)`: for an instrument whose `lineHand` is `'Left'` or `'Right'` it swaps `lineHand` and mirrors every `Line` and `Rect` in `x` only (`x0' = 1 - x1`, `x1' = 1 - x0`), leaving notes, degrees, chord tones, samples and every `y` untouched; for `lineHand: 'any'` it is the identity, so tabla, drumkit and keys never move. §4.4, §4.5 and §4.6 each say which hand does what when it is on.
- TASKS.md: L1.3 resolves the current instrument through `mirrorInstrument` on a `transport:state` change, so no gesture file switches on the flag; a new L1.10 defines the tests; the day-16 done-when requires the mirrored replay (the fixture with `x → 1 - x` and the handedness labels swapped, which is the same take played left-handed) to give the same notes, bends and control values. L3.1 emits the flag, L3.6 defaults it in `newProject` and adds the migration step. L6.1 puts the toggle in the transport bar and L6.2 draws the overlay from the same `mirrorInstrument` call L1 resolves hits from.
- Why: tabla, drumkit and keys take either hand, but guitar, sitar and theremin fixed the strumming, plucking and pitch hand to the right hand, so a left-handed player could not play half the instruments. Chosen over leaving it as a stated limitation, which was the cheaper option the PRD offered.

**P6. Track mute, volume and rename have a gate.** TASKS.md L3 done-when adds: muting stops a track's notes within one `PLAYBACK_WINDOW_S` and unmuting brings them back, a volume change reaches the next `note:on` as its `gain`, and mute, volume and name survive the project round trip. L6 done-when adds the visible half (the lane and what is heard change, a renamed track keeps its name after a reload) and L6.1 names the per-lane controls. Why: mixing is what turns four takes into a song, and `Track.muted`, `Track.volume` and `Track.name` are inside the stored `Project`, so a round-trip bug there is silent data loss.

Remaining from this historical PRD pass and not accepted here, because they are not change requests: `docs/report/devlog.md` (finding 37) was still unwritten, and the report's method chapter still owed finding 46 the account of who wrote which lane. Both are listed in `docs/report/related-work.md` §10. See the dated operations review below for the current file status.

## Priority 1 project operations (2026-12-24)

Prince requested the Priority 1 documentation layer. [STATUS.md](STATUS.md) defines issue tracking, triage and verification; [HANDOFF.md](HANDOFF.md) defines session transfers; [CHANGELOG.md](../CHANGELOG.md) and [devlog.md](report/devlog.md) separate release-facing changes from development evidence; [TROUBLESHOOTING.md](TROUBLESHOOTING.md) links designed recovery behaviour. GitHub templates and code-owner routing are prepared, not activated in a repository.

- Finding 37: devlog file created with append-on-merge protocol and an honest documentation milestone. Actual merged-PR entries are pending implementation.
- Finding 38: troubleshooting guide created; runtime cases remain UNVERIFIED until implemented/tested.
- Finding 46: contribution evidence format created in devlog. The report method chapter, human-authored code evidence and actual merged PR history remain open.
- Governance clarification: AGENTS.md rule 2 and CONTRACTS.md opening now agree that agents submit a request without modifying frozen files; Prince is the decision/editing owner. No types, constants, geometry, algorithms, scope, cut order or done-when criteria changed.
- Other delegated findings remain historical at their original entries. See STATUS.md for the open audit blockers; do not treat any unresolved research, design or release question as closed by this upgrade.

Review/limitations: [Priority 1 review](review/priority1-review.md). No source-code implementation or runtime verification is claimed.


## Priority 0 Round 1 consistency decisions (2026-12-24)

Prince requested the Round 1 documentation repair. These are proposed baseline choices made during the audit; individual technical acceptance by Prince is pending, not implied. Review before L0 freeze. Runtime validation remains outstanding. No lane ownership, instrument geometry, sample list, final instrument scope or cut-order sequence changes.

- **R1-01 (DOC-C): Startup.** CONTRACTS StartMode and main wiring distinguish devices vs keyboard, replacing CR2's affected startup description. Independent device requests, deliberate permission choice, no auto-reprompt after refusal; empty mic stream is safe. No camera-dependent WebM without camera. PRD, PRIVACY and L0/L6 gates agree; P3 is extended.
- **R1-02 (DOC-D): Privacy and demo.** Optional selected audio AND transcript go through the configured lyrics service only on deliberate request; health check may exchange request metadata but no media/text. Demo endpoint still may receive deliberately sent content. Voice returns demo status from either route. Clear, bounded PRIVACY copy supersedes broad historical “nothing uploaded” statements.
- **R1-03 (DOC-B): Recovery.** Sample retry must discard rejected cached loads, preserve other tracks and reflect loading/error/ready. StorageStatus, getter and bus event define fallback, quota and migration-error recovery without overwriting existing persisted data; export remains available. L2/L3/L6 gates cover failures and real browser reload, and US-18 is complete. These acceptance extensions are required in the proposed specification, not verified yet.
- **R1-04 (DOC-E): Staging.** All six instruments are mandatory at final signoff. Three initial scaffold flags are candidates, not evidence. Prince may enable individually when integration verifies L1, L2 and L6; failing instruments disabled before ordinary preview/demo. Only Prince may approve an existing optional cut. Preview is not final release.
- **R1-05 (DOC-F): CI.** Build/test check precedes E2E for L6 PRs and integrated main. Main deployment requires present suite and successful actual smoke step in same job; no separate untested rebuild. No deployment before smoke exists; real CI and branch controls remain unverified.
- **R1-06 (DOC-G): Evaluation.** Supersedes affected evaluation wording in findings 43–44 and CR1: separate recorded prediction-on/off runs, matched conditions and symmetric unique pairing; signed early/late errors and primary absolute-error p95. Unmatched/ambiguous cases reported, not zeroed; scheduling estimates not measurements. Independent synchronized guitar/sitar reference or NOT MEASURED; continuous theremin uses control checks. TECH_SPEC §12.2/§14.4 and FIXTURES are authoritative; formal latency-method and data remain L7.
- **R1-07 (DOC-H): Claims and evidence.** No universal clone latency or proven novelty/performance; perception literature is context, not proof. Unverified source/version/hardware checks remain in TECH_SPEC §18 and related-work. Examiner answers are proposed and results require actual evidence.
- **R1-08 (DOC-J): Map the historically delegated items.** Retain the original findings and track their current disposition below. This is documentation tracking, not blanket closure.

| Findings | Current disposition / source | Outstanding |
|---|---|---|
| 10, 12 | Dependency/assets specified in TECH_SPEC §2/§4 and CR5 | L0 install, licence/model and runtime verification |
| 11 | Chrome/Brave and spike plan specified; R1-06 method | Browser/device measurements, L7 formal method |
| 22, 27, 29 | PRD traces TASKS gates; TECH_SPEC metrics authority; DECISIONS records requests | Prince review, later traceability matrix and tests |
| 26, 28, 30, 31 | PRD screen inventory and PLAN authority exist | DOC-A: README, L0–L7 briefs, design/tokens/mockup; preserve boundaries/timebox |
| 33, 34, 35 | SAMPLES, FIXTURES, PRIVACY present; fixture/privacy refinements in Round 1 | Asset/licence/fixture collection, actual consent and network testing |
| 36, 45 | Related-work notes and bounded interpretation R1-07 | Source verification; report method and measured results |
| 37, 38, 46 | Priority 1 devlog, troubleshooting and contribution template | Real implementation, PR/test evidence, report method and contribution account |

See [Round 1 review](review/priority0-round1-review.md) and [STATUS](STATUS.md#open-work--blocker-index) for verification and next steps. Earlier findings and CR/P entries are retained as historical provenance.


## Priority 0 Round 2 onboarding and design (2026-12-24)

Prince requested the next priority after Round 1. DOC-A files are supplied as a candidate baseline; specific visual choices need maintainer review. No frozen contract, lane assignment, cut order, application source or done-when gate was modified.

- **R2-01 (closed 2026-12-31): existing project rename.** Prince selected option (b): remove existing-project rename from the PRD and design inventory because Studio has no persisted rename operation. Existing project names remain read-only; new-project naming stays supported. No frozen Studio API or L3 storage change is authorized.
- **R2-02 (candidate design choices):** desktop stage and timeline first; dark charcoal with restrained mint accent and clear recording/error states; light theme, system fonts, semantic tokens and responsive layout. The mockup is silent and has an explicit review-state selector; day-16 layouts are a design preview only. Production draws definitions from CONTRACTS/INSTRUMENTS and uses actual feature capability/status, not example data. Visual guidance is not an additional PR gate.
- **R2-03 (onboarding):** README links each lane brief, authoritative documents and conditional run commands. Launch prompts require verified branch/base SHA and an explicit issue. Agents report actual evidence using existing handoff; Prince alone edits shared docs/frozen contracts and reviews merges.

Findings 26, 28, 30, 31 now have candidate artifacts: PRD inventory → DESIGN, PLAN referenced instead of restated, individual L0–L7 briefs, standalone timeboxed mockup written after tokens and spec. Owner review and implementation remain pending. [Round 2 review](review/priority0-round2-review.md) records static and mockup verification, including browser limitation. DOC-I and report/data verification remain open.


## Priority 2 quality, security and release planning (2026-12-24)

Prince requested Priority 2 after Round 2. DOC-I artifact delivery is complete as a candidate documentation layer; exact new proposals await Prince review. No frozen contracts, scope, lane ownership, existing TASKS done-when clauses or original PRD criteria changed.

- **R3-01 (candidate traceability and evidence decisions):** TRACEABILITY indexes all original US identifiers and all 33 bullets, including the separate research/reference bullets. Some existing gate references cover only part of the outcome: US-3 picker/continuing loops, US-4 recorded bend playback, US-5 all keyboard maps, US-7 overdub/undo, US-9 live key/scale change, US-10 chosen track insertion, US-14 actual WAV contents/loops and US-17 exact copy/transfer evidence. Matrix E cases supplement these without altering PR gates; Prince decides if any needs explicit formal gate extension. Case IDs are not work/bug IDs. All 69 scenario groups planned NOT RUN.
- **R3-02 (candidate security hardening):** architecture threat/data review and private security escalation. Existing PRIVACY/TECH_SPEC controls retain authority, new proposals (input/output validation, rejecting unapproved content origin before upstream, dependency/secret review, CSP compatibility test before enforcement, non-destructive unsafe record handling, incident tabletop) await approval and exact scope. Rate limiting and CORS are not absolute abuse prevention; review provider retention/training, limits/cost and configuration before any live lyrics use; keep safe no-key/absent service modes. No security implementation or vulnerability scan is claimed; CSP remains UNVERIFIED.
- **R3-03 (candidate release management):** use exact tested main SHA and same smoke-built artifact per existing workflow, record candidate config/digests/actual deployment and audience; no final signoff until all six verified/required scope and existing gates. Candidate version convention and blank ACCEPTANCE evidence record require Prince review. Check actual backward storage and optional Worker compatibility before authorized rollback; do not clear user data. Provider Pages production rollback target restriction is documented from official guidance, actual setup not verified. No app version/tag/deployment/approval created.

R2-01 was still open at this 2026-12-24 checkpoint; the 2026-12-31 L6 design-lock decision below closes it as option (b), with no project-rename API. Earlier historical dispositions remain intact. See [Priority 2 review](review/priority2-review.md), [STATUS](STATUS.md#open-work--blocker-index) and [HANDOFF](HANDOFF.md). Next step after maintainer review of applicable baseline: real L0 foundation; remaining L7 method/report, runtime and source verification continue as existing tasks. All proposed changes to gates/contracts require existing approval process.


## Two-person execution planning (2026-12-24)

- **R4-01 (candidate execution allocation):** Prince requested a one-month schedule for Prince and Vraj, each one hour/day, using their named Kiro models and Prince's ChatGPT Plus. Current task ownership is Prince L0/L1/L3/L4/L5; Vraj L2/L6/L7 (Prince backup). See TEAM, SPRINT_30D and AGENT_PLAYBOOK. Existing module boundaries, branches, contracts, PRD criteria, TASKS done-when, milestone targets and PLAN cut order unchanged. Each dependent slice waits for predecessor verification, independent counterpart model/human review, and applicable integration before dependent functionality claims; Prince reviews/merges every PR after independent review (Vraj reviews Prince-authored work). Target 60 human-hours inclusive of testing; capacity is tight and no completion guaranteed. Optional work/changes require explicit Prince authorization; no assigned date, repo access, model quota, actual issue, deployment or runtime result claimed. Prince and Vraj confirm start date and baseline before L0; R2-01 and R3 decisions retain their existing state. Review: [team execution review](review/team-execution-review.md).

## L0 review rulings (2026-12-25)

Prince, acting as contract owner, made the following rulings while closing TASKS L0.3 review findings on [Draft PR #1](https://github.com/PrincePatel-027/AIRCHESTRA/pull/1). The evidence is Vraj's [initial review](https://github.com/PrincePatel-027/AIRCHESTRA/pull/1#issuecomment-8066275060), [Claude Opus 5.5 addendum](https://github.com/PrincePatel-027/AIRCHESTRA/pull/1#issuecomment-8066933831), and [suggested bus fix](https://github.com/PrincePatel-027/AIRCHESTRA/pull/1#issuecomment-8067104033), with the earlier [Opus review](https://github.com/PrincePatel-027/AIRCHESTRA/pull/1#issuecomment-8063198278) as supporting analysis.

**C1. Required instrument labels and theremin hand are explicit.** INSTRUMENTS §4.3 gives every keys line the fallback label `k<k>`; §4.5 gives the sitar rect and line labels `fret` and `pluck`; §4.6 gives the theremin rect labels `pitch` and `volume` and states `lineHand: 'Right'` (the pitch hand). These values already match `src/contracts/instruments.ts`; L6 still computes note names for keys and sitar as the contract requires.

**C2. Tabla dha has an explicit non-geometric note mapping.** INSTRUMENTS §2 and `src/contracts/instruments.ts` add optional `extraNotes?: { id: string; label: string; note: number }[]`. Tabla defines `{ id: 'dha', label: 'dha', note: 65 }`. L2 maps that id to `dha_v1.wav` / `dha_v2.wav` like a pad, and L6 uses it for the keyboard fallback. `mirrorInstrument` leaves `extraNotes` unchanged. This closes the data-path gap identified in the PR reviews without inventing playable geometry for dha.

**C3. Mirrored sitar fret positions retain pitch order.** INSTRUMENTS §4.5 counts ordinary fret positions from the current rect's `x0` toward `x1`, but mirrored positions from `x1` toward `x0`. Position 0 therefore stays the lowest pitch and TASKS L1.10's mirrored replay can produce the same notes. TECH_SPEC §6.6 still hard-codes the unmirrored coordinates and left hand; L1 must update that section to use the current rect bounds and the hand opposite `lineHand` before implementing the sitar. L0 does not edit TECH_SPEC in this review slice.

**Baseline adoption.** Prince adopts R1-01 through R1-08 and R4-01 as written. R2-01 (renaming an existing project) remained open at this 2026-12-25 ruling and is closed as option (b) by the 2026-12-31 L6 design-lock decision below. The bus unsubscribe correction from Vraj's suggested fix changes only the implementation behind the frozen `bus.on` / `bus.emit` signatures and adds regression tests; it is not a contract-shape change.

## L6 design lock and keyboard contract (2026-12-31)

Prince approved Vraj's [L6 design review](https://github.com/PrincePatel-027/AIRCHESTRA/issues/20#issuecomment-8248671961) through the [recorded decision](https://github.com/PrincePatel-027/AIRCHESTRA/issues/20#issuecomment-8261417828).

- **Design lock.** `docs/design/DESIGN.md`, `docs/design/tokens.css` and `docs/design/mockup-studio.html` are the final L6 baseline, approved as proposed. P1–P18 are accepted as written and applied to their named documents.
- **R2-01 closed as option (b).** Existing-project rename is removed from the PRD and design inventory. Existing project names are read-only; new-project naming stays supported. No `renameProject` contract or L3 storage change is authorized.
- **Preview and lab status.** Combined preview PR #63 is not adopted as the studio and remains a draft. Air Stage remains an experimental lab; any later landing is reviewed as lab work, not as the L6 studio.
- **Keyboard contract.** `KEYBOARD_VELOCITY` is approved at `0.8` for keyboard and mouse `note:on`. L6 has one keyboard path, `src/ui/keyboard.ts`, using a physical `KeyboardEvent.code` map. The separate #63 keyboard path is not adopted.
- **Metronome and design-state rulings.** The UI holds the metronome state it last set; it starts off on every load and is not stored. Theme choice is not stored; every load starts dark. Tempo is limited to 40–240 BPM and meter to 4/4, 3/4 or 6/8. No production text is smaller than 12 px.

## L3 loop-note cancel ruling (2027-01-01)

Prince, acting as contract owner, approved on 1 Jan 2027 (13:37 IST) the contract-change request in the [Draft PR #66 description](https://github.com/PrincePatel-027/AIRCHESTRA/pull/66) as written; the ruling is recorded in [#66 comment 8276684443](https://github.com/PrincePatel-027/AIRCHESTRA/pull/66#issuecomment-8276684443).

**C4. Studio loop playback may emit `note:cancel` for its own loop notes.** The `note:cancel` row in CONTRACTS `bus.ts` now lists `vision, studio (loop playback)` as emitters, and the sentence under the table limits studio to a loop note it emitted (id starting with `loop:`) that has not sounded yet, with `time` as the cancel time. Reason: the L3 done-when in TASKS (`docs/TASKS.md:111`: muting a track stops its notes within one `PLAYBACK_WINDOW_S`) and the BPM re-anchor seam cannot be met while notes already emitted ahead of their time cannot be withdrawn. No type, `api.ts` or L2 change: `InstrumentRack.cancel` already fades a cancelled note over `GHOST_FADE_MS` from its `time`.

**C5. Confirmed Learn strikes (1 Jan 2027).** Prince approved the [Learn request](https://github.com/PrincePatel-027/AIRCHESTRA/issues/69#issuecomment-8280077740). Active practice may read hand frames, note starts, cancellations and hit logs. Vision emits no second note start for a successful prediction, so only its matching hit confirms that prediction. Camera loss pauses gesture grading only. No event shape, producer or timing change.
