# Tasks by lane

Every lane works on its own branch, edits only the folders it owns, and opens a PR to `main`. Prince reviews and merges every PR. All lanes start after L0 is merged.

| Lane | Branch | Owns | Who | Depends on |
|---|---|---|---|---|
| L0 Foundation | `l0-foundation` | repo root config (including `.github/` and `scripts/`), `src/contracts/`, `src/main.ts`, stubs, `public/models/`, `public/mediapipe/`, `public/_headers` | Prince | nothing |
| L1 Vision + prediction | `l1-vision` | `src/vision/` | Prince | L0 |
| L2 Sound | `l2-sound` | `src/sound/`, `public/samples/**` (including `LICENSES.md`) | Vraj | L0 |
| L3 Studio core + export | `l3-studio` | `src/studio/` | Prince | L0 |
| L4 Voice | `l4-voice` | `src/voice/` | Prince | L0 |
| L5 Lyrics server | `l5-server` | `server/` | Prince | L0 |
| L6 UI | `l6-ui` | `src/ui/`, `src/styles/` | Vraj | L0 |
| L7 Bench + report | `l7-bench` | `bench/`, `docs/report/` | Vraj, Prince as backup | L0 |

Prince owns L0, L1, L3, L4 and optional L5; Vraj owns L2, L6 and L7 (Prince backup for L7). Prince reviews and merges every PR after independent counterpart review; Prince-authored work is independently checked by Vraj before Prince merges. Each lane still has exactly one active writer; no agent account is a separate person. Nothing on the critical path waits for L7: L1 builds the landmark recorder, and Prince records the fixtures and runs the latency spike. See [TEAM](execution/TEAM.md) for responsibility, model and review routing, [SPRINT_30D](execution/SPRINT_30D.md) for daily targets and [AGENT_PLAYBOOK](execution/AGENT_PLAYBOOK.md) for copy-paste prompts. Verify each dependent slice before proceeding; these operational documents do not change the lane gates.

Each lane tests its own logic with Vitest against stubs of the other lanes; every applicable "done when" clause below and build/unit tests must pass on its branch. Playwright is L6's own PR check; for the integrated main revision it is a deploy prerequisite under TECH_SPEC §16, not an additional branch gate for other lanes. Optional scope may be removed only by Prince under PLAN §5.

The [README](../README.md) links an individual brief for each lane; briefs are navigation, not additional gates. Lanes read `AGENTS.md`, `AIRCHESTRA_CONTEXT.txt`, [STATUS.md](STATUS.md), [HANDOFF.md](HANDOFF.md), `docs/PLAN.md`, `docs/CONTRACTS.md`, `docs/INSTRUMENTS.md` and their own section here. GitHub issues/PRs record individual task and bug state using these existing task coordinates; the tasks and "done when" clauses below remain authoritative. Prince coordinates cross-lane blockers, approves frozen-contract requests and maintains shared status/handoff/changelog. L7 (Prince backup) logs each merged PR in [devlog.md](report/devlog.md). The operational checklist and templates record evidence; they do not redefine lane gates.

### Dates other work waits on

| Day | What | Who |
|---|---|---|
| 2 | L0 merged; contracts frozen | Prince |
| 4 | Latency spike done; measured `PREDICT_HORIZON_MS` and `FRAME_LAG_MS` merged into `constants.ts`; landmark and voice fixtures committed | L1 + Prince |
| 5 | Report skeleton in `docs/report/` (L7.6) | Vraj (L7) |
| 10 | tabla, drumkit and keys work end to end | L1, L2, L3, L6 |
| 16 | guitar, sitar and theremin, one PR each per lane | L1, L2 |

---

## L0 Foundation (Prince, days 1-2)

