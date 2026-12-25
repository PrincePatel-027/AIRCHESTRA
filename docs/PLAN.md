# Airchestra — Project Plan

Final project name: Airchestra — A Computer Vision-Based Gesture-Controlled Virtual Music Studio.

## 1. What it is

A browser music studio you play with your hands and your voice, using only a webcam and a mic.

- Play instruments in the air: tabla, drum kit and keys first (working end to end by day 10), then guitar, sitar and theremin (by day 16). The initial day-10 scaffold candidates support integration/testing; subsequent instruments are enabled independently after checks. Any failing candidate is disabled before an ordinary preview/demo, with a blocker; all six remain required for the final project.
- The app aims to reduce perceived onset delay by predicting discrete hits from hand motion. The effect is measured, not assumed; theremin control is continuous and does not use prediction.
- Build a song in layers: record a loop, it repeats, play the next part over it.
- Hum a tune and it becomes notes on any instrument.
- Beatbox a rhythm and it becomes a drum track.
- Sing a vocal take; the app pitch-corrects it to the song's key and suggests lyric cleanup.
- Export the finished track as audio, or as video with the hand overlay.

Type: final year project, working product. Duration: 1 month. Built by Prince and Vraj in staggered parallel lanes with one hour/day per person (30 days, 60 total human-hours including review/testing). Prince owns contracts, review and every merge after independent counterpart review (owners per lane in `docs/TASKS.md`). The [team operating plan](execution/TEAM.md), [daily targets](execution/SPRINT_30D.md) and [copy-paste prompts](execution/AGENT_PLAYBOOK.md) implement this schedule; targets are aggressive, not guaranteed.

## 2. Why it is not another "air piano"

A market check on 2026-12-24 (3 web searches, not a full study) found many GitHub air guitar / air piano clones, ten-plus browser "gesture synth" sites, and air tabla/santoor on PlayTheNote. The limited scan identified examples that trigger sound after detecting a fingertip crossing or zone entry. It did not test every project, establish universal behaviour, or measure their latency. The following contrasts are design targets, not verified comparisons with every competitor:

| Typical patterns in reviewed examples (not universal) | Airchestra design target |
|---|---|
| Reactive triggering after detection; latency unmeasured in the examples | Hit prediction schedules sound toward the intended crossing; direct on/off latency evaluation is planned |
| Touch a zone = one fixed note | Velocity sets loudness, strums, plucks, sitar-style meend (pitch slide), theremin |
| Play only | Multitrack loop studio with quantize, tempo and key |
| Hands only | Hum-to-melody, beatbox-to-drums, vocal take with pitch correction, lyric cleanup |
| Nothing to keep | Save projects, export audio and video |

The subsequent [related-work review](report/related-work.md) is a bounded literature search. Novelty and specific literature claims remain qualified; verify sources marked UNVERIFIED before citing them in the report.

## 3. Architecture

Everything runs in the browser except the optional lyrics route.

```
 webcam ──► vision/  HandLandmarker ─► GestureEngine ─► Predictor ─┐
                                                                    │ NoteEvent (audio-clock time)
 mic ─────► voice/   hum→notes, beatbox→drums, vocal take ─────────┤
                                                                    ▼
                               contracts/bus  (typed event bus)
                                                                    │
            studio/  Transport · Tracks · LoopRecorder · Quantize ◄─┤
                                                                    ▼
            sound/   AudioEngine · Instruments (sample voices, Tone.js Synths) ─► speakers
            studio/  Export (offline render → WAV, canvas+audio → WebM)
            ui/      Studio shell, camera view, track lanes, pickers
 server/  (optional) /api/transcribe (Groq Whisper) · /api/lyrics (LLM) — no-keys demo mode
```

### One clock rule

The AudioContext clock is the only clock. `docs/CONTRACTS.md` "Time" defines its two domains: context time for everything live, loop time only for stored notes.

