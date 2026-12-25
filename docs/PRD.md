# Airchestra: product requirements

What Airchestra is for, who it is for, and what has to be true for a user before it ships. Scope, cut order, schedule and risks are [PLAN.md](PLAN.md) and are linked, never restated ([PLAN.md §1](PLAN.md#1-what-it-is), [§2](PLAN.md#2-why-it-is-not-another-air-piano), [§5](PLAN.md#5-schedule-30-days), [§6](PLAN.md#6-risks)). Every number with a unit belongs to [TECH_SPEC.md §12](TECH_SPEC.md#12-numbers-with-units); this file cites its names and never gives a value of its own. Contracts are [CONTRACTS.md](CONTRACTS.md) and [INSTRUMENTS.md](INSTRUMENTS.md).

**Acceptance criteria here are user-visible outcomes only, and the "done when" lines in [TASKS.md](TASKS.md) stay the only PR gate** (answers DECISIONS finding 22). Every criterion below identifies its relevant TASKS "done when" clause(s). A user-visible outcome with no such line is not given a gate here: it is a change request below.

Findings answered: 22 (one source of acceptance), 26 (screen inventory), 27 (metrics cite TECH_SPEC names), 28 (link to PLAN), 29 (change requests first). Findings 35, 36, 45 and 46 are answered in [PRIVACY.md](PRIVACY.md) and [report/related-work.md](report/related-work.md); 30, 31, 33, 34, 37 and 38 target `README.md`, `docs/design/mockup-studio.html`, [SAMPLES.md](SAMPLES.md), [FIXTURES.md](FIXTURES.md), `docs/report/devlog.md` and `docs/TROUBLESHOOTING.md`, which this file does not write.

## Contract change requests: all six accepted

Answers DECISIONS finding 29. Writing this PRD turned up six user-visible outcomes that no TASKS.md "done when" line gated. Prince accepted all six on 2026-12-24, and they are recorded, with the files each one changed and the reasoning, in [DECISIONS.md, "PRD change requests"](DECISIONS.md#prd-change-requests-from-docsprdmd-accepted-2026-12-24) as P1 to P6. These six historical requests were accepted in that pass. The later Round 1 consistency decisions in [DECISIONS.md](DECISIONS.md) supersede affected startup, verification and benchmark wording; §§3–7 now cite the updated gates.

| Raised as | Accepted as | The gate it now has |
|---|---|---|
| CCR-P1, video export had no "done when" line anywhere | P1 | TASKS L3 done-when: `exportVideo(1)` plays in Chrome with the camera-and-overlay picture and the mixed audio, its duration within one frame at `TARGET_FPS` of one loop cycle |
| CCR-P2, the lyrics feature had no user-visible gate | P2 | TASKS L5 done-when (demo answer, plus one real call with a key) and L6 done-when (panel labelled demo; absent with no `VITE_LYRICS_API_URL`) |
| CCR-P3, the refused-device paths were untested | P3 | TASKS L6 done-when: one camera-refused and one microphone-refused test with `media` stubbed |
| CCR-P4, theremin volume sat outside the day-16 gate | P4 | TASKS L1 day-16 done-when: `control` volume within `VOLUME_TOL`, bends within `BEND_TOL_ST` |
| CCR-P5, left-handed players could not swap hands | P5 | `mirrorHands` in CONTRACTS, the mirror rule in [INSTRUMENTS.md §1](INSTRUMENTS.md#1-coordinates-and-shared-rules), the mirrored-replay test in TASKS L1.10 and the day-16 done-when |
| CCR-P6, track mute, volume and rename had no gate | P6 | TASKS L3 done-when (silence within one `PLAYBACK_WINDOW_S`, and the round trip) and L6 done-when (the lane, and the name after a reload) |

P5 is the only one that changed the product rather than the gates: Airchestra now has a left-handed mirror, a project setting that is off by default, which swaps the hand roles and mirrors the geometry of guitar, sitar and theremin and leaves the hand-agnostic instruments alone. It is in the feature list and the edge-case table below.
## 1. The problem and who has it

Playing an instrument needs the instrument. A keyboard, a drum kit or a tabla set costs money, takes space and cannot travel; a MIDI controller needs a computer it is already plugged into. Software instruments solve the sound and not the playing: a mouse and a QWERTY keyboard have no velocity, no strum and no two hands.

Three groups feel this:

- **People who want to play and own nothing.** A laptop with a webcam is the instrument they already have.
- **Learners of Indian percussion.** Tabla practice is mostly bol repetition. A student without a set, or without a set they can play at night, practises on a table and hears nothing back.
- **Creators making short pieces.** A loop, a hummed melody over it, a sung line, an export. The ritual of a DAW is heavier than the idea.

The motivating gap is reactive zone-triggering and limited studio workflows observed in some examples ([PLAN.md §2](PLAN.md#2-why-it-is-not-another-air-piano)). Airchestra aims to add predictive timing and production workflows; the reviewed examples were not independently latency-benchmarked and the claim is not universal. Why "after the hand lands" is a real problem rather than a detail, and how late is too late, is the perception literature in [report/related-work.md](report/related-work.md) (answers finding 45).

## 2. Personas

| Persona | Who | What they do in Airchestra | What makes them leave |
|---|---|---|---|
| **Aarav, 19, hostel room, no instrument** | First-year student, plays nothing, has a laptop | Opens the page, taps the air over the drum pads, records four bars, plays it to a friend | A sound that arrives late, or a page that asks for three permissions before showing anything |
| **Meera, 24, learning tabla** | Two years of lessons, no set at home | Picks tabla, plays na / tin / ta / ge / ke against the metronome, loops a simple theka | Wrong bol for the stroke she played, or strokes that drop when she speeds up |
| **Rishi, 27, makes short videos** | Writes hooks, no studio | Loops keys, hums a melody onto a second track, sings a line and pitch-corrects it, exports audio and a video with his hands on screen | No way to keep the project, or an export he cannot post |
| **The examiner** | Sees it once, for ten minutes | Watches the demo, asks what was measured and who wrote it | An unmeasured claim, or a contribution that is only a demo |

The examiner is listed as a persona on purpose: this is a final-year project, and the viva is a use case with its own screen (the debug panel) and its own deliverable (the report).

## 3. Features, by area

Every feature below is in scope. Nothing here proposes cutting anything; if a lane slips, the order is [PLAN.md §5](PLAN.md#5-schedule-30-days) and nothing else.

**Play**
- Six instruments: tabla, drumkit and keys (day 10), guitar, sitar and theremin (day 16), enabled independently through `ENABLED_INSTRUMENTS` as checks pass; all six mandatory for final completion ([INSTRUMENTS.md](INSTRUMENTS.md), [CONTRACTS.md `constants.ts`](CONTRACTS.md#constantsts)).
- Four ways of playing: strike, strum, pluck with meend, continuous ([INSTRUMENTS.md §1](INSTRUMENTS.md#1-coordinates-and-shared-rules)).
- Hit prediction, on by default, switchable with `?predict=0` ([PLAN.md §3](PLAN.md#hit-prediction-the-core-contribution)).
- Velocity from hand speed; soft hits sound soft (TASKS L2.5).
- Camera view with a hand overlay as the hero, pads and strings lighting as they sound (TASKS L6.1, L6.2).
- Keyboard and mouse fallback for every enabled instrument (TASKS L6.4).
- Debug panel behind `?debug` (TASKS L6.5).

**Loop studio**
- Transport: play, record, tempo, time signature, loop length in bars, key, scale, metronome with a count-in (TASKS L3.1).
- Up to `MAX_TRACKS` tracks, one instrument each, add, remove, rename, mute, volume, arm (TASKS L3.2).
- Loop recording with overdub; one pass is one undoable take (TASKS L3.3).
- Quantize toward `QUANTIZE_GRID` with a strength, always from `recordedOffset`, so strength 0 restores what was played (TASKS L3.5).
- Track lanes drawing the notes on a timeline (TASKS L6.1).

**Voice**
- Hum a melody, get notes on any instrument, snapped to the project key and scale (TASKS L4.3).
- Beatbox a bar, get kick, snare and hat on drumkit or tabla (TASKS L4.4, [INSTRUMENTS.md §5](INSTRUMENTS.md#5-beatbox-classes-to-notes-beatbox_map-used-by-l4)).
- Record a vocal take that starts on a loop start (TASKS L4.5).
- Pitch-correct the take toward the key and scale, with a strength slider, keeping the raw take (TASKS L4.6).
- Lyric cleanup through the optional route; the panel is absent when the route is not there (TASKS L5, L6.3).

**Export**
- Audio: WAV, chosen number of loops, rendered offline (TASKS L3.7).
- Video: WebM of the available camera-and-overlay canvas with the song (TASKS L3.8); without camera, offer audio export only.

**Projects**
- Save, list, load and delete projects in IndexedDB, vocal audio included, autosaved after every change (TASKS L3.6, [TECH_SPEC.md §10](TECH_SPEC.md#10-storage-indexeddb)).

**First run**
- One start screen that explains local processing and the optional lyrics exception before any device request; Start playing and Use the keyboard instead are explicit choices (CONTRACTS wiring, TASKS L0/L6.7). Exact words: [PRIVACY.md §5](PRIVACY.md).
- Dark and light themes, type weight capped, no hard-coded colours (TASKS L6.7).
- Sample loading states and per-instrument failures that do not take the page down (TASKS L2.6, L6.6, [TECH_SPEC.md §13](TECH_SPEC.md#13-error-handling)).

### Screen inventory

Answers DECISIONS finding 26: the flat list the design document styles, as the review's fix asked, with the module that owns each ([TECH_SPEC.md §9.5](TECH_SPEC.md#95-ui-srcui-srcstyles)).

| Screen or panel | File | Shows |
|---|---|---|
| Start screen | `start-screen.ts` | What the camera and mic are for, the privacy lines, the start click |
| Studio shell | `shell.ts` | Layout, theme, everything below |
| Camera hero with hand overlay | `camera-view.ts`, `overlay.ts` | Mirrored video, instrument lines and rects, pad lights |
| Instrument picker | `picker.ts` | `ENABLED_INSTRUMENTS` only |
| Transport bar | `transport-bar.ts` | Play, record, tempo, key, scale, loop bars, metronome, left-handed mirror |
| Track lanes | `track-lanes.ts` | Per track: editable name, instrument, notes on a timeline, arm, mute, volume |
| Hum panel | `panels/hum.ts` | Record a hum, place the notes on a track |
| Beatbox panel | `panels/beatbox.ts` | Record a bar, choose drumkit or tabla |
| Vocal panel | `panels/vocal.ts` | Record a take, correction strength, keep or drop |
| Lyrics panel | `panels/lyrics.ts` | Transcript and suggestions; absent when the route is not reachable |
| Export panel | `panels/export.ts` | Loops, export audio, export video |
| Projects panel | `panels/projects.ts` | New, open, rename (pending R2-01 contract decision), delete, last opened |
| Keyboard fallback | `keyboard.ts` | Key-per-pad for the current instrument |
| Debug panel (`?debug`) | `debug-panel.ts` | FPS, tracking time, time source, output latency, predict flag, missed frames |
| Credits | `credits.ts` | Sample licences, MediaPipe, hand model, Basic Pitch |

The candidate [design specification](design/DESIGN.md) styles this inventory. Existing-project rename lacks a contracted API; see R2-01 in [DECISIONS](DECISIONS.md#priority-0-round-2-onboarding-and-design-2026-12-24). No requirement or acceptance gate is silently removed.

The review's inventory also named a loading intro. Airchestra does not have one: the start screen is the wait, because the model and the first sample set load behind it, and `BUDGET_COLD_START_S` is the target for that wait.

## 4. User stories and acceptance criteria

Each criterion is what a user can see or hear, and names the one TASKS.md "done when" line that gates it. Thresholds are TECH_SPEC §12 names, never values.

### Play

**US-1. As Aarav, I tap the air over a pad and hear that pad.**
- Each pad or string sounds the note its geometry says, with no click or pop, for every enabled instrument. → *L2 done-when: the dev page plays every instrument from keyboard keys with no clicks or pops.*
- A movement slower than the speed floor, or outside a pad's `x` range, makes no sound; a hand held still makes no sound. → *L1 day-10 done-when: the fixtures give the expected events; the idle fixture produces nothing.*
- Hitting harder is louder and brighter than hitting softly. → *L2 done-when (same dev page clause; the curves are TASKS L2.5).*

**US-2. As Meera, the sound arrives when my hand arrives, not after it.**
- On the recorded strike takes the sound is scheduled within `STRIKE_PREDICT_TOL_MS` of the labelled contact, both at the rate the camera recorded and at `FALLBACK_FPS`. → *L1 day-10 done-when: predicted times land within 15 ms of the labelled crossings at the recorded rate and at 30 fps.*
- A hand that stops short of the surface does not leave a note hanging. → *L1 day-10 done-when: ghost fixtures produce `note:cancel`.*
- The report uses direct signed and absolute onset measurements against external reference data; fixture timing alone does not establish acoustic delay or competitor performance.

**US-3. As Rishi, I switch instruments without losing what I recorded.**
- The picker offers exactly the enabled instruments, and choosing one loads its sounds while the song keeps playing. → *L6 done-when: the full flow works by mouse with stubbed vision and voice.*
- An instrument whose samples fail is unavailable with a Retry action; ready instruments and the project remain usable. → *L2 done-when: injected sample failure, independent ready playback, successful retry; L6 done-when: error/loading/ready UI and Retry event verification.*

**US-4. As Meera, a sitar meend bends the note I plucked, and a strum plays six strings in order.**
- Each of guitar, sitar and theremin appears in the picker only once its own recorded take gives the expected notes, bends and, for the theremin, volume. → *L1 day-16 done-when: its fixture gives the expected notes and bends within `BEND_TOL_ST`, the theremin's also its `control` volume within `VOLUME_TOL`, and the mirrored replay matches; Prince enables the instrument after its L1/L2/L6 integration checks pass; PLAN §5 governs staging and final scope.*
- Bends recorded into a loop play back with the note. → *L3 done-when: the BPM rescale covers `bends[].at`; recorder timing tests.*

**US-5. As a user with no camera, I can still play.**
- Every enabled instrument is playable from the keyboard, with the same note numbers. → *L6 done-when: the full flow works by mouse with stubbed vision and voice.*
- With the camera refused, keyboard mode opens, granted microphone features remain enabled, and camera video export is hidden. → *L6 done-when: camera-refused test; L0 done-when: independent device requests.*

### Loop studio

**US-6. As Aarav, I record four bars and they repeat without drifting.**
- A recorded 4-bar beat still lines up after five minutes of looping. → *L3 done-when: a recorded 4-bar beat loops with no drift after 5 minutes.*
- Notes land where they were played: the stored loop position round-trips. → *L3 done-when: unit tests cover recorder timing (context time to loop time and back).*

**US-7. As Rishi, I layer parts on top of each other.**
- Recording again on an armed track adds to it instead of replacing it, and one pass is one undo. → *L3 done-when: unit tests cover recorder timing.*
- Muting a track takes it out of what I hear, its volume slider changes its level, and a track I renamed keeps that name. → *L3 done-when (P6): muting stops a track's notes within one `PLAYBACK_WINDOW_S`, a volume change reaches the next `note:on` as its `gain`, and mute, volume and name survive the project round trip; L6 done-when (P6): the lane and what is heard change, and a renamed track keeps its name after a reload.*

**US-8. As Meera, I tighten my timing without losing my feel.**
- Pulling quantize up snaps notes toward the grid; pulling it back to zero gives exactly what was played. → *L3 done-when: quantize maths.*

**US-9. As Rishi, I change tempo or key after recording and nothing breaks.**
- Changing tempo keeps every note in the same musical place, and the loop keeps playing from where it was. → *L3 done-when: the BPM rescale and the project round-trip.*
- Changing key or scale changes what keys, guitar and sitar sound, and what a hum snaps to, with no reload. → *L4 done-when: the hummed scale gives the expected notes (through `snapToScale`).*

### Voice

**US-10. As Rishi, I hum a melody and get notes.**
- A hummed scale comes back as that scale's notes on the chosen instrument's track. → *L4 done-when: tests on those fixtures give the expected notes for the hummed scale.*

**US-11. As Aarav, I beatbox a bar and get a drum pattern.**
- Mouth kick, snare and hat become the mapped drumkit or tabla notes, on the grid. → *L4 done-when: the expected kick/snare/hat pattern for the beatbox loop.*

**US-12. As Rishi, I sing a line and it lands in tune.**
- A corrected take sits within `PITCH_CENTS_TOL` of the scale notes, and the raw take is still there if I prefer it. → *L4 done-when: a corrected sine sweep lands within 10 cents of target notes.*
- Correction never replaces the original: `rawClip` stays on the track. → *L3 done-when: the project round-trip (both clips are stored).*

**US-13. As Rishi, I ask for cleaner words for what I sang.**
- With no route configured or reachable, the panel is absent; with demo data it labels the suggestions demo. → *L4 done-when: demo result propagation and content-free health probe; L5 done-when: bundled demo and conditional live-key check; L6 done-when: demo label and no-URL/unreachable route.*

### Export

**US-14. As Aarav, I download the song as audio.**
- Exporting writes a WAV file the browser downloads, containing the unmuted tracks for the chosen number of loops. → *L6 done-when: `npm run test:e2e` loads the page in Chromium, clicks Start, then clicks through record → play → export.*

**US-15. As Rishi, I download a video with my hands on screen.**
- The downloaded WebM plays in Chrome with my hands on screen and the song's audio, and it is one loop long, not a second more. → *L3 done-when (P1): `exportVideo(1)` plays in Chrome with the camera-and-overlay picture and the mixed audio, its duration matching one loop cycle within one frame at `TARGET_FPS`.* Behaviour is TASKS L3.8 and [TECH_SPEC.md §7.4](TECH_SPEC.md#74-video-export-export-videots-l3).

### Projects

**US-16. As Meera, my song is still there tomorrow.**
- Closing the tab and reopening the page restores the last project with its tracks, takes and settings. → *L3 done-when: round-trip/last-opened and migration tests; L6 done-when: actual browser IndexedDB reload with representative notes, settings and fixture clip.*
- When storage is unavailable or full, keep the current project in memory, show the correct status and allow export; do not silently overwrite stored data. → *L3 done-when: injected open/quota failures, state and preservation tests; L6 done-when: memory/quota status UI and export; [TECH_SPEC.md §13](TECH_SPEC.md#13-error-handling).*

### First run

**US-17. As anyone, I know what the camera and the mic are for before the browser asks.**
- The first screen explains device permissions and optional content transfer. Start playing requests supported devices independently only after selection; choosing keyboard instead requests neither. → *L0 done-when: startup request tests and manual browser check; L6 done-when: keyboard-only flow.*
- The words are [PRIVACY.md §5](PRIVACY.md); the entry point is [DECISIONS.md R1-01](DECISIONS.md#priority-0-round-1-consistency-decisions-2026-12-24).

**US-18. As a user who said no to one device, the other still works.**
- Camera denied: with granted mic, keyboard play, record/loop, audio export and voice work; video export is hidden. → *L0 done-when: independence/no refusal retry; L6 done-when: camera-refused case.*
- Mic denied: granted camera and gesture play remain usable; capture/lyrics panels show the reason; existing content can be played and exported. → *L0 done-when: independence; L4 done-when: empty stream; L6 done-when: mic-refused case.*
- Both denied or deliberately keyboard-only: keyboard play, record, loop and WAV export remain usable, with no automatic re-prompt; explicit keyboard mode makes no media request. → *L0 done-when: startup tests; L6 done-when: both-refused and keyboard-only cases.*

## 5. Edge cases

| Case | What the user gets | Where it is specified | Gated by |
|---|---|---|---|
| No camera, or camera refused | Studio opens in keyboard mode; voice panels stay on; one sentence says how to allow the camera | [TECH_SPEC.md §13](TECH_SPEC.md#13-error-handling), CR2 | *L6 done-when (P3), camera-refused test* |
| Microphone refused or missing | Hum, beatbox and vocal panels disabled with one sentence; playing is unaffected | §13, CR2 | *L6 done-when (P3), microphone-refused test* |
| Both refused or keyboard-only | Studio opens; keyboard play, loops and WAV export work; no camera video/voice capture | §13 and CONTRACTS startup | *L0 startup tests; L6 separate both-refused/keyboard-only cases* |
| Camera delivers fewer than `FALLBACK_FPS` | Keeps running, says the camera is slow and names the rate; prediction windows are in milliseconds, so they hold | §13, [CONTRACTS.md `constants.ts`](CONTRACTS.md#constantsts) | *L1 day-10 done-when: the fixtures pass at the recorded rate and at 30 fps* |
| One hand only | tabla, drumkit, keys: full (`lineHand: 'any'`). Guitar: strums on the default chord. Sitar: plucks the open string. Theremin: pitch responds and volume holds its last value | [INSTRUMENTS.md §4.4-§4.6](INSTRUMENTS.md#44-guitar--strum--day-16) | *L1 day-16 done-when* per instrument |
| Left-handed player | tabla, drumkit and keys already play with either hand; the left-handed mirror, a project setting that is off by default, swaps the hand roles and mirrors the geometry of guitar, sitar and theremin | [INSTRUMENTS.md §1](INSTRUMENTS.md#1-coordinates-and-shared-rules) "Left-handed mirror" | *L1 day-16 done-when (P5): the mirrored replay gives the same notes, bends and control values as the take as recorded* |
| Dark room | Tracking degrades before it fails: FPS and confidence drop, and the slow-camera sentence tells the user to add light | §13, [§11](TECH_SPEC.md#11-browsers-autoplay-and-permissions) | ungated; `JITTER_MAX` is measured on a lit fixture only |
| Hand leaves the frame mid-note | Filters and predictor reset after `TRACK_RESET_MS`; a sounding theremin note ends | [TECH_SPEC.md §12.5](TECH_SPEC.md#125-vision-parameters-l1), [INSTRUMENTS.md §4.6](INSTRUMENTS.md#46-theremin--continuous--day-16) | *L1 day-10 done-when: the idle fixture produces nothing* |
| Tab hidden mid-song | Vision pauses, audio keeps playing, tracking resumes on return | §13 | ungated |
| Bluetooth headphones | The debug panel warns above `OUTPUT_LATENCY_WARN_MS`; nothing is silently compensated | [TECH_SPEC.md §9.5](TECH_SPEC.md#95-ui-srcui-srcstyles) | ungated |
| Storage full or unavailable | Current song stays in memory, persisted record preserved, user told to export | §10/§13 | *L3 failure-injection gates; L6 status UI/export gate* |
| Lyrics route down | Panel hidden, nothing else changes | §13 | *L6 done-when (P2)* |

## 6. Out of scope

- Any kind of account, cloud save, sharing link or collaboration. Project media and creative text remain local except user-initiated optional lyrics audio/transcript transfer; configured availability requests carry no user media or text ([PRIVACY.md](PRIVACY.md)).
- Phones and tablets. The target is Chrome and Brave on a desktop or laptop ([PLAN.md §4](PLAN.md#4-stack)).
- Microtonal tuning. Every scale is 12-TET, so the shrutis of bhairav, yaman and kafi are rounded ([INSTRUMENTS.md §3](INSTRUMENTS.md#3-keys-and-scales)).
- Raga grammar: the five scales are note sets, not phrasing rules ([INSTRUMENTS.md §3](INSTRUMENTS.md#3-keys-and-scales)).
- MIDI in or out, VST or audio-file import, an audio track other than vocal takes.
- Score notation, bol notation and any kind of lesson or scoring. Meera practises; Airchestra does not grade her.
- Teaching the predictor from the player's own history: the model is fitted per stroke, not learned per person.
- Mic input latency compensation (TASKS L4.2 states it as a limitation), and tactile feedback of any kind. Why the second one matters is in [report/related-work.md](report/related-work.md).
- Offline install (PWA, service worker). The assets are self-hosted so the viva room needs no CDN ([TECH_SPEC.md §4](TECH_SPEC.md#4-model-and-wasm-assets)), but there is no offline mode.

## 7. Success metrics

Answers DECISIONS finding 27: every name below is defined in [TECH_SPEC.md §12](TECH_SPEC.md#12-numbers-with-units) and no value is repeated here.

**The claim the project stands on**
- Direct `ONSET_ERR` (signed bias/early/late) and `ABS_ONSET_ERR` (absolute error), on/off from separately captured matched strike runs. Primary target: p95 absolute error improves, with unmatched counts and detection failures visible, using TECH_SPEC §12.2/§14.4 and TASKS L7.2–L7.3. Compare against verified perception literature cautiously; no causal/user-study claim and no counterfactual substituted for actual measurement. Other instrument families use their own method.
- `LAT_TAP_TO_HEARD` per browser, rather than claiming an unmeasured latency for other projects.
- `GHOST_RATE` and `MISSED_RATE`: the cost of predicting. They quantify predictor outcomes from logs, not externally missed gestures. Report them with direct unmatched-reference and unmatched-sound counts; an early or wrong audible event is not hidden by a favorable signed p95.
- `CLAMP_SHARE`: how often a prediction had already passed when it was emitted ([DECISIONS.md CR1](DECISIONS.md#contract-change-requests-from-tech_specmd-accepted-2026-12-24)).

**It runs on the laptop it was built on**
- `BUDGET_TRACK_MS`, `MISSED_FRAMES` against `MISSED_FRAMES_MAX`, `BUDGET_ENGINE_MS`, `BUDGET_OVERLAY_MS`.
- `BUDGET_COLD_START_S` and `BUDGET_WARM_START_S` from the start click to the first tracked frame with sound ready, and `SAMPLE_LOAD_S` per instrument.
- `BUNDLE_INITIAL_KB_GZ`, `DECODED_SAMPLES_MAX_MB`, `BUDGET_EXPORT_RTF`.

**The features do what they say**
- `STRIKE_PREDICT_TOL_MS` on the strike takes, at the recorded rate and at `FALLBACK_FPS`.
- `PITCH_CENTS_TOL` on the generated sweep; `BEATBOX_ONSET_TOL_MS` and `HUM_ONSET_TOL_MS` on the voice takes (`HUM_ONSET_TOL_MS` is reported, not gated).
- `BUDGET_HUM_RTF`, `BUDGET_PSOLA_RTF`.

**Not measured, on purpose**: there is no user study. Sixteen participants is the shape of the air-drumming work cited in related-work; one month with one builder is not, and a study with three friends would be worse than none. The report says so rather than implying a result.

## 8. Three-minute demo script for the viva

Set up before the room: lit desk, wired headphones or speakers, camera lined up so the strike line sits on the table edge, one saved project as a fallback, `?debug` ready in a second tab.

| Time | Do | Say |
|---|---|---|
| 0:00-0:20 | Open the page, start screen, one click | "Camera and mic are local unless I request optional lyrics for a selected vocal take. Start playing or choose keyboard-only." |
| 0:20-0:50 | Tabla: play na, tin, ta, then ge and ke with the other hand. Hit softly, then hard | "Each stroke is its own bol, and loudness comes from hand speed, not a fixed sample." |
| 0:50-1:20 | Arm the track, record four bars, let it loop. Add a drumkit track over it | "The loop is the studio: every layer is recorded against the same audio clock." |
| 1:20-1:50 | Hum eight notes onto a keys track; beatbox one bar onto the drum track | "Voice is the second controller: hum becomes notes, beatbox becomes drums." |
| 1:50-2:20 | Switch to sitar, pluck and slide for a meend; then theremin for two seconds | "Four ways of playing, not one zone-trigger: strum, pluck with meend, continuous." |
| 2:20-2:40 | Export audio, then video, and show the files | "WAV is offline rendered; WebM is a live canvas plus mixed rack recording, not a microphone recording of the speakers." |
| 2:40-3:00 | Second tab with `?debug`; name the measured numbers; show the prediction-off comparison from the report, not live | "For strikes, the planned comparison uses independent recordings of both audible modes, with signed and absolute errors. Show actual measured results only when available." |

Rules for the demo: never claim a number live, always point at the report; if tracking fails, switch to the keyboard fallback and keep talking, because that path is part of the product; do not switch `?predict=0` on stage, since the honest comparison needs the recording.

## 9. Examiner questions, with the one-line answer

| Question | Answer |
|---|---|
| How do you know the sound is on time? | A phone records the acoustic tap and the synthesised sound in one file; cross-correlation plus symmetric reference matching gives signed onset error; report absolute error and unmatched events, not self-reported timing alone ([TECH_SPEC.md §14.4](TECH_SPEC.md#144-cross-correlation-latency-method)). |
| Is prediction-off a fair baseline? | `?predict=0` changes only when the note is scheduled; the detector, filter and thresholds are identical, and both conditions are actually recorded in matched runs of the same session; estimates are separate (TASKS L1.5, L7.3). |
| Is 25 ms good? Compared to what? | Against the published thresholds in [report/related-work.md](report/related-work.md), not against our own feeling. |
| What is new here, against the air-piano projects on GitHub? | Scheduling the sound for the moment the hand will land, and measuring it; related-work identifies a limited search gap, not proof of novelty. |
| Why not a Kalman filter? | Constant acceleration by least squares is closed-form, has no noise parameters to tune, and its fit is checkable in a test ([TECH_SPEC.md §6.3](TECH_SPEC.md#63-hit-prediction-predictorts)). |
| Why does prediction ever produce a wrong note? | A hand that stops short was a real approach; the ghost window cancels it and `GHOST_RATE` reports how often, instead of hiding it. |
| Where does the latency actually come from? | Camera exposure, decode, the landmark model, the bus, and the audio output; `FRAME_LAG_MS` and `outputLatency` separate the camera half from the audio half. |
| Why is a sitar in equal temperament? | 12-TET is stated as a simplification: samples, Tone.js and MIDI numbers are all 12-TET, and per-raga tuning does not fit a month ([INSTRUMENTS.md §3](INSTRUMENTS.md#3-keys-and-scales)). |
| Does anything leave the computer? | Camera frames and landmarks stay local. Only the intentional optional lyrics action sends a selected vocal take and transcript; an availability probe has no media/text ([PRIVACY.md](PRIVACY.md)). |
| Who wrote the code? | Planned division: lane agents implement separate modules, Prince owns contracts and reviews/merges, and [devlog.md](report/devlog.md) records actual human and AI contributions. Do not claim a task or merge without evidence. |
| What did you do yourself? | Show actual authored code, decisions, fixture/benchmark work and review evidence from the devlog; do not answer with planned work as if completed. |
| Why the browser and not a native app? | The instrument has to be the laptop the user already has, with no install; the cost is the camera and audio latency this project measures. |
| What happens with no camera? | The whole studio works from the keyboard; the camera is an input, not a dependency. |
| Why six instruments? | The six instruments span four gesture families (strike, strum, pluck, continuous); all six are mandatory, enabled individually after verification ([PLAN.md §6](PLAN.md#6-risks)). |
| What would you do with another month? | A user study, raga phrasing instead of note sets, and a second camera to get real depth. |
| What is the weakest part? | Pitch correction: TD-PSOLA is the largest DSP risk and its fallback is plain resampling ([PLAN.md §5](PLAN.md#5-schedule-30-days)). |
| Did anything fail to verify? | Yes, and they are listed, not hidden: [TECH_SPEC.md §18](TECH_SPEC.md#18-unverified) and the UNVERIFIED entries in related-work. |