1. `npm create vite@latest` → vanilla TypeScript; strict mode (the template's `tsconfig.json` does not set `"strict": true`, so add it); set `typescript` to 6.0.3, because the template installs 7.x and `typescript-eslint` supports only versions below 6.1; add Vitest, ESLint, Prettier and `@playwright/test`. Scripts: `build`, `test` (Vitest), `test:e2e` (Playwright).
2. Install with `--save-exact`, at the versions pinned in `docs/TECH_SPEC.md` §2: `@mediapipe/tasks-vision tone pitchy @spotify/basic-pitch @tensorflow/tfjs idb-keyval`. `@tensorflow/tfjs` is the 3.x line Basic Pitch depends on, installed directly so only one copy exists; never add tfjs 4.
3. Create `src/contracts/` exactly as in CONTRACTS.md: `constants.ts`, `types.ts`, `bus.ts` (implement the tiny event bus), `clock.ts` plus `clock.test.ts` (normal path and zero-timestamp path), `instruments.ts` (transcribe `docs/INSTRUMENTS.md`; implement `degreeToMidi` and `snapToScale` with tests against its tables), `api.ts` (copy the literal TypeScript in CONTRACTS.md).
4. Create every module entry point in the CONTRACTS.md table as a stub that compiles and does nothing (the `startSound` stub returns a rack whose methods do nothing; the `showStart` stub has both explicit choices and resolves a StartMode on the chosen click; the studio stub supplies getStorageStatus and the voice stub returns demo metadata).
5. `src/main.ts`: follow "main.ts wiring order" in CONTRACTS.md: `showStart` first, the AudioContext on its Start click, `Tone.setContext(ctx)` before any Tone node exists, then camera and microphone only in device mode, requested independently with CONTRACTS constraints and independent error handling; keyboard mode makes neither request. No automatic retry after refusal. Then wire modules in the contracted order.
6. Assets, as `docs/TECH_SPEC.md` §4: `scripts/copy-assets.mjs` run by `predev` and `prebuild` (copies the MediaPipe WASM and the Basic Pitch model from `node_modules` into `public/`), the hand model committed at `public/models/hand_landmarker.task`, `public/_headers`, and `.gitignore` entries for the copied files.
7. Copy `AGENTS.md` to the repo root. Push `main`, create the lane branches. Prince follows the GitHub activation checklist in [STATUS.md](STATUS.md) for issue forms, labels, PR template, CODEOWNERS and verified review routing. Do not assume these settings are already enabled just because the files are present.

Done when: `npm run build` and `npm test` pass on `main`, the clock and instruments tests included; the startup tests use injected/mocked media calls to prove no call before either choice, no call in keyboard mode, independent camera/mic requests in device mode, one refusal not preventing the other, no automatic retry after refusal, and empty mic stream passed safely; a manual supported-browser check confirms Start playing requests devices and shows granted video, while keyboard-only starts without a media prompt.

---

## L1 Vision + prediction (`src/vision/`)

All geometry, note numbers, the crossing test and velocity come from `src/contracts/instruments.ts` (`docs/INSTRUMENTS.md`). L1 defines none of its own.

0. **Days 3-4, first PR: tracker and landmark recorder.**
   - `tracker.ts`: HandLandmarker in VIDEO mode, GPU delegate, 2 hands, driven by `requestVideoFrameCallback`. Frame time, mirroring and the handedness swap exactly as CONTRACTS.md "Frame timestamps". Emits `hand:frame`.
   - Recorder: with `?record`, downloads the `HandFrame[]` stream as JSON, keeping `captureTime` and `presentationTime` of every frame when present.
   - On day 4 Prince records five takes with it and commits them to `src/vision/fixtures/` on `l1-vision`: tabla strikes, drumkit strikes, keys strikes, ghost strikes (the hand stops short of the line) and idle hands (no hits). Each strike take carries its labelled crossings: the crossing time interpolated from the full recorded trajectory.
0b. **Day 4: latency spike** (camera → landmark → audio; no gestures, no prediction). Its only job is to measure the numbers that replace the placeholders in `constants.ts`.
   - A standalone dev page, `src/vision/spike/index.html`, served by `npm run dev` and not part of the build. It is one of the approved standalone development pages allowed to create an AudioContext outside `main.ts` (CONTRACTS wiring rule).
   - It tracks landmark 8 and, on each downward crossing of `y = 0.60` (INSTRUMENTS.md §1 crossing test), starts a fixed 10 ms click at `ctx.currentTime`. Per tap it logs to a CSV: `captureTime` and `presentationTime` of the confirming frame when present, the confirmed crossing time (with `FRAME_LAG_MS` at 0) and the click's start time.
   - Prince lines the camera up so `y = 0.60` sits on a real table edge, taps it 30+ times at the rate his camera delivers at 640x480 (60 if it can, else 30), in Chrome and then in Brave, while a phone records one audio file containing both the tap and the click.
   - `src/vision/spike/analyse.ts` (pure function with a test): finds each click onset by cross-correlating the recording with the click waveform and each tap onset by onset detection, pairs them independently of CSV row count using TECH_SPEC §14.4 symmetric matching, reports ambiguous/unmatched references, and outputs signed per-tap latency (click minus tap).
   - Outputs, written into the PR: `PREDICT_HORIZON_MS` = p95 tap-to-heard latency, rounded up to the next 5 ms; `FRAME_LAG_MS[field]` = the mean over taps of (measured latency − (click start − confirmed crossing)) for each field present; which fields each browser gave. Prince merges the numbers into `constants.ts` the same day.
1. `smoothing.ts`: One-Euro filter per landmark.
2. `gestures/strike.ts`: the crossing test, speed and velocity of INSTRUMENTS.md §1, in the image plane. `z` is never part of the test.
3. `layouts.ts`: reads `INSTRUMENTS`; resolves `degree` and `chordTone` to notes with `degreeToMidi` and the key and scale from `transport:state`; switches on `instrument:select`; reads the current instrument through `mirrorInstrument` whenever `transport:state` says `mirrorHands` (INSTRUMENTS.md §1 "Left-handed mirror"), re-resolving on a change, so a flag change takes effect without a reload.
4. `predictor.ts`: fit the last `PREDICT_HISTORY_MS` of smoothed positions with a constant-acceleration model (or a small Kalman filter) and predict the line crossing.
   - When the predicted crossing is at most `PREDICT_HORIZON_MS` after the latest `HandFrame.time`, emit `note:on` with `predicted: true` and `time` = the predicted crossing. Nothing is subtracted from it (CONTRACTS.md "Time").
   - No confirmed crossing within `GHOST_WINDOW_MS` after the predicted time → `note:cancel`.
   - A confirmed crossing that was never predicted → `note:on` at once with `time` = the confirmed crossing (it plays late), outcome `missed-prediction`.
   - One `hit:log` row per hit, with `predictedTime`, `predictedStart`, `reactiveTime` and `confirmedTime` as defined in CONTRACTS.md `HitLog`.
   - Tests run every strike fixture at its recorded rate and decimated to 30 fps (every other frame of a 60 fps take).
5. Prediction flag from `?predict=0|1`, default 1. It changes only when `note:on` is scheduled: with 0, every confirmed crossing plays at once with `time` = the confirmed crossing, while the predictor still runs and logs. Detector, smoothing, layouts and thresholds are identical in both settings.
6. `vision:stats` once per second (FPS, tracking time, time source, prediction flag).
7. Day 16, own PR: `gestures/strum.ts` for guitar (INSTRUMENTS.md §4.4).
8. Day 16, own PR: `gestures/pluck.ts` for sitar, with meend as `note:bend` (§4.5).
9. Day 16, own PR: `gestures/continuous.ts` for theremin (§4.6).
10. Left-handed mirror (INSTRUMENTS.md §1): nothing in the engine switches on the flag itself — `layouts.ts` hands it a mirrored `InstrumentDef` (item 3) and every gesture keeps working on `lineHand`, `Line` and `Rect` as they arrive. Tests replay each two-handed fixture twice: once as recorded, and once with `mirrorHands` true, every landmark's `x` mirrored (`x → 1 - x`) and the handedness labels swapped, which is the same take played left-handed; both runs must give the same notes, bends and `control` values. A third test asserts `mirrorInstrument` is the identity for tabla, drumkit and keys, so the flag can never move a strike pad.

Done when (day 10, strike family): the fixtures give the expected events; predicted times on the strike fixtures land within 15 ms of the labelled crossings at the recorded rate and at 30 fps; ghost fixtures produce `note:cancel`; the idle fixture produces nothing.
Done when (day 16, each of 7-9 on its own): its fixture, recorded by Prince, gives the expected notes and bends within `BEND_TOL_ST`; the theremin's fixture also gives the expected `control` volume values within `VOLUME_TOL`, since volume is the whole job of its second hand; and the mirrored replay of item 10 gives the same notes, bends and `control` values as the take as recorded. Prince adds the instrument to `ENABLED_INSTRUMENTS` only after the corresponding L2 playable-sound and L6 interaction integration checks also pass; otherwise it remains blocked, not removed from final scope (PLAN §5).

---

## L2 Sound (`src/sound/`, `public/samples/**`)

1. `createInstruments(ctx)`: master bus, limiter, per-instrument channel (volume from `control` events). Every node is built on `ctx`: use `Tone.getContext()` when its `rawContext` is `ctx` (true for the live context after `Tone.setContext`, and for the offline context inside `Tone.Offline`), otherwise wrap `ctx` for that rack (`new Tone.OfflineContext(ctx)` for an OfflineAudioContext). Never `new Tone.Context()` for the live path, never `Tone.start()`, never a Tone node at module top level.
2. `startSound(ctx)`: builds the live rack, subscribes it to `note:on/off/cancel/bend`, `control` and `instrument:select` (which calls `rack.load([id])`), and returns it; handle load rejection locally and emit error status, not an unhandled failure. The same instrument-select event may retry a failed load.
3. Scheduling uses `event.time` only, clamped to `ctx.currentTime`; a cancel fades over `GHOST_FADE_MS`; `NoteEvent.gain` applies after the velocity curve.
4. Instruments, each its own PR: by day 10 `tabla`, `drumkit` (exact note per pad, no repitching) and `keys` (sample voices); by day 16 `guitar` (sample voices), `sitar` (sample voices, each note bent by `note:bend`) and `theremin` (Synth with portamento + vibrato). Sample voices play the files on native Web Audio nodes with per-voice pitch, gain and lowpass (`docs/TECH_SPEC.md` §9.2); Tone's `Sampler` is not used, because it cannot bend or filter one sounding note. `vocal` clips play through `rack.playAudio`.
5. Velocity layers as listed per instrument in INSTRUMENTS.md, plus a velocity-to-gain and velocity-to-lowpass curve so soft hits sound soft.
6. Lazy-load per instrument through `rack.load`; decoded buffers are cached and shared with offline racks; the live rack emits `sound:status` (loading, ready, error). Evict rejected buffer promises so a retry fetches failed URLs again; retain ready sets and do not stop other tracks.
7. L2 owns `public/samples/**`, including `public/samples/LICENSES.md`: every sample set listed with source and licence (CC0/CC-BY only), file names exactly as INSTRUMENTS.md §4 and §6. L7 contributes by handing files to L2.

The old "measure and export `outputLatency(ctx)` for L1" task is gone: `clock.ts` already exports it, and the UI and bench call it themselves.

Done when: a dev page (`src/sound/dev.html`, `npm run dev`) plays every instrument from keyboard keys with no clicks or pops, and its "offline render" button renders two bars through `createInstruments` on an OfflineAudioContext and plays the result; a `note:cancel` whose `time` is at or before its note's start produces no sound, and a later one fades to silence over `GHOST_FADE_MS` with no click, both checked in the offline render; samples load within `SAMPLE_LOAD_S` on Prince's connection; a mocked failed fetch/decode for one instrument emits error, a previously ready instrument still sounds, and a re-selection after the failure is removed loads successfully with loading → ready (without retaining a rejected promise).

---

## L3 Studio core + export (`src/studio/`)

1. `transport.ts`: Tone Transport wrapper (Tone's Transport runs on the app context after `Tone.setContext`); BPM, time signature, loop length in bars, metronome with a one-bar count-in; emits `transport:state` on every change, re-anchoring `loopStart` on a BPM change while playing. `setMirrorHands` writes the flag to the project and emits `transport:state`; it changes no stored note and no timing, so it never re-anchors the loop.
2. `tracks.ts`: up to `MAX_TRACKS` tracks; add/remove/mute/volume/rename; one instrument per track; one armed track.
3. `recorder.ts`: while recording, capture `note:on` whose `source` is `'gesture'` or `'keyboard'` and whose instrument is the armed track's (loop playback, hum and beatbox notes are never re-recorded). Store `offset = recordedOffset = (e.time - loopStart) mod loopDuration`; take `duration` from the matching `note:off`; drop a note on its `note:cancel`; add `note:bend` events with a recorded `noteId` to its `bends`. Overdub; one recording pass is one undoable take.
4. `playback.ts`: each loop cycle, emit `note:on` with `source: 'loop'` and `gain` = track volume at `cycleStart + offset` for every unmuted track, its `note:off` at `+ duration`, and `note:bend` for its bends; play vocal clips with `rack.playAudio(buffer, cycleStart + clip.offset, volume)`. Apart from the export, this is the only place loop time becomes context time.
5. `quantize.ts`: snap toward `QUANTIZE_GRID` (60 / bpm / 4 s) with strength 0-1, always computed from `recordedOffset`; the strength is stored on the track.
6. `project.ts`: save/load/list/delete `Project` in IndexedDB, audio Blobs included; autosave after every change; on load, `rack.load()` each distinct instrument the tracks use with independent error handling; a failed set does not erase project data or stop other tracks; `setBpm` rescales stored notes (CONTRACTS.md, under `Project`). `newProject` sets `mirrorHands` to `DEFAULT_MIRROR_HANDS`, and because `Project` gained that field, `migrate.ts` gets the one step TECH_SPEC.md §10 already requires: a record without it loads with `mirrorHands: false`, with the test that section asks for. Restore the last opened project at startup; expose current storage status through CONTRACTS getter and bus; handle unavailable IndexedDB and quota failure as specified in TECH_SPEC §10/§13 without destructive recovery.
7. `export-audio.ts`: render with `Tone.Offline`. Inside the callback: `createInstruments(offlineContext.rawContext)`, load the instruments the tracks use, schedule `loops` cycles of every unmuted track's notes and vocal clips from time 0, plus a 2 s tail. Encode the AudioBuffer as 16-bit stereo WAV with L3's own encoder (Tone has no WAV writer). If `Tone.Offline` cannot host the rack (unverified, review §G), render a plain OfflineAudioContext with `startRendering()`; the contract does not change.
8. `export-video.ts`: `canvas.captureStream(TARGET_FPS)` of the canvas passed to `setExportCanvas`, plus a MediaStreamAudioDestinationNode fed from `rack.output`, into MediaRecorder WebM; plays `loops` cycles from position 0.
9. Implement the `Studio` interface from `src/contracts/api.ts`.

Done when: unit tests cover recorder timing (context time to loop time and back), quantize maths, the BPM rescale and the project round-trip (`idb-keyval` mocked with an in-memory map) including last-opened state and migration; separately inject IndexedDB open rejection and quota rejection, prove current project data remains available and audio export uses it, assert the corresponding storage status and preservation of the last persisted record on write failure; a recorded 4-bar beat loops with no drift after 5 minutes (measured against Transport position); muting a track stops its notes within one `PLAYBACK_WINDOW_S` and unmuting brings them back, a volume change reaches the next `note:on` as its `gain`, and mute, volume and name survive the project round trip; and `exportVideo(1)` returns a WebM that plays in Chrome with both the camera-and-overlay picture and the mixed audio, whose duration matches one loop cycle within one frame at `TARGET_FPS` (played and timed by hand, reported in the PR).

---

## L4 Voice (`src/voice/`)

1. `mic.ts`: uses the stream `main.ts` passes in (voice processing already off). With no usable audio tracks, create no mic nodes, expose level 0 and reject capture operations safely per CONTRACTS; otherwise: a MediaStreamAudioSourceNode on `ctx`, an AudioWorklet that captures samples with their context time, the input level for `level()`, a noise gate.
2. Takes: every recording starts at the next loop start (from `transport:state` `loopStart` and `loopDuration`) and lasts one loop cycle; the transport must be playing; `cancel()` aborts. Each take is shifted earlier by the render lead `ctx.currentTime - perfToAudio(ctx, performance.now())`, read at take start, so it lines up with what the player heard. Mic input latency is not compensated (stated limitation); headphones are assumed and speaker bleed is not removed.
3. `hum.ts`: Basic Pitch (lazy-loaded) → notes → `snapToScale` with the key and scale from `transport:state` → `TrackNote[]` with take time as `offset`; `pitchy` fallback.
4. `beatbox.ts`: onset detection (spectral flux) + classify each onset as kick / snare / hat from low-band energy and spectral centroid; map with `BEATBOX_MAP`; `offset` quantized to `QUANTIZE_GRID`, `recordedOffset` raw.
5. `vocal-take.ts`: record a take into a `VocalClip` (WAV Blob), trimmed so `offset >= 0` and `offset + duration <= loopDuration`.
6. `pitch-correct.ts`: pitchy per 10 ms frame → target `snapToScale` → TD-PSOLA shift in a Web Worker; strength 0-1; returns a new clip and the raw take stays on the track as `rawClip`. Cut fallback (PLAN §5, step 2): plain snap-to-note resampling, no formant work.
7. `lyrics-client.ts`: calls L5's routes using the request and response shapes in `server/README.md`; backs `lyricsAvailable()` and `suggestLyrics()`; preserve demo flag from either route in the result. No upload before a user-triggered Lyrics help action (PRIVACY); configured availability check sends no media or text.
8. Implement the `Voice` interface from `src/contracts/api.ts`.

Fixtures: on day 4 Prince records a hummed C major scale and a beatbox loop (kick, snare and hat at 96 BPM) as WAV and commits them to `src/voice/fixtures/` on `l4-voice`. Tests generate the sine sweep themselves.

Done when: tests on those fixtures give the expected notes for the hummed scale, the expected kick/snare/hat pattern for the beatbox loop, and a corrected sine sweep that lands within 10 cents of target notes; an empty mic stream creates no mic source and safely rejects capture; when lyrics is configured, mocked route responses prove demo propagation, and availability check alone sends no audio/text.

---

## L5 Lyrics server (`server/`, Prince) — optional, lowest priority

1. Cloudflare Worker with `/api/transcribe` (Groq Whisper) and `/api/lyrics` (Groq LLM: suggest cleaner lines, keep meaning, Hindi/Hinglish/English).
2. Rate limit per IP; keys only in Worker secrets.
3. No-keys demo mode: if no `GROQ_API_KEY`, return bundled sample responses so the repo runs without secrets.
4. Client helper `src/voice/lyrics-client.ts` is written by L4 against this route's request/response shapes, documented in `server/README.md`.

Done when: `wrangler dev` serves both routes; demo mode works with no keys, answering with the bundled suggestions and `demo: true`; and, if claiming live lyrics service readiness, with `GROQ_API_KEY` set in the local dev session, `/api/lyrics` returns suggestions for one approved non-private pasted line (record sanitized result in PR). Without a key, live upstream is UNVERIFIED, not a failed no-keys demo; only demo readiness may be claimed.

---

## L6 UI (`src/ui/`, `src/styles/`)

1. Studio shell: camera view with hand overlay as the hero, instrument picker (only `ENABLED_INSTRUMENTS`), track lanes with notes drawn on a timeline, transport bar (play, record, tempo, key, scale, loop bars, metronome, left-handed mirror through `studio.setMirrorHands`). Each track lane carries its own name field, mute button and volume slider, calling `renameTrack`, `setMuted` and `setVolume`.
2. Hand overlay draws the current instrument's lines and rects from `src/contracts/instruments.ts`, with computed note names for keys, guitar and sitar, and lights a pad or string on `note:on`; when `transport:state` says `mirrorHands` it draws `mirrorInstrument(def)`, the same call L1 resolves hits from, so the drawn lines and the firing lines can never disagree. Calls `studio.setExportCanvas` with the camera + overlay canvas when available; without camera, expose audio export only.
3. Panels: hum, beatbox, vocal take with pitch-correct slider, lyrics (hidden when `voice.lyricsAvailable()` is false, and labelled "demo" when the response says `demo: true`), export (downloads the Blob from `exportAudio` / `exportVideo`), projects. Hum and beatbox results go to a track with `studio.addNotes`; takes with `studio.setClip`.
4. Keyboard/mouse fallback for every enabled instrument (for no-camera use and testing): `note:on` / `note:off` with `source: 'keyboard'`, `time = perfToAudio(ctx, event.timeStamp)`, note numbers from INSTRUMENTS.md.
5. Debug panel (`?debug`): FPS, tracking time and time source from `vision:stats`; output latency from `outputLatency(ctx)`; prediction on/off (display only: reload with `?predict=0` to switch).
6. Sample loading states from `sound:status`; disable play on the failing instrument while keeping its Retry action and other instruments available. Retry emits `instrument:select` again. Show storage recovery using `studio.getStorageStatus()` on mount and `storage:status` thereafter (initial read plus events).
7. Dark and light themes as CSS variables, no hard-coded colours in components; readable type, weight capped at 600; the first-run start screen, exported as `showStart(root)` (CONTRACTS.md "Module entry points"), owned by L6: it displays PRIVACY §5 copy and resolves an explicit StartMode on either start choice, before `mountUI` runs; `main.ts` then creates the AudioContext and requests devices only in device mode. `mountUI` receives `media` and switches to keyboard/audio-only without a camera, disables voice/lyrics without a microphone, and uses the documented storage and sample error states.
8. Design bar: studio-quality, not template-tier. If the account has access, read and follow `impeccable`, `premium-frontend-rules`, `frontend-design` skills.

Done when: the full flow works by mouse with stubbed vision/voice; `npm run test:e2e` loads the page in Chromium, clicks Start, then clicks through record → play → export; muting a track and moving its volume slider change what is heard and what the lane shows, and a renamed track keeps its name after a reload; with the lyrics route in demo mode the panel shows its suggestions labelled demo, and with no `VITE_LYRICS_API_URL` the panel is absent; and tests with `media` stubbed cover a refused camera (keyboard mode plays, records, loops and exports audio, with voice panels enabled and video export hidden), a refused microphone (hum, beatbox, vocal and lyrics disabled with their reason while playing, looping and existing-content export work), both refused and explicit keyboard-only (audio studio functional, no prompts on explicit keyboard start verified by L0). A separate test simulates the sample error/loading/ready states and Retry event, preserving other instrument behaviour. Storage UI tests cover memory/quota status and export affordance; a browser smoke test saves a project with representative notes, track settings and a permitted fixture clip, reloads the actual IndexedDB-backed page, and verifies restored project contents, not only an in-memory mock. Test the configured lyrics demo badge and route-unavailable/no-URL paths separately. All gates reference TECH_SPEC §14 and PRD US-3, US-5, US-16–18.

---

## L7 Bench + report (`bench/`, `docs/report/`) — Vraj, Prince as backup, off the critical path

1. `bench/`: `?bench` mode records every discrete `hit:log` and `vision:stats` row to a downloadable CSV with both latency columns; report signed/absolute onset metrics, direct unmatched counts and diagnostic predictor outcomes using TECH_SPEC §12.2. Theremin evaluation uses continuous controls, not hit:log.
2. External ground truth for strikes: follow TECH_SPEC §14.4 and FIXTURES §6, using one independent recording per audible run, symmetric signed pairing and explicit unmatched/ambiguous reference accounting. L7 writes the full `docs/report/latency-method.md` from that specification and verified hardware setup before measuring.
3. Record both conditions directly in separate matched/alternated runs of the same session, with mode tags and same conditions. Self-reported counterfactual scheduling estimates may appear only in a separate diagnostic column. For guitar/sitar, report independent crossing-to-heard timing only if synchronized A/V reference and crossing labels pass verification; otherwise use fixture results and NOT MEASURED for acoustic timing. Theremin checks continuous pitch/volume and hand-loss behaviour, no hit prediction or strike metrics.
4. Hand any sample files collected or recorded to L2, which owns `public/samples/**`.
5. Extra takes beyond the committed fixtures: more landmark takes for L1, more voice takes for L4.
6. Report and slides skeleton in `docs/report/` by day 5, filled continuously from lane PR descriptions. Maintain [devlog.md](report/devlog.md) from actual merged PRs, attribution and verification evidence (Prince backup); distinguish directly measured results, estimates and unverified claims.

Done when: CSV export works against the L1 stub; the analyser passes signed/early/late/ambiguous/unmatched synthetic cases in TECH_SPEC §14.4; summary distinguishes direct observations from counterfactual estimates and omits strike metrics for theremin; `latency-method.md` is written and the report skeleton exists by day 5. Real benchmark results are separately recorded at the scheduled checkpoint.

---

## Integration checkpoints (Prince)

- Day 4: merge the spike's numbers into `constants.ts`; landmark and voice fixtures committed.
- Day 10: merge everything green. Check: tabla, drumkit and keys play end to end by hand with prediction on, record, and loop.
- Day 16: merge guitar, sitar and theremin one PR at a time as each passes; add each to `ENABLED_INSTRUMENTS` on merge. A delayed required instrument stays disabled until it passes; open a blocker and preserve all six as required final scope (PLAN §5).
- Days 17–22: merge remaining passing work and resolve blockers; check full approved flow, every required instrument, and each retained optional feature. Main smoke deployment is not a final release declaration.
- Day 23-26: record independent paired-condition strike runs according to TECH_SPEC §12.2/§14.4 and FIXTURES §6; evaluate guitar/sitar and theremin by their stated methods. Freeze measured results and explicit NOT MEASURED limitations for the report; never claim a counterfactual or fixture-derived timestamp as observed acoustic evidence.