- Camera frames do not arrive with a usable timestamp: `performance.now()` read inside a frame callback is when the callback ran, after capture and decode, so it hides part of the latency this project measures. The tracker runs from `requestVideoFrameCallback`, takes the frame's `captureTime` (or `presentationTime` when that is absent), subtracts the lag measured for that field on day 4, and converts the result with `contracts/clock.ts` before emitting anything.
- `perfToAudio` returns the context time that is heard at a given wall-clock moment, so output latency is already compensated. Nothing subtracts it a second time.
- Tone.js runs on the app's own AudioContext: `main.ts` calls `Tone.setContext(ctx)` before any Tone node exists, so every Tone time and every `NoteEvent.time` is on the same clock.
- Nobody schedules sound with `setTimeout`. Without this, beats drift audibly.

### Hit prediction (the core contribution)

1. Track each fingertip over the last `PREDICT_HISTORY_MS` milliseconds (a time window, so it holds at 60 and at 30 fps).
2. Fit position with a constant-acceleration model (or a small Kalman filter).
3. If the predicted path crosses the instrument's line within `PREDICT_HORIZON_MS`, schedule the note at the predicted crossing time. That time is already heard-time, so no output latency is subtracted.
4. If the hand stops short (no confirmed crossing within `GHOST_WINDOW_MS`), fade the note out fast: ghost-note suppression.
5. Log predicted, reactive and confirmed times for every hit; with the external recording below, this is the report's data.

`PREDICT_HORIZON_MS` is measured, not chosen. An arbitrary horizon can be too short or too long for the actual pipeline; on day 4 a latency spike (camera → landmark → audio, no gestures) measures the real tap-to-heard latency on Prince's laptop and the horizon becomes its p95. Until then `constants.ts` holds a placeholder. Capture is 640x480 at 60 fps, with 30 fps as the fallback for cameras that cannot do 60.

