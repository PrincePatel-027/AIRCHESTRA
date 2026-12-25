# Plan review — Airchestra doc pack (pre-Round 1)

Reviewer: plan-review worker. Date: 2026-12-24. Read: `docs/PLAN.md`, `docs/CONTRACTS.md`, `docs/TASKS.md`, `AGENTS.md`, and the three-round writing plan as given.
Scope of this report: findings only. No file in the pack was edited, nothing was committed.

Tags: **BLOCKING** = fix before Round 1 writers start, or they will write from a false premise. **SHOULD** = fix during Round 2 integration. **NIT** = cheap, do it whenever.

Verified live during this review (npm registry, 2026-12-24): `@mediapipe/tasks-vision` 1.5.0, `tone` 15.1.22, `pitchy` 4.1.0, `@spotify/basic-pitch` 1.0.1, `idb-keyval` 6.3.0, `@tensorflow/tfjs` 4.22.0. `@spotify/basic-pitch` 1.0.1 declares deps `@tonejs/midi ^2.0.28` and `@tensorflow/tfjs ^3.2.0`. Basic Pitch README confirms it accepts any sample rate and resamples to 22050 Hz internally, and that the model is passed in by the caller (`new BasicPitch(model)`).

---

## A. Wrong or shaky technical premises

**1. BLOCKING — The latency is compensated twice.** `docs/PLAN.md:60` says "schedule the note at the predicted crossing time minus measured output latency", but `perfToAudio` (`docs/CONTRACTS.md:130-134`) is built on `getOutputTimestamp()`, whose `contextTime`/`performanceTime` pair is measured *at the audio output device*. So `perfToAudio(T)` already returns the context time whose audio is **heard** at wall-clock `T`; subtracting `outputLatency` again schedules every hit roughly one output latency (20-60 ms) early.
*Fix:* state once, in CONTRACTS, that `perfToAudio` output is already latency-compensated and that `outputLatency()` is for display/bench only — never subtracted from a scheduled time.

**2. BLOCKING — `perfToAudio` returns garbage before audio starts.** `docs/CONTRACTS.md:132-133`: Chrome returns `contextTime: 0, performanceTime: 0` from `getOutputTimestamp()` until the context has actually output audio. `??` only guards `undefined`, not `0`, so the first calls return `(perfMs - 0)/1000` — a time tens of thousands of seconds in the future, and every early hit is silently lost.
*Fix:* guard on `ts.performanceTime > 0`, else fall back to `ctx.currentTime + (perfMs - performance.now())/1000`, and add a Vitest case for the zero-timestamp path.

**3. BLOCKING — A 50 ms horizon cannot cancel a 60-100 ms pipeline.** `docs/PLAN.md:25` sells the project on clones being 60-100 ms late; `docs/CONTRACTS.md:14` caps the prediction horizon at 50 ms. At best half the lateness is removed, and the headline claim fails in the viva. Worse, `TARGET_FPS = 30` (`docs/CONTRACTS.md:11`) means 50 ms is 1.5 frames — inside the noise of a landmark fit.
*Fix:* set `PREDICT_HORIZON_MS` from a measured number (capture → landmark → audio, expect 80-140 ms), raise capture to 60 fps at 640x480, and have writer C define the measurement that sets this constant on day 3, not day 23.

**4. BLOCKING — `PREDICT_HISTORY_FRAMES = 6` at 30 fps is 200 ms of history for a hit that lasts ~100 ms.** A constant-acceleration fit over 200 ms of a drum stroke averages away the acceleration spike that *is* the hit signal (`docs/CONTRACTS.md:13`, `docs/TASKS.md` L1.8).
*Fix:* make the window time-based (e.g. 80-120 ms) rather than frame-count-based, and let C justify the number against the fixtures.

**5. BLOCKING — Nothing says Tone.js must adopt the app's AudioContext.** `docs/TASKS.md:26` (L0.5) creates the AudioContext in `main.ts`, but no file requires `Tone.setContext(ctx)`. Tone 15 otherwise builds its own context, and every `NoteEvent.time` (typed as *this* context's seconds, `docs/CONTRACTS.md:34`) is then read against a different clock. Symptom is exactly the drift the One Clock Rule exists to prevent, and it would be found in week 3.
*Fix:* add to L0.5 and to AGENTS rule 4: `Tone.setContext(ctx)` before any Tone node is constructed; L2 must never call `new Tone.Context()` or bare `Tone.start()` with its own context.

**6. BLOCKING — Offline export cannot render the online graph.** `docs/TASKS.md:72` has L3 render all unmuted tracks with `Tone.Offline`, but an offline render runs in a *new* context: every instrument and every sample must be re-created and re-loaded inside the render callback. L3 owns `src/studio/` and may not import `src/sound/` (AGENTS rule 3), and `startSound(ctx)` (`docs/CONTRACTS.md:146`) exposes no way to build instruments into a supplied context.
*Fix:* add to `api.ts` a `createInstruments(ctx: BaseAudioContext): Promise<InstrumentRack>` that L2 implements and L3 calls, and say in CONTRACTS that WAV encoding is L3's own (Tone has no WAV writer).

**7. BLOCKING — Voice has no way to learn the project key or scale.** L4 must put hum notes "in the project key" and pitch-correct to key/scale (`docs/TASKS.md:83`, L4.5), but `createVoice(ctx)` takes only a context, `transport:state` carries only playing/recording/bpm/position, and `project:changed` is listed as consumed by `ui` alone (`docs/CONTRACTS.md:100-112`). With AGENTS rule 3 forbidding a `studio/` import, L4 is blocked by contract.
*Fix:* add `key` and `scale` to `transport:state`, or list `voice` as a consumer of `project:changed`; whichever, say it in the bus table.

**8. BLOCKING — Camera frames do not arrive with a capture timestamp.** `docs/PLAN.md:54` assumes "camera frames arrive with `performance.now()` timestamps". They do not: `performance.now()` read inside the rAF/detect loop is the time *your callback ran*, which already excludes capture and encode time — so the pipeline's own measurements will understate its latency by at least a frame, on the very number the report is built on.
*Fix:* drive the tracker from `video.requestVideoFrameCallback` and convert `metadata.expectedDisplayTime` (and record `captureTime` when present); writer C must specify which field is used and what is assumed when it is absent.

**9. SHOULD — Single-camera depth is the weakest signal in MediaPipe, and the strike detector leans on it.** `docs/CONTRACTS.md:55` calls landmarks "normalised 0-1"; MediaPipe's `z` is *not* 0-1 — it is relative depth in roughly the same scale as `x`, wrist-origin, and noisy. "Downward strike through a surface" (L1.3) is reliable from image-plane `y` velocity against a virtual surface line, not from `z`.
*Fix:* correct the comment, and have C define strike geometry in the image plane with `z` used only as a coarse gate.

**10. SHOULD — Basic Pitch brings its own TensorFlow.js 3.x, and the model is not in the package.** `@spotify/basic-pitch` 1.0.1 depends on `@tensorflow/tfjs ^3.2.0` (verified), while the current tfjs is 4.22.0 — installing both produces two tfjs copies and a large bundle, and `docs/TASKS.md:23` installs neither tfjs nor the model files. The README's `new BasicPitch(model)` means the TFJS model (`model.json` + weight shards, Apache-2.0) must be hosted in `public/` or fetched from a URL.
*Fix:* pin tfjs to the 3.x line basic-pitch wants, add the model files to the L0 asset list with their licence, and keep the `pitchy` fallback as the default path if the bundle is unacceptable. (Good news, verified: basic-pitch resamples any input rate to 22050 Hz itself, so `SAMPLE_RATE = 48000` needs no special handling.)

**11. SHOULD — Brave's fingerprinting defences touch exactly the APIs this project measures with.** Brave farbles Web Audio readback (`getChannelData`/analyser output) and reduces timer precision under default Shields; mic/camera `getUserMedia` does work, so `docs/PLAN.md:81` is right as far as it goes, but it is incomplete for a project whose contribution is a millisecond measurement and whose voice lane reads raw samples. **Unverified** — I did not run Brave in this session.
*Fix:* day 3 task for L7: run the clock, pitch-detection and onset fixtures in Brave with Shields up and down, record the deltas in `docs/report/latency-method.md`, and say in PLAN which browser the reported numbers come from.

**12. SHOULD — MediaPipe's GPU delegate and WASM assets need a hosting decision.** `tasks-vision` resolves its WASM bundle through `FilesetResolver` (jsDelivr by default) and loads `hand_landmarker.task` separately; a CDN default means the demo dies offline, in the viva room, on a bad connection. GPU delegate itself is WebGL2-based and works in Chromium, so `docs/PLAN.md:71` is sound, but the fallback is not stated.
*Fix:* C specifies self-hosted WASM + `.task` in `public/`, pinned to the installed `tasks-vision` version, with a CPU-delegate fallback path and a stated model size. Size on disk: **unverified**.