Metrics and definitions live in [TECH_SPEC.md §12.2](TECH_SPEC.md#122-latency-and-outcome-metrics-measured-l1-and-l7); method in [§14.4](TECH_SPEC.md#144-cross-correlation-latency-method). The primary comparison uses absolute onset error, with signed error (early/late), unmatched events, and predictor outcomes reported alongside it.

- Strike instruments: a single external audio recording per run contains the acoustic tap and actual synthesised sound; report signed timing in both directions. The acoustic tap is a reference proxy, not a subjective perception study.
- Prediction off (`?predict=0`) changes only the scheduling strategy. Capture separate, actually audible on/off runs within matched test sessions, alternating condition order; same setup, instrument, task and build. The primary report compares directly measured arms, not a calculated inaudible arm. `hit:log` is diagnostic; any derived counterfactual estimate remains separate and clearly labelled.
- Guitar and sitar: use labelled fixtures and, if external audio/video synchronization and crossing annotation are demonstrably valid, a separate crossing-to-heard comparison; otherwise mark acoustic latency NOT MEASURED. Theremin has no discrete hit or prediction arm: use continuous-control fixture and audible response checks, not strike-onset statistics. No unvalidated extension of the strike method.

## 4. Stack

| Need | Choice |
|---|---|
| Build | Vite + TypeScript (strict), npm |
| Hand tracking | `@mediapipe/tasks-vision` HandLandmarker, VIDEO mode, GPU delegate, 2 hands, driven by `requestVideoFrameCallback`; 640x480 at 60 fps, 30 fps fallback |
| Audio | Tone.js on the app's AudioContext via `Tone.setContext` (Transport, Synths, `Tone.Offline` render); sample voices on native Web Audio nodes; own WAV encoder |
| Hum → notes | `@spotify/basic-pitch` (TF.js); fallback `pitchy` + note segmentation |
| Pitch detection for correction | `pitchy` (McLeod pitch method) |
| Pitch shifting | own TD-PSOLA in a Web Worker; fallback plain snap-to-note resampling |
| Storage | IndexedDB via `idb-keyval` |
| Tests | Vitest (logic, every lane); Playwright lane check for L6 and integrated deployment check on main (TECH_SPEC §16) |
| Optional server | Cloudflare Worker, Groq Whisper + Groq LLM; no-keys demo mode returns bundled sample results |
| Hosting | Cloudflare Pages (static) |

Browser target: Brave and Chrome on desktop. Brave allows `getUserMedia` mic and camera; only the Web Speech API is blocked, and Airchestra does not use it.

## 5. Schedule (30 days)

| Days | Work | Milestone |
|---|---|---|
| 1-2 | L0: scaffold, contracts, bus, clock, constants, instruments data, stub modules (Prince) | `main` builds; every lane can start against stubs |
| 3-16 | L1-L7 staged/staggered on their own branches under the two-person schedule | Applicable staged gates pass; independent paths parallel, dependent slices wait for verification |
| 4 | Latency spike (L1 + Prince); landmark and voice fixtures recorded | Measured `PREDICT_HORIZON_MS` and `FRAME_LAG_MS` merged into `constants.ts` |
| 5 | Report skeleton (L7) | Report filled continuously from PR descriptions from here on |
| 10 | Mid-point merge of whatever is green | tabla, drum kit and keys work end to end: hand → predicted sound → loop |
| 16 | guitar, sitar, theremin, one PR each | Enable each as it passes. A delayed instrument remains required and blocked until it passes. |
| 17-22 | Integration on `main`, cross-lane bugs and outstanding required instruments | Full approved flow; record blockers rather than call missing required features complete |
| 23-26 | Bench runs with the external recording, tuning prediction | Report numbers final |
| 27-30 | Polish, demo video, report, slides, buffer | Submission target; completion is conditional on final required gates |

Cut order if a lane slips, first item cut first:

1. Lyric cleanup (L5 and the lyrics panel).
2. Pitch correction drops to its fallback: plain snap-to-note resampling, no TD-PSOLA or formant work.
3. Beatbox-to-drums.
4. Video export.

Hit prediction is never cut; if it underperforms, keep it switchable and report the measured numbers honestly. Only Prince may activate an item of the above cut order, with a recorded decision and synchronized UI/tests/report. All six instruments remain mandatory. Day 10/day 16 are staged integration targets, not scope exclusions: a failing instrument remains disabled only until its required L1/L2/L6 integration checks pass. The initial three scaffold candidates are not a verification claim; retain/enable candidates on Prince-controlled integration revisions for testing and disable failures before ordinary previews/demos. A development preview may contain fewer enabled instruments; label it incomplete. Final project release/submission is not declared complete unless all six are enabled and verified; if time expires, report the incomplete state and outstanding blockers rather than silently cutting an instrument. The CI deployment smoke gate is a technical preview gate, not proof that all final criteria passed (TECH_SPEC §16).

## 6. Risks

| Risk | Mitigation |
|---|---|
| Prediction too noisy, ghost notes | Ghost window fade, horizon set from the day-4 measurement, on/off toggle, report honestly |
| Prediction constants are placeholders until day 4 | The latency spike replaces them on day 4; each lives in one place in `constants.ts`, so a change is one edit |
| Six instruments in one month | tabla, drum kit and keys by day 10; guitar, sitar and theremin by day 16; each ships on its own through `ENABLED_INSTRUMENTS` |
| Lanes drift from each other | Contracts and `docs/INSTRUMENTS.md` frozen on day 2; changes only through Prince |
| MediaPipe slow on weak laptops | GPU delegate, 640x480 input, 60 fps requested with a 30 fps fallback and millisecond windows, frame skipping; measure FPS and show it in a debug panel |
| Sample licensing | Only CC0/CC-BY samples with source logged in `public/samples/LICENSES.md` (owned by L2), or recorded by the team |
| TD-PSOLA artifacts | Correction strength slider; fallback to plain snap-to-note resampling with no formant work (cut step 2) |
| Basic Pitch model size / load time | Lazy-load on first hum; `pitchy` fallback |
| Integration crunch | Day-10 mid-point merge is mandatory |