**13. NIT — `outputLatency + baseLatency` double-counts on some stacks** (`docs/CONTRACTS.md:136`), and `ctx.outputLatency` is 0 in browsers that do not implement it.
*Fix:* keep the sum, but log both numbers separately in the bench CSV so the report can show which term dominates.

---

## B. Contradictions between the four existing files

**14. BLOCKING — `NoteEvent.time` means two different things.** `docs/CONTRACTS.md:34` types `time` as "AudioContext time, always"; `docs/CONTRACTS.md:72` stores the same `NoteEvent[]` in a Track with "times relative to loop start". Two lanes (L3 recorder, L3 playback) and one serialisation format (IndexedDB) hang off this ambiguity; it will surface as notes scheduled in 1970 or 50 minutes out.
*Fix:* add a distinct `TrackNote` type with `offset: Seconds` (loop-relative) and convert only in `playback.ts`; AGENTS rule 4 should name the two domains.

**15. BLOCKING — The drum note map does not exist anywhere.** `docs/CONTRACTS.md:42` defers to a "General MIDI-style numbers per instrument map" that no document contains, while three lanes must agree on it simultaneously: L1 `layouts.ts`, L2 sample naming, L6 overlay labels. Tabla strokes (na/tin/ta/ge/ke/dha) have the same problem.
*Fix:* a new `docs/INSTRUMENTS.md` written in Round 1 (assign to C, or split as writer D) giving, per instrument, the zone/string geometry, the exact note numbers, the stroke ids and the sample file names.

**16. BLOCKING — `src/contracts/api.ts` has no author.** `docs/CONTRACTS.md:151` says `Studio` and `Voice` are "defined by L0, from the task lists in TASKS.md", i.e. derived on day 1 from prose by the person with the least time. Contracts freeze on day 2 and all seven lanes compile against them.
*Fix:* Round 2 integrator writes the literal `Studio` and `Voice` interface text into CONTRACTS, so L0 only transcribes it.

**17. BLOCKING — The fixture dependency is circular.** `docs/TASKS.md:123` has L7 record L1's landmark fixtures "use L1's recorder once it exists", while L1's done-when requires those fixtures to pass. Nobody can finish first.
*Fix:* make "landmark recorder + 5 committed JSON fixtures" an explicit early L1 deliverable (L1.0), and leave L7 only the extra takes.

**18. SHOULD — L2 is asked to export something across a lane boundary that contracts already own.** `docs/TASKS.md:58` tells L2 to "export `outputLatency(ctx)` for L1", but `clock.ts` already exports it and AGENTS rule 3 forbids L1 importing from `src/sound/`.
*Fix:* delete L2.7, and have L2 publish measured latency on the bus or via `soundStatus` instead.

**19. SHOULD — Video export needs a canvas owned by another lane.** `docs/TASKS.md:73` puts `export-video.ts` in L3, but the camera+overlay canvas is drawn by L6 (`src/ui/`). No contract passes it.
*Fix:* add `setExportCanvas(c: HTMLCanvasElement)` to the `Studio` interface, called by `mountUI`.

**20. SHOULD — `public/samples/` has two owners.** The TASKS table gives it to L2 and `LICENSES.md` jointly to L7; L7.3 also "collects sample sets with L2". Two agents editing one folder on two branches is a merge conflict by design.
*Fix:* L2 owns `public/samples/**` outright; L7 contributes by PR into L2's branch or by handing over files.

**21. SHOULD — Lane ownership is unresolved and contradicts the stated reality.** `docs/TASKS.md:12-13` reads "Prince or agent account 5" and "agent account 5 or 6", and L7 is assigned to "teammate" although the brief says Prince effectively builds this solo.
*Fix:* name one owner per lane in Round 2, and say plainly which lanes Prince runs himself.

**22. SHOULD — Two sources of truth for acceptance.** Writer A produces "user stories with acceptance criteria"; `docs/TASKS.md` already carries per-lane "done when" lines. If both survive, lanes will follow the one that is easier.
*Fix:* rule for A: PRD acceptance criteria are user-visible outcomes only; the per-lane "done when" in TASKS stays the single gate for a PR, and the Round 2 sweep must make every PRD criterion traceable to one "done when" line.

**23. NIT — Scale names with no interval table.** `docs/CONTRACTS.md:21` offers `bhairav | yaman | kafi`, needed by hum quantisation and pitch correction; no document defines their intervals, or whether equal temperament is assumed (it is, implicitly, and an examiner may ask why).
*Fix:* interval table in `docs/INSTRUMENTS.md`, plus one sentence owning the 12-TET simplification.

**24. NIT — `ControlChange.param: 'pitch'` overlaps `PitchBend`** (`docs/CONTRACTS.md:51-52`); two paths to the same effect invite two implementations.
*Fix:* drop `'pitch'` from `ControlChange`.

**25. NIT — Playwright is in the stack but not in the gate.** AGENTS rule 7 gates on `npm run build` + `npm test`; `docs/PLAN.md:76` and L6's done-when add a Playwright smoke test with no named script.
*Fix:* name `npm run test:e2e` and say it is L6-only and not part of every lane's gate.

---

## C. Round 1 writer overlap and ordering

**26. BLOCKING — B cannot finish without A's screen list, in the same round.** B is to document "every screen/component/state", which is A's feature scope and user stories. With both writing simultaneously, either B invents screens A does not have, or B stalls.
*Fix:* seed the round with the screen inventory before it starts — put a flat list of screens/panels in the Round 1 brief (studio shell, camera hero, instrument picker, track lanes, transport, hum, beatbox, vocal take, lyrics, export, projects, permission screen, loading intro, debug) and let A justify it and B style it.

**27. SHOULD — A's success metrics and C's perf budgets are the same numbers.** Latency, FPS, ghost rate will appear twice with different values.
*Fix:* C owns every number with a unit; A cites C's names and states the user-visible target only.

**28. SHOULD — Writers may restate PLAN rather than reference it.** None of A/B/C may edit the four frozen files, yet A owns scope and cut order (already `docs/PLAN.md:94`) and C owns browser support and risks (already `docs/PLAN.md:81`, `:96-105`).
*Fix:* one line in each writer brief: "PLAN.md is the source of truth for scope, cut order, schedule and risks — link to its section, do not restate it".

**29. SHOULD — C will find premises it cannot fix.** Findings 1-10 above live in PLAN and CONTRACTS, which C may not touch.
*Fix:* require every writer to open their document with a "Contract change requests" section (empty if none); the Round 2 integrator must resolve or reject each one in `docs/DECISIONS.md`.

**30. SHOULD — Round 2 is one agent doing six jobs.** Reconciling four frozen files, writing a README, eight lane prompts, DECISIONS, and a whole-pack constant sweep is the largest single work item in the plan, and it is also the only one with no second pair of eyes before Round 3.
*Fix:* split Round 2 into 2a (reconcile the four files + api.ts + DECISIONS) and 2b (README + L0-L7 prompts), with 2b reading 2a's output.

**31. NIT — The optional mockup HTML is the one Round 1 item that can swallow a day.** `docs/design/mockup-studio.html` is marked optional; make it explicitly last, after tokens.css and DESIGN.md are complete.

---

## D. Documents a vibe-coder will miss

**32. BLOCKING — `docs/INSTRUMENTS.md`** (see finding 15): geometry, note maps, stroke ids, sample filenames, scale intervals. Three lanes block on it.

**33. SHOULD — `docs/SAMPLES.md`**: the actual CC0/CC-BY sample packs with URLs and licences, decided before L2 starts. "Only CC0/CC-BY" (AGENTS rule 9) is a constraint, not a plan, and sourcing a tabla set is a half-day of searching that will otherwise happen mid-lane.

**34. SHOULD — `docs/FIXTURES.md`**: what each fixture file contains, how it was recorded, and its labelled ground truth. Four lanes test against fixtures; the labelling convention for "the real hit time" is the heart of finding 3's measurement and is currently unspecified.

**35. SHOULD — `docs/PRIVACY.md` (or a PRD section)**: webcam and mic are the two most sensitive permissions a browser grants. State that no frame or sample leaves the device, that only the optional lyrics route sends text, and what the export writes to disk. An examiner will ask, and the first-run permission screen (B's job) needs this text.

**36. SHOULD — `docs/report/related-work.md`**: `docs/PLAN.md:30` admits no paper search was done on webcam onset prediction. A final-year report with no related work is marked down regardless of the build. Basic Pitch's own ICASSP 2022 paper is one citation already in hand; onset prediction, One-Euro (Casiez et al. 2012) and air-instrument HCI work are the obvious rest.

**37. SHOULD — a build/run README is in Round 2 but the dev log is nowhere.** With several agent accounts writing lanes, "who wrote this" is a viva question. A `docs/report/devlog.md` fed by PR descriptions (AGENTS rule 10 already collects the right material) answers it honestly.

**38. NIT — No `docs/TROUBLESHOOTING.md`** for the three failures that will eat hours: camera permission denied, no audio until first click (autoplay policy), MediaPipe WASM 404.

---

## E. Scope against one month

**39. BLOCKING — Six instruments × four gesture families is the whole month on its own.** L1 alone carries strike, strum, pluck, meend and continuous control across tabla, drum kit, guitar, sitar, keys and theremin (`docs/TASKS.md` L1.3-L1.7), and L2 must source and velocity-layer six sample sets — inside days 3-16, in parallel with a loop studio, four voice features, two exporters and a measurement study.
*Fix:* PRD declares three core instruments (tabla, drum kit, keys — one strike family plus pitched zones) and marks guitar, sitar and theremin as stretch, each with its own cut line.

**40. SHOULD — The cut order protects the hardest thing and cuts the most demoable.** `docs/PLAN.md:94` cuts video export *before* pitch correction, yet TD-PSOLA with formant handling is the single largest DSP risk in the pack and video export is what makes the demo and the slides.
*Fix:* reorder to: lyric cleanup → pitch correction → beatbox → video export, or keep correction with an explicit fallback to plain resampling-snap and no formant work.

**41. SHOULD — Days 23-26 is too late for the measurement that sets a contract constant.** Finding 3 means `PREDICT_HORIZON_MS` can only be chosen after the pipeline latency is known, but contracts freeze on day 2 and measurement starts on day 23.
*Fix:* a day-4 "latency spike" (camera → landmark → audio, no gestures) whose single output is the measured number; freeze the constant then, and keep it in one place so a change is one edit.

**42. SHOULD — No buffer for the report itself until days 27-30, shared with polish, demo video and slides.** Prince writes the report, the slides and the demo while also merging every PR.
*Fix:* make the report skeleton (L7.5) a day-5 deliverable filled continuously from PR descriptions, not a day-27 task.

---

## F. What an examiner will attack

**43. BLOCKING — The prediction result is self-reported.** `hit:log` compares the predictor's own `predictedTime` against its own `confirmedTime` (`docs/CONTRACTS.md:60-65`), both produced by the code under test. That measures internal consistency, not whether the sound was on time.
*Fix:* add an external ground truth: record one audio file containing both the acoustic tap on the table and the synthesised sound, and cross-correlate — gives sub-millisecond onset error with no camera and no frame counting. Keep phone slow-motion as the secondary, human-legible check.

**44. SHOULD — "Prediction on vs off" is not a fair baseline unless the off path is otherwise identical.** State explicitly that `?predict=0` changes only the scheduling time, not the detector, and report both arms from the same recorded session.

**45. SHOULD — No accuracy ceiling is stated.** If the measured p95 onset error lands near a musician's just-noticeable difference, say so and cite the perception literature; a project that reports 25 ms and calls it "on time" without a reference gets asked "compared to what?".

**46. NIT — Say who wrote the code.** AI-assisted development is fine and increasingly expected; an undeclared multi-agent build that the candidate cannot explain line by line is not. The devlog (finding 37) plus Prince owning contracts, review and every merge is a defensible story — write it down in the report rather than improvising it in the viva.

---

## G. Unverified in this review

- Brave with Shields up: audio farbling and timer precision against pitch detection, onset detection and the clock (finding 11). Not run.
- `hand_landmarker.task` and MediaPipe WASM bundle sizes, and GPU-delegate FPS on Prince's laptop (finding 12).
- `requestVideoFrameCallback`'s `captureTime` availability for `getUserMedia` camera tracks in current Chromium (finding 8) — `expectedDisplayTime` and `mediaTime` are reliable; `captureTime` was not confirmed.
- Whether `@spotify/basic-pitch` 1.0.1 runs clean against a current Vite + TS strict build (its dep range is tfjs ^3.2.0; no install was attempted — this review wrote no code and installed nothing).
- Tone 15.1.22's exact `Tone.Offline` behaviour with Samplers created in another context (finding 6) was reasoned from the offline-context model, not executed.
- No research-paper search was done, so finding 36 names candidate citations rather than a verified related-work set.

## Priority order

Findings 1, 2, 3, 5, 14, 15, 16 and 32 block Round 1: the writers need corrected clock semantics, a real instrument map and a decided `api.ts`, or they document the wrong system. Findings 6, 7, 17, 26 and 39 should be settled in the Round 1 briefs. Everything else is Round 2 work.
