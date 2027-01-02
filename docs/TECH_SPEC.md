# Airchestra: technical spec

How each lane builds what [PLAN.md](PLAN.md), [CONTRACTS.md](CONTRACTS.md), [TASKS.md](TASKS.md) and [INSTRUMENTS.md](INSTRUMENTS.md) define. Those four files are the source of truth: this spec links to them and never restates scope, cut order, schedule or risks ([PLAN.md §5](PLAN.md#5-schedule-30-days), [§6](PLAN.md#6-risks)). Where this spec found them wrong or incomplete, the fix went to Prince as a change request; the accepted ones are DECISIONS.md CR1-CR7 and are already in those files. Companion files: [FIXTURES.md](FIXTURES.md) (test inputs) and [SAMPLES.md](SAMPLES.md) (sample sources).

This file owns every number with a unit that the four source files do not already define ([§12](#12-numbers-with-units)); other documents cite the names. Versions and APIs were checked live on 2026-12-24 (npm registry, the published package sources on jsDelivr, the W3C/WICG specs, vendor docs). Anything not checked says **UNVERIFIED** where it is used, and [§18](#18-unverified) lists them all.

## Contract change requests

All seven requests raised while writing this spec were accepted and applied on 2026-12-24: [DECISIONS.md CR1-CR7](DECISIONS.md#contract-change-requests-from-tech_specmd-accepted-2026-12-24).

## 1. Findings this spec answers

| DECISIONS finding | Where |
|---|---|
| 10 Basic Pitch's tfjs 3.x and model files | [§2](#2-pinned-versions), [§4](#4-model-and-wasm-assets), [§8.3](#83-hum-to-notes-humts-hum-pitchyts); TASKS L0.2 via DECISIONS CR5 |
| 11 Brave fingerprinting defences | [§11](#11-browsers-autoplay-and-permissions) |
| 12 MediaPipe WASM and model hosting | [§4](#4-model-and-wasm-assets), [§13](#13-error-handling) |
| 27 one owner for numbers with units | [§12](#12-numbers-with-units) |
| 28 link to PLAN, do not restate it | this whole file: scope, cut order, schedule and risks are links |
| 29 "Contract change requests" section first | above; resolved as DECISIONS CR1-CR7 |
| 33 sample sourcing | [SAMPLES.md](SAMPLES.md) |
| 34 fixture documentation | [FIXTURES.md](FIXTURES.md) |

Other "handed to later docs" entries (22, 26, 30, 31, 35-38, 45, 46) target other files.

## 2. Pinned versions

Every version is exact (no `^` or `~`) and was read from the npm registry on 2026-12-24. `.npmrc` holds `save-exact=true` and `engine-strict=true`; `package-lock.json` is committed and CI installs with `npm ci`.

| Package | Version | Licence | Notes |
|---|---|---|---|
| `@mediapipe/tasks-vision` | 1.5.0 | Apache-2.0 | ships `wasm/vision_wasm_internal.{js,wasm}` ([§4](#4-model-and-wasm-assets)) |
| `tone` | 15.1.22 | MIT | depends on `standardized-audio-context ^25.3.70`, `tslib ^2.3.1` |
| `pitchy` | 4.1.0 | MIT | `PitchDetector.forFloat32Array(n)`, `findPitch(input, sampleRate) → [pitch, clarity]` |
| `@spotify/basic-pitch` | 1.0.1 | Apache-2.0 | depends on `@tensorflow/tfjs ^3.2.0` and `@tonejs/midi ^2.0.28` (2.0.28, MIT); ships `model/` |
| `@tensorflow/tfjs` | 3.21.0 | Apache-2.0 | newest 3.x; added directly so `npm ls @tensorflow/tfjs` shows one copy (finding 10). Never add tfjs 4 |
| `idb-keyval` | 6.3.0 | Apache-2.0 | [§10](#10-storage-indexeddb) |
| `vite` | 8.4.6 | MIT | Rolldown `~1.6.0`; Node `^20.19.0 \|\| >=22.12.0` |
| `vitest` | 5.1.2 | MIT | peer `vite ^6.4.0 \|\| ^7.0.0 \|\| ^8.0.0`; Node `^22.12.0 \|\| ^24.0.0 \|\| >=26.0.0` |
| `typescript` | 6.0.3 | Apache-2.0 | not 7.x: `typescript-eslint` 8.77.0 peers `>=4.8.4 <6.1.0` (TASKS L0.1) |
| `eslint` | 10.17.0 | MIT | flat config |
| `@eslint/js` | 10.0.1 | MIT | peer `eslint ^10.0.0` |
| `typescript-eslint` | 8.77.0 | MIT | peer `eslint ^8.57.0 \|\| ^9.0.0 \|\| ^10.0.0` |
| `globals` | 17.15.1 | MIT | browser and worker globals for ESLint |
| `prettier` | 3.10.3 | MIT | |
| `@playwright/test` | 1.66.1 | Apache-2.0 | L6's smoke test only |
| `jsdom` | 31.3.0 | MIT | Vitest environment for L6's DOM unit tests, opted in per file |
| `@types/node` | 26.6.12 | MIT | Node APIs in tests and scripts; also satisfies the `/// <reference types="node" />` in basic-pitch's `toMidi.d.ts` |

Server, in `server/package.json` (L5): `wrangler` 4.177.0 (MIT OR Apache-2.0; the rate-limit binding needs ≥ 4.36.0), `@cloudflare/workers-types` 5.20261217.1, `typescript` 6.0.3.

Runtime and CI: Node 26.15.1 (`.nvmrc`; Node 26 has been Active LTS since 2026-10-28 per the Node release schedule, and Node 24 entered maintenance on 2026-10-20), `actions/checkout` v7.0.1, `actions/setup-node` v7.2.0, `cloudflare/wrangler-action` v4.1.3, `actions/upload-artifact` v7.0.2 (latest releases on GitHub).

L0's install (TASKS L0.2):

```sh
npm install --save-exact @mediapipe/tasks-vision@1.5.0 tone@15.1.22 pitchy@4.1.0 \
  @spotify/basic-pitch@1.0.1 @tensorflow/tfjs@3.21.0 idb-keyval@6.3.0
npm install --save-exact --save-dev vite@8.4.6 vitest@5.1.2 typescript@6.0.3 eslint@10.17.0 \
  @eslint/js@10.0.1 typescript-eslint@8.77.0 globals@17.15.1 prettier@3.10.3 \
  @playwright/test@1.66.1 jsdom@31.3.0 @types/node@26.6.12
```

Whether `@tensorflow/tfjs` 3.21.0 bundles cleanly under Vite 8's Rolldown is **UNVERIFIED** (nothing was installed for this spec); L0's first `npm run build` with a dynamic `import('@spotify/basic-pitch')` answers it.

## 3. Repo layout

One owner per path ([TASKS.md](TASKS.md) table). A lane that needs a file outside its paths asks the owner in its PR (AGENTS rules 1 and 2).

```
/                                       L0  repo root config
├── .github/workflows/ci.yml            L0  §16
├── .github/CODEOWNERS                  L0  review routing; validate account/permissions
├── .github/PULL_REQUEST_TEMPLATE.md    L0  structured verification/handoff
├── .github/ISSUE_TEMPLATE/             L0  bug_report.yml, feature_request.yml
├── .gitignore                          L0  ignores dist/, node_modules/, test-results/, public/mediapipe/, public/models/basic-pitch/
├── .npmrc  .nvmrc  .prettierrc.json    L0  §2
├── AGENTS.md  README.md                L0
├── AIRCHESTRA_CONTEXT.txt CHANGELOG.md  Prince / L0
├── eslint.config.js                    L0  @eslint/js recommended + typescript-eslint recommended; no-explicit-any as error (AGENTS rule 6)
├── index.html                          L0  the only build input
├── package.json  package-lock.json     L0  §2, §15
├── playwright.config.ts                L0  testDir src/ui/e2e (§14.5)
├── tsconfig.json                       L0  template options + "strict": true; include ["src", "bench"]
├── vite.config.ts                      L0  also holds the Vitest config (§14.1)
├── scripts/copy-assets.mjs             L0  §4
├── public/
│   ├── _headers                        L0  §17
│   ├── models/hand_landmarker.task     L0  committed (§4)
│   ├── models/basic-pitch/             L0  generated by copy-assets, gitignored
│   ├── mediapipe/wasm/                 L0  generated by copy-assets, gitignored
│   └── samples/                        L2  LICENSES.md, tabla/ drumkit/ keys/ guitar/ sitar/ (INSTRUMENTS §4, §6; SAMPLES.md)
├── src/
│   ├── main.ts                         L0  CONTRACTS "main.ts wiring order"
│   ├── contracts/                      L0  constants.ts types.ts bus.ts clock.ts instruments.ts api.ts
│   │                                       + bus.test.ts clock.test.ts instruments.test.ts
│   ├── vision/                         L1  §9.1
│   │   ├── index.ts  tracker.ts  frame-time.ts  hands.ts  smoothing.ts  crossing.ts
│   │   ├── gestures/strike.ts  gestures/strum.ts  gestures/pluck.ts  gestures/continuous.ts
│   │   ├── layouts.ts  predictor.ts  engine.ts  recorder.ts  stats.ts  (each pure module has a *.test.ts)
│   │   ├── fixtures/                       FIXTURES.md §2-3
│   │   ├── label/index.html  label/label.ts    labelling tool, dev page, not in the build
│   │   └── spike/index.html  spike/spike.ts  spike/analyse.ts  spike/analyse.test.ts  spike/data/
│   ├── sound/                          L2  §9.2
│   │   ├── index.ts  rack.ts  tone-context.ts  buffers.ts  velocity.ts  voices.ts
│   │   ├── instruments/{tabla,drumkit,keys,guitar,sitar,theremin}.ts
│   │   ├── samples.test.ts                 sample format test (§14.2)
│   │   └── dev.html  dev.ts                sound test page, not in the build
│   ├── studio/                         L3  §9.3
│   │   ├── index.ts  transport.ts  tracks.ts  recorder.ts  playback.ts  quantize.ts  undo.ts
│   │   ├── project.ts  storage.ts  migrate.ts  wav.ts  clips.ts  export-audio.ts  export-video.ts
│   ├── voice/                          L4  §9.4
│   │   ├── index.ts  mic.ts  capture.worklet.ts  gate.ts  takes.ts  resample.ts  wav.ts
│   │   ├── hum.ts  hum-pitchy.ts  beatbox.ts  vocal-take.ts  pitch-track.ts
│   │   ├── pitch-correct.ts  psola.ts  psola.worker.ts  snap-resample.ts  lyrics-client.ts
│   │   └── fixtures/                       FIXTURES.md §5
│   ├── ui/                             L6  §9.5
│   │   ├── index.ts  shell.ts  start-screen.ts  camera-view.ts  overlay.ts  picker.ts  transport-bar.ts
│   │   ├── track-lanes.ts  keyboard.ts  debug-panel.ts  status.ts  credits.ts  theme.ts
│   │   ├── panels/{hum,beatbox,vocal,lyrics,export,projects}.ts
│   │   └── e2e/smoke.spec.ts               Playwright, excluded from Vitest
│   └── styles/                         L6  tokens.css  base.css  components.css
├── bench/                              L7  §9.6: index.ts  csv.ts  summary.ts  analyse.ts  (+ tests)  fixtures/
├── server/                             L5  §9.7: README.md  package.json  tsconfig.json  wrangler.toml
│                                           src/index.ts  src/transcribe.ts  src/lyrics.ts  src/cors.ts  src/*.test.ts  demo/
└── docs/                               Prince; docs/report/ is L7
    ├── STATUS.md HANDOFF.md TROUBLESHOOTING.md   maintainer-owned
    ├── report/devlog.md                 L7, Prince backup
    └── review/priority1-review.md       documentation validation evidence
```

For the shared operations convention, issue states, review routing and setup checklist see [STATUS.md](STATUS.md); for session transitions see [HANDOFF.md](HANDOFF.md); for diagnosis see [TROUBLESHOOTING.md](TROUBLESHOOTING.md). These are operational references, not new technical contracts or PR gates.

Dev pages (`src/vision/spike/`, `src/vision/label/`, `src/sound/dev.html`) are served by `npm run dev` at their path (for example `/src/vision/spike/`) and never reach `dist/`, because `index.html` is the only Rollup input. The spike and the sound page are the two places outside `main.ts` that create an AudioContext (CONTRACTS, closing rule of the wiring order).

## 4. Model and WASM assets

Answers findings 10 and 12. No runtime CDN dependencies: the approved local preview server can serve the bundled app and self-hosted assets without internet once installed/built. A hosted Pages site still needs network access unless already cached; no PWA/offline installation is in scope. Optional live lyrics needs network.

| Served at | Comes from | Size (bytes) | Licence | In git |
|---|---|---|---|---|
| `/mediapipe/wasm/vision_wasm_internal.js` | `node_modules/@mediapipe/tasks-vision/wasm/` (1.5.0) | 345,233 | Apache-2.0 | no, copied |
| `/mediapipe/wasm/vision_wasm_internal.wasm` | same | 13,793,926 | Apache-2.0 | no, copied |
| `/mediapipe/LICENSE`, `/mediapipe/NOTICE` | `node_modules/@mediapipe/tasks-vision/` | 12,331 and 1,385,978 | Apache-2.0 requires both to travel with the binary | no, copied |
| `/models/hand_landmarker.task` | `https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task` (identical to `.../float16/latest/...` and to the Hugging Face `litert-community/MediaPipe-HandLandmarker-Full` copy) | 7,819,105; MD5 `15318430ea3851670fe9914116a9cfad`; SHA-256 `fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1` | Apache-2.0, as stated in Google's bundled model card (per the Hugging Face card; the PDF itself was not opened) | yes |
| `/models/basic-pitch/model.json` | `node_modules/@spotify/basic-pitch/model/` (1.0.1) | 174,537 | Apache-2.0 (package licence) | no, copied |
| `/models/basic-pitch/group1-shard1of1.bin` | same | 742,392 | Apache-2.0 | no, copied |

The review said Basic Pitch's model is not in the package (finding 10); the 1.0.1 package does ship `model/model.json` and `model/group1-shard1of1.bin` (jsDelivr file listing), so it is copied, not downloaded. The vision fileset in 1.5.0 has no separate no-SIMD build; the `vision_wasm_module_internal.*` pair is the ES-module variant, which Airchestra does not use (`useModule` false).

`scripts/copy-assets.mjs` (L0), run by `predev` and `prebuild` ([§15](#15-npm-scripts)):

```
read version from node_modules/@mediapipe/tasks-vision/package.json
copy wasm/vision_wasm_internal.js and .wasm, LICENSE, NOTICE  -> public/mediapipe/...
write public/mediapipe/VERSION = that version
copy node_modules/@spotify/basic-pitch/model/{model.json,group1-shard1of1.bin} -> public/models/basic-pitch/
check public/models/hand_landmarker.task: size 7,819,105 and SHA-256 as above, else exit 1 with the download URL
```

The copy keeps the WASM pinned to the installed JS bundle (finding 12): a version bump of `@mediapipe/tasks-vision` recopies its own WASM on the next `npm run dev` or `build`. In dev builds the tracker compares `/mediapipe/VERSION` with the bundle and logs an error on mismatch.

Loading (L1, `tracker.ts`):

```ts
const fileset = await FilesetResolver.forVisionTasks('/mediapipe/wasm');
const opts = (delegate: 'GPU' | 'CPU') => ({
  baseOptions: { modelAssetPath: '/models/hand_landmarker.task', delegate },
  runningMode: 'VIDEO' as const, numHands: 2,
});
let landmarker: HandLandmarker;
try { landmarker = await HandLandmarker.createFromOptions(fileset, opts('GPU')); }
catch (e) { report('gpu-failed', e); landmarker = await HandLandmarker.createFromOptions(fileset, opts('CPU')); }
```

Always use the two-argument `createFromOptions(fileset, options)`: in 1.5.0 the one-argument overload "uses the default Vision fileset", which is MediaPipe's CDN (`vision.d.ts`). Detection-confidence options keep their defaults until L1 tunes them on the fixtures. Basic Pitch loads its model with `new BasicPitch('/models/basic-pitch/model.json')` (the constructor takes a URL string or a `Promise<tf.GraphModel>`). Cloudflare Pages' per-file limit is 25 MiB, so the 13.8 MB WASM fits ([§17](#17-deploy)).

## 5. Frame timestamps and the latency spike

The rules are CONTRACTS.md ["Frame timestamps"](CONTRACTS.md#frame-timestamps) and [PLAN.md "One clock rule"](PLAN.md#one-clock-rule). This section is the algorithm.

### 5.1 Per-frame pipeline (L1, `tracker.ts` and `frame-time.ts`)

The WICG `requestVideoFrameCallback` spec (checked 2026-12-24) gives `presentationTime`, `expectedDisplayTime`, `mediaTime`, `presentedFrames` and `width`/`height` always, and `captureTime` as "SHOULD be present for WebRTC or getUserMedia applications". Callbacks run in the rendering steps, at the lesser of the camera rate and the display rate, and a busy main thread misses frames (a `presentedFrames` gap). Whether Chromium fills `captureTime` for a local camera stays **UNVERIFIED** until the spike records it.

```ts
let field: 'captureTime' | 'presentationTime' | null = null;   // chosen on the first frame, then fixed
let lastMs = -Infinity;
function onFrame(_now: number, md: VideoFrameCallbackMetadata) {
  video.requestVideoFrameCallback(onFrame);                    // re-arm first, so a throw cannot stop tracking
  field ??= md.captureTime !== undefined ? 'captureTime' : 'presentationTime';
  const raw = md[field];
  if (raw === undefined) { stats.skipped++; return; }          // never switch fields mid-session: their lags differ
  const tMs = raw - FRAME_LAG_MS[field];
  if (tMs <= lastMs) { stats.skipped++; return; }              // detectForVideo needs strictly increasing timestamps
  lastMs = tMs;
  const t0 = performance.now();
  const r = landmarker.detectForVideo(video, tMs);
  stats.addTrackMs(performance.now() - t0);
  const frame: HandFrame = { time: perfToAudio(ctx, tMs), timeSource: field, hands: toHands(r) };
  bus.emit('hand:frame', frame);
  engine.push(frame);                                          // §6, synchronous
}
```

`toHands` mirrors and swaps (CONTRACTS `Landmark`, "Frame timestamps"): `x = 1 - mp.x`, `y = mp.y`, `z = mp.z`; `handedness = mp.handedness[i][0].categoryName === 'Left' ? 'Right' : 'Left'`; `score = mp.handedness[i][0].score`. `performance.now()` is read only to time `detectForVideo`, never as a frame time.

### 5.2 Latency spike (day 4, L1 and Prince)

TASKS [L1.0b](TASKS.md#l1-vision--prediction-srcvision) defines the page, the CSV and the two outputs. The pieces it leaves open:

- The click is `SPIKE_CLICK`: a 10 ms linear chirp from 1 kHz to 6 kHz at amplitude 0.8 with 0.5 ms raised-cosine edges, generated into an `AudioBuffer` on the spike's own context and started with `start(ctx.currentTime)`. A chirp gives a single sharp cross-correlation peak where a sine burst gives a comb of peaks.
- Each confirmed crossing of `y = 0.60` by landmark 8 (raw, unsmoothed: the spike measures the camera pipeline, not the filter) starts one click and writes one CSV row (FIXTURES.md §4).
- The recording is analysed by `src/vision/spike/analyse.ts` with the method in [§14.4](#144-cross-correlation-latency-method): click onsets by cross-correlation with `SPIKE_CLICK`, tap onsets by the transient detector, symmetric pairing with unpaired/ambiguous rows retained, and signed per-tap latency `LAT_TAP_TO_HEARD`.
- Outputs, unchanged from TASKS: `PREDICT_HORIZON_MS` = p95 of `LAT_TAP_TO_HEARD` rounded up to the next 5 ms; `FRAME_LAG_MS[field]` = mean over taps of (`LAT_TAP_TO_HEARD` − (`clickStart` − `confirmedTime`)). That difference is the time by which the frame timestamp trails the real tap, because the measured latency is click minus tap and the logged interval is click minus the frame's view of the tap.
- Run in Chrome, Brave with Shields at default, and Brave with Shields down (finding 11, [§11](#11-browsers-autoplay-and-permissions)), at least `LATENCY_SPIKE_TAPS_MIN` taps each. The PR reports per browser/settings: fields present, attempted and matched counts, unmatched/ambiguous counts, signed mean/p50/p95/max and both outputs; do not replace placeholders with insufficient or ambiguous measurements. The constants come from the browser the report uses (Chrome unless the numbers say otherwise); the other browsers' numbers go in the report as measured.

## 6. Vision algorithms (L1)

All of this runs on `HandFrame` values only, in `engine.ts`, with the clock and the id generator injected so fixtures replay without a browser (`now: () => Seconds` is `ctx.currentTime` live and a simulated clock in tests). Geometry, notes and thresholds come from `src/contracts/instruments.ts`; L1 defines none of its own (TASKS L1).

### 6.1 One-Euro smoothing (`smoothing.ts`)

Casiez, Roussel and Vogel (CHI 2012), checked against the authors' reference implementation (`casiez/OneEuroFilter`): the derivative is taken from the previous *filtered* value. One filter per hand track, per landmark used, per coordinate (`x` and `y`; `z` is not filtered and only gates).

```
Te       = t_i − t_{i−1}                       seconds, from HandFrame.time, so 60 fps, 30 fps and dropped frames all work
α(fc)    = 1 / (1 + τ/Te),   τ = 1 / (2π fc)
dx_i     = (x_i − x̂_{i−1}) / Te                 (0 on the first sample)
dx̂_i     = α(ONE_EURO_D_CUTOFF_HZ) · dx_i + (1 − α(ONE_EURO_D_CUTOFF_HZ)) · dx̂_{i−1}
fc_i     = ONE_EURO_MIN_CUTOFF_HZ + ONE_EURO_BETA · |dx̂_i|
x̂_i      = α(fc_i) · x_i + (1 − α(fc_i)) · x̂_{i−1}
```

Reset a track's filters when its hand is missing for longer than `TRACK_RESET_MS`. Tuning, done once on the fixtures and written in the PR: raise `ONE_EURO_BETA` until the mean of (smoothed crossing time − label) on the strike fixtures is at most `SMOOTH_LAG_MAX_MS`, then lower `ONE_EURO_MIN_CUTOFF_HZ` until the standard deviation of smoothed landmark 8 `y` on `idle.take.json` is at most `JITTER_MAX`. Lag matters more than jitter here: a first-order filter at cutoff `fc` lags by `1/(2π fc)`, so once the speed estimate has settled at 2 per second the default `ONE_EURO_BETA` puts `fc` near 41 Hz and the lag near 4 ms. The speed estimate itself is filtered at `ONE_EURO_D_CUTOFF_HZ`, whose time constant at 1 Hz is 159 ms, longer than a strike, so on real strikes it settles only partly; raising `ONE_EURO_D_CUTOFF_HZ` is the second tuning knob if the lag target is missed.

### 6.2 Crossing, speed, velocity, re-arm (`crossing.ts`)

The test is INSTRUMENTS.md [§1](INSTRUMENTS.md#1-coordinates-and-shared-rules), on the smoothed track, for each playing point of each hand allowed by `lineHand`, against each `Line` of the current instrument:

```
given smoothed samples p = (t_p, x_p, y_p) and c = (t_c, x_c, y_c), and a line L:
if (y_p − L.y) and (y_c − L.y) differ in sign, or y_c == L.y and y_p != L.y:
  u     = (L.y − y_p) / (y_c − y_p)
  x     = x_p + u (x_c − x_p);  t = t_p + u (t_c − t_p)
  dir   = y_c > y_p ? 'down' : 'up'
  if L.x0 <= x < L.x1 and dir allowed (strike: 'down' only) and armed(point, L, side it came from):
    speed    = |y_c − y_p| / (t_c − t_p)
    if speed >= 0.6: crossing at t with velocity = 0.1 + 0.9 · clamp((speed − 0.6) / (3.0 − 0.6), 0, 1)
                     disarm(point, L, that side)
re-arm (INSTRUMENTS §1): a side S is armed again once the point has been at least 0.03 into side S
```

`z` is never part of it; a frame whose hand `score` is below the landmarker's own threshold simply does not reach the engine. Keys: a new keys hit by a hand sends `note:off` for that hand's previous keys note at the new note's `time` (INSTRUMENTS §4.3). Tabla dha needs no special case: two points on two lines give two notes as they land.

### 6.3 Hit prediction (`predictor.ts`)

PLAN [§3 "Hit prediction"](PLAN.md#hit-prediction-the-core-contribution) and TASKS L1.4 define what it does. Model: constant acceleration, fitted by ordinary least squares, chosen over a Kalman filter because it is closed-form, has no noise parameters to tune, and its fit can be checked by hand in a test.

```
window W = smoothed samples of this point with t_n − t_i <= PREDICT_HISTORY_MS / 1000   (t_n = latest HandFrame.time)
require |W| >= PREDICT_MIN_SAMPLES, and the point moving toward an armed line in an allowed direction
  for at least PREDICT_MIN_APPROACH_MS
s_i = t_i − t_n  (<= 0)
fit y(s) = c0 + c1 s + ½ c2 s²   by least squares on W     (3x3 normal equations, solved directly)
fit x(s) = d0 + d1 s             by least squares on W
roots of ½ c2 s² + c1 s + (c0 − L.y) = 0:
  |c2| < 1e-9  -> s* = (L.y − c0) / c1
  otherwise    -> disc = c1² − 2 c2 (c0 − L.y); no crossing if disc < 0; s* = smallest root > 0
predicted speed  v* = |c1 + c2 s*|      must be >= 0.6
predicted x      x* = d0 + d1 s*        must be inside [L.x0, L.x1)
predicted time   T  = t_n + s*
emit when s* <= PREDICT_HORIZON_MS / 1000 and no prediction is pending for (hand, point, L):
  note:on { time: T, predicted: true, velocity: INSTRUMENTS formula at v*, source: 'gesture', note from layouts }
```

With `?predict=0` the same prediction is computed and kept for `hit:log`, and nothing is emitted (TASKS L1.5). Nothing is subtracted from `T` (CONTRACTS "Time"). A prediction is made once and never moved: there is no reschedule event, and cancel-and-resend would double the attack.

### 6.4 Ghost cancel and `hit:log`

State: pending predictions `P = { id, hand, point, line, T, emittedAt }`, where `emittedAt` is `now()` at emission. On every frame, after crossings are detected:

| Event | `predict=1` | `predict=0` | `hit:log` |
|---|---|---|---|
| confirmed crossing of `P`'s point and line, same direction, at `t_c <= P.T + GHOST_WINDOW_MS` | nothing more (already scheduled) | `note:on` with `time = t_c` (past, plays at once) | `hit`: `predictedTime = P.T`, `predictedStart`, `reactiveTime = now()`, `confirmedTime = t_c` |
| first frame with `time >= P.T + GHOST_WINDOW_MS` and no crossing | `note:cancel { id, time: frame.time }` | nothing | `ghost`: `predictedTime = P.T`, `predictedStart` |
| confirmed crossing with no pending `P` | `note:on` with `time = t_c` | same | `missed-prediction`: `reactiveTime = now()`, `confirmedTime = t_c` |
| confirmed crossing of a different line than a pending `P` | cancel `P` as a ghost, then treat the crossing as missed | same | two rows |

The cancel's `time` is the deciding frame's `HandFrame.time`, which is in the past, so sound starts the fade at once, like any past time. That frame is captured at or after `P.T + GHOST_WINDOW_MS` and processed about one pipeline latency later, which is why a ghost's attack is heard and TASKS L2's done-when checks only what a fade can do (DECISIONS CR4). `noteId` is set whenever a note event was emitted, not as proof of audible sound. Every row with a prediction also carries `predictedStart = max(P.T, emittedAt)` (CONTRACTS `HitLog`); with `?predict=0`, `emittedAt` is when the note would have been emitted.

How often a prediction is clamped: it is emitted at the first frame with `s* <= PREDICT_HORIZON_MS`, so `T − now()` lies between `PREDICT_HORIZON_MS − (frame interval) − (render lead)` and `PREDICT_HORIZON_MS − (render lead)`, where the render lead is the current camera-to-heard latency. With the horizon at that latency's p95, a large share of emissions lands within one frame interval of `now()`, either side. The bench should report the clamp share using the precise CLAMP_SHARE definition in §12.2 as its own column.

### 6.5 Strum (guitar, `gestures/strum.ts`, day 16)

INSTRUMENTS.md [§4.4](INSTRUMENTS.md#44-guitar--strum--day-16): the right hand's point 8 crosses six lines in both directions; the left hand's point 8 selects a chord rect each frame (outside every rect the last chord stays; chord 1 at start). Each string crossing is one one-shot note at its own crossing time, predicted per string like any crossing. Voicing for root degree `d`:

```
pc(k)   = degreeToMidi(key, scale, d + 2 * (k % 3)) mod 12       k = 0..5 → root, third, fifth, root, third, fifth
midi[0] = lowest n >= 40 with n mod 12 == pc(0)
midi[k] = lowest n >  midi[k−1] with n mod 12 == pc(k)            string s6 is k = 0, s1 is k = 5
```

C major, chord 1 gives 48 52 55 60 64 67, as INSTRUMENTS states; the test checks that and every voicing staying in 40-71.

### 6.6 Pluck and meend (sitar, `gestures/pluck.ts`, day 16)

INSTRUMENTS.md [§4.5](INSTRUMENTS.md#45-sitar--pluck--day-16). With `w = (0.56 − 0.06) / 15` and the left fingertip at `x`:

```
inside the fret rect:  p = clamp(floor((x − 0.06) / w), 0, 14);  outside: p = 0 (open string, degree −7)
m(p)   = degreeToMidi(key, scale, p − 7)
pluck (either direction across the pluck line, right hand):  note:off for the sounding note at the new time,
        then note:on m(p), predicted like any crossing
meend, each frame while a plucked note sounds and the left fingertip is inside the rect:
  u      = clamp((x − 0.06) / w − 0.5, 0, 14);  p0 = min(floor(u), 13);  f = u − p0
  pitch  = m(p0) + f · (m(p0 + 1) − m(p0))          continuous, not snapped
  send note:bend { noteId, semitones: pitch − pluckedNote, time: frame.time } when it differs from the last
        sent value by at least BEND_DEADBAND_ST (INSTRUMENTS allows at most one per frame)
outside the rect the bend holds its last value
```

### 6.7 Theremin (`gestures/continuous.ts`, day 16)

Exactly INSTRUMENTS.md [§4.6](INSTRUMENTS.md#46-theremin--continuous--day-16): no prediction, no `hit:log`, a `note:bend` and a `control` every frame (no dead-band, since INSTRUMENTS says every frame), times equal to `frame.time`. "Hand lost for 100 ms" is measured on `HandFrame.time`, not wall time.

## 7. Audio engine and export

### 7.1 `Tone.setContext` and the live rack

Verified in the published `tone@15.1.22` build (`core/Global.js`, `core/context/Context.js`, `core/context/ToneWithContext.js`):

- `Tone.setContext(ctx)` with a native `AudioContext` stores `new Context(ctx)`, and that wrapper's `rawContext` returns the same native `ctx`. So after CONTRACTS wiring step 1, `Tone.getContext().rawContext === ctx`, the identity TASKS L2.1 tests.
- The wrapper's defaults are `lookAhead` 0.1 s, `updateInterval` 0.05 s and a Web Worker clock. Any Tone call made without a time uses `now()`, which is `currentTime + lookAhead`: 100 ms late. Rule for L2: every Tone call gets an explicit numeric time, `Math.max(e.time, ctx.currentTime)` (TASKS L2.3).
- Every Tone node takes its context from `options.context`, defaulting to the global one. L2 captures `const tone = Tone.getContext()` once inside `startSound`, checks `tone.rawContext === ctx`, and builds every live node with `{ context: tone }`. L3 captures `Tone.getTransport()` once inside `createStudio`. After start-up, no live code calls `Tone.getContext()`, `Tone.now()`, `Tone.getTransport()`, `Tone.getDestination()` or `Tone.getDraw()`: during an export those return the offline context (7.2).
- `rack.output` is a native `GainNode` made with `ctx.createGain()` after the limiter and connected to `ctx.destination` (CONTRACTS `InstrumentRack.output` is an `AudioNode`, which a Tone node is not).

### 7.2 How `Tone.Offline` and `Tone.OfflineContext` really work

Read from `core/context/Offline.js` and `core/context/OfflineContext.js` of `tone@15.1.22`; nothing was executed (**UNVERIFIED** at runtime, review §G):

- `new Tone.OfflineContext(channels, duration, sampleRate)` creates its own `OfflineAudioContext`. `new Tone.OfflineContext(offlineAudioContext)` wraps one that exists; the test is `standardized-audio-context`'s `isAnyOfflineAudioContext`, which accepts a native one. A wrapped context takes `duration = length / sampleRate`, `lookAhead` 0, `updateInterval = 128 / sampleRate` and an "offline" clock.
- `render(asynchronous = true)` waits for worklets, then runs Tone's clock by hand (`_renderClock`: one "tick" per 128 frames, yielding once per rendered second), then calls `startRendering()` and wraps the result in a `ToneAudioBuffer`.
- `Tone.Offline(callback, duration, channels = 2, sampleRate = getContext().sampleRate)` builds an `OfflineContext`, calls `setContext` on it **globally**, awaits `callback(context)`, starts `render()`, and only then restores the original context. While the callback awaits (for example while samples decode), every global Tone call in the page resolves to the offline context. That is why 7.1 bans global Tone getters after start-up.
- A plain `OfflineAudioContext` rendered with its own `startRendering()` skips `_renderClock`, so Tone's Transport, `Loop`, `Part` and `context.setTimeout` callbacks never fire in it; anything started with an explicit time (`triggerAttack(note, time)`, `start(time)`) renders normally. The rack schedules only with explicit times, so both export paths render the same notes.
- `ToneAudioBuffer.load(url)` fetches and decodes with the **global** context. L2 therefore decodes each sample file once with the live `ctx.decodeAudioData`, caches the `AudioBuffer`, and builds Samplers and players for any rack from those buffers (`ToneAudioBuffers.add` accepts a buffer as well as a URL), so an offline render does no fetching (TASKS L2.6).

### 7.3 Offline audio export (`export-audio.ts`, L3)

```ts
const duration = loops * t.loopDuration + EXPORT_TAIL_S;          // the 2 s tail of TASKS L3.7
const rendered = await Tone.Offline(async (off) => {
  const rack = await createInstruments(off.rawContext);           // L2: getContext().rawContext === raw, so it uses it
  await rack.load(instrumentsUsedBy(project));
  for (let c = 0; c < loops; c++) {
    const cycleStart = c * t.loopDuration;                        // context time 0 = start of the file
    for (const track of unmuted(project)) scheduleTrack(rack, track, cycleStart, t.loopDuration);
  }                                                               // same scheduling code as playback.ts: one function
}, duration, 2, SAMPLE_RATE);
const wav = encodeWav([rendered.getChannelData(0), rendered.getChannelData(1)], SAMPLE_RATE);   // 7.5
```

`scheduleTrack` emits each note at `cycleStart + offset` with `gain` = track volume, its `noteOff` at `+ duration`, its bends at `+ at`, skips notes with `offset >= loopDuration` (CONTRACTS, under `Project`), and plays a vocal clip with `rack.playAudio(buffer, cycleStart + clip.offset, volume)`. Clip `AudioBuffer`s are decoded once on the live context and cached by Blob. After the render, `rack.dispose()`. Fallback (TASKS L3.7), used if `Tone.Offline` throws or renders a buffer whose peak is 0 while notes were scheduled: `new OfflineAudioContext({ numberOfChannels: 2, length: Math.ceil(duration * SAMPLE_RATE), sampleRate: SAMPLE_RATE })`, `createInstruments(raw)` (L2 wraps it with `new Tone.OfflineContext(raw)` and passes it as `context`), the same scheduling, `await raw.startRendering()`. The `Studio` contract does not change.

### 7.4 Video export (`export-video.ts`, L3)

```ts
const video = exportCanvas.captureStream(TARGET_FPS);
const dest = ctx.createMediaStreamDestination();
rack.output.connect(dest);                                         // second connection; speakers keep playing
const stream = new MediaStream([...video.getVideoTracks(), ...dest.stream.getAudioTracks()]);
const mimeType = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm']
  .find((m) => MediaRecorder.isTypeSupported(m));
if (!mimeType) throw new ExportUnsupportedError('webm');           // UI hides video export (§13)
const rec = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: VIDEO_BITRATE_BPS, audioBitsPerSecond: AUDIO_BITRATE_BPS });
rec.start(VIDEO_TIMESLICE_MS);                                     // chunks arrive while recording
studio.play();                                                     // from loop position 0, metronome muted for the export
// stop when ctx.currentTime >= loopStart + loops * loopDuration, polled from requestAnimationFrame
```

Video export requires a camera-backed export canvas and supported WebM type; reject if unavailable and keep existing project unchanged. The metronome is muted during a video export so neither the count-in nor clicks are recorded, and restored after. When stopping, wait for the final `dataavailable`, then `new Blob(chunks, { type: mimeType })`, `rack.output.disconnect(dest)`, stop the canvas track. Chrome's MediaRecorder WebM files carry no duration header, so some players show an unknown length (**UNVERIFIED** for Chrome 2026; acceptable, not fixed).

### 7.5 WAV encoding and decoding

AGENTS rule 3 means L3 (export), L4 (vocal clips, analysis), L1 (spike), L2 (sample test) and L7 (bench) each keep their own copy. They all implement exactly this, and each copy passes the same golden vector.

| Offset | Bytes | Value |
|---|---|---|
| 0 | 4 | `"RIFF"` |
| 4 | 4 | `36 + dataBytes`, uint32 little-endian |
| 8 | 4 | `"WAVE"` |
| 12 | 4 | `"fmt "` |
| 16 | 4 | 16 |
| 20 | 2 | 1 (PCM) |
| 22 | 2 | channels |
| 24 | 4 | sample rate |
| 28 | 4 | `sampleRate * channels * 2` |
| 32 | 2 | `channels * 2` |
| 34 | 2 | 16 |
| 36 | 4 | `"data"` |
| 40 | 4 | `dataBytes = frames * channels * 2` |
| 44 | ... | interleaved int16 little-endian, `s = clamp(x, -1, 1)`, `s < 0 ? round(s * 32768) : round(s * 32767)` |

The decoder walks chunks from offset 12, skips any chunk that is not `fmt ` or `data` (phones add `LIST`), accepts only PCM 16-bit, and returns `Float32Array` channels with `x = int16 / 32768`. Golden vector: mono, 48000 Hz, samples `[0, 0.5, -0.5, 1, -1]` encode to 54 bytes, with `46` at offset 4 and data bytes `00 00 00 40 00 C0 FF 7F 00 80`.

## 8. Voice algorithms (L4)

### 8.1 Mic capture and take timing (`mic.ts`, `capture.worklet.ts`, `takes.ts`)

- Graph: `ctx.createMediaStreamSource(mic)` → `AudioWorkletNode('airchestra-capture')` → a `GainNode` at gain 0 → `ctx.destination`. The silent path keeps the worklet pulled by the render graph and plays nothing back.
- The worklet is loaded with `import url from './capture.worklet.ts?worker&url'` then `ctx.audioWorklet.addModule(url)` (Vite documents `?worker&url`; that its output loads as a worklet module is **UNVERIFIED**; if it does not, L4 builds the module from a string with `URL.createObjectURL`).
- `process()` copies the first input (mean of its channels) into chunks of `CAPTURE_CHUNK_FRAMES` and posts `{ startFrame, samples }` with the `Float32Array` transferred; `startFrame` is the worklet's `currentFrame` for the chunk's first sample, so sample `k` has context time `(startFrame + k) / sampleRate`. It also posts the RMS of the last 50 ms after the gate (CONTRACTS `Voice.level`).
- Gate (`gate.ts`): opens when the 10 ms RMS rises above `GATE_OPEN_DBFS`, closes after `GATE_HOLD_MS` below `GATE_CLOSE_DBFS`. It is applied to `level()` and to hum and beatbox analysis, never to the stored vocal take.
- Take timing (TASKS L4.2): with `TransportState` playing, `next = loopStart + ceil((ctx.currentTime + TAKE_ARM_MARGIN_S − loopStart) / loopDuration) * loopDuration`; the render lead `L = ctx.currentTime − perfToAudio(ctx, performance.now())`, read when the take is armed. Samples are kept from context time `next + L` to `next + L + loopDuration`, so after the shift the take covers exactly one loop as the singer heard it, starting at loop time 0: `offset` 0 and `duration = loopDuration` for a vocal clip.
- A `transport:state` during the take that stops play or changes `loopStart` or `loopDuration` rejects the take with an `Error('transport-changed')`; `cancel()` rejects it with `new DOMException('cancelled', 'AbortError')`.

### 8.2 Beatbox onset detection and classification (`beatbox.ts`)

TASKS L4.4. Input: the gated take at 48 kHz, take time 0 = loop time 0.

```
STFT: Hann window BEATBOX_FFT samples, hop BEATBOX_HOP samples
Y_m(k)  = log(1 + 100 · |X_m(k)|)
SF(m)   = Σ_k max(0, Y_m(k) − Y_{m−1}(k))                    half-wave rectified spectral flux
SF      ← SF / max(SF)
onset at m when (Dixon 2006 peak picking):
  SF(m) = max of SF over [m−3, m+3]
  SF(m) >= mean of SF over [m−9, m+3] + BEATBOX_DELTA
  time since the previous onset >= BEATBOX_MIN_IOI_MS
refine: first sample in frames m−1..m+1 where the 1 ms RMS envelope reaches half of the local peak → recordedOffset
features over [onset, onset + BEATBOX_FEATURE_MS], power spectrum P(f):
  low      = Σ P(20–250 Hz) / Σ P(20 Hz–20 kHz)
  centroid = Σ f·P(f) / Σ P(f)
class: kick  if low >= KICK_LOW_RATIO and centroid <= KICK_CENTROID_MAX_HZ
       hat   else if centroid >= HAT_CENTROID_MIN_HZ
       snare otherwise
velocity = 0.1 + 0.9 · clamp((peak dBFS + 40) / 34, 0, 1)    peak −40 dBFS → 0.1, −6 dBFS → 1
note     = BEATBOX_MAP[class][target];  offset = round(recordedOffset / g) · g mod loopDuration,  g = 60 / bpm / 4
```

The thresholds are starting values tuned on `beatbox-96.wav` and checked on a second take (FIXTURES.md §5). Notes are one-shot (`duration` undefined).

### 8.3 Hum to notes (`hum.ts`, `hum-pitchy.ts`)

Basic Pitch is imported with `await import('@spotify/basic-pitch')` on the first hum, so TF.js stays out of the first load. Its input must already be 22,050 Hz mono: `evaluateModel` throws for an `AudioBuffer` at any other rate and treats a `Float32Array` as 22,050 Hz (`src/inference.ts` of 1.0.1). The review's "it resamples any rate" (finding 10) comes from a README sentence inherited from the Python package and is wrong for this package. So:

```
x22  = resample(take48k, 48000, 22050)        resample.ts: windowed sinc, Kaiser β = 8, 16 zero crossings, cutoff 0.45 · 22050 Hz
bp   = new BasicPitch('/models/basic-pitch/model.json')
await bp.evaluateModel(x22, (f, o, c) => { frames.push(...f); onsets.push(...o); contours.push(...c) }, progress)
raw  = noteFramesToTime(addPitchBendsToNoteEvents(contours, outputToNotesPoly(frames, onsets, 0.5, 0.3, 5)))
                                              (the package defaults; 5 frames = 5 · 256 / 22050 s ≈ 58 ms)
mono = sort by start; where two notes overlap keep the higher amplitude and trim the other; drop notes shorter than HUM_MIN_NOTE_MS
note = snapToScale(pitchMidi, key, scale);  offset = recordedOffset = startTimeSeconds;  duration = durationSeconds
velocity = 0.1 + 0.9 · amplitude
```

The resampler is own code on a `Float32Array`, so it runs in Vitest and never reads samples back from an `AudioBuffer` (which Brave alters, §11). Fallback (TASKS L4.3), used when the import, model load or inference fails: the pitch track of 8.4, voiced frames grouped into notes wherever the snapped note stays the same for at least `HUM_MIN_NOTE_MS`.

### 8.4 Pitch correction (`pitch-track.ts`, `psola.ts`, `snap-resample.ts`)

Pitch track (TASKS L4.6): pitchy's `PitchDetector.forFloat32Array(PITCH_WINDOW)` every 10 ms at 48 kHz; a frame is voiced when `clarity >= PITCH_CLARITY_MIN` and `PITCH_MIN_HZ <= f0 <= PITCH_MAX_HZ`. Per frame `k`: `m_k = 69 + 12 log2(f0_k / 440)`, target `t_k = snapToScale(m_k, key, scale)`, shift `σ_k = strength · (t_k − m_k)` semitones, smoothed by a one-pole glide of `PSOLA_GLIDE_MS`, 0 when unvoiced; ratio `β_k = 2^(σ_k / 12)`.

TD-PSOLA (Moulines and Charpentier, 1990), in `psola.worker.ts`:

```
analysis marks:  a_0 = first voiced sample; a_{j+1} = a_j + P(a_j), P = sampleRate / f0;
                 each mark moved to the largest |x| within ±P/4
synthesis marks: s_0 = a_0; s_{j+1} = s_j + P(s_j) / β(s_j)
for each s_j:    a = the analysis mark nearest s_j (keeps duration)
                 grain = x[a − P_a .. a + P_a] · Hann(2 P_a + 1); add at s_j; add the window to a weight buffer
output = sum / max(weight, 1e-3); unvoiced spans copied through with 5 ms crossfades at their edges
```

The worker receives the samples transferred and returns a new `Float32Array`; L4 wraps it as a new `VocalClip` with the same `offset` and `duration`, and the raw take stays on the track as `rawClip`. Cut fallback (PLAN §5 step 2): `snap-resample.ts` splits voiced spans into notes as in 8.3, resamples each by its median `β`, and crops or pads it back to its original length with 10 ms crossfades; no formant work.

### 8.5 Test signal for pitch correction

Generated in the test, 48 kHz, 4 s, amplitude 0.5: MIDI pitch `m(t) = 59.5 + 2t` (59.5 to 67.5, so it crosses C4 to G4 including notes outside C major), phase accumulated per sample from `f = 440 · 2^((m − 69) / 12)`. At strength 1 the pitch track of the output must be within 10 cents of `snapToScale(m(t), 'C', 'major')` (TASKS L4 done-when), ignoring `PSOLA_SETTLE_MS` after each target change. At strength 0 the output must match the input to within -60 dBFS RMS difference.

## 9. Modules

What each lane builds is TASKS.md; this is how. Entry points and signatures are CONTRACTS.md ["Module entry points"](CONTRACTS.md#module-entry-points-stubs-created-in-l0). Every module keeps its logic in pure functions with injected clocks and ids, so it is tested without a browser.

### 9.1 vision (`src/vision/`)

- `startVision(video, ctx)` loads the landmarker (§4), starts the frame loop (§5.1) and returns a stop function that cancels the callback and calls `landmarker.close()`.
- `engine.ts` is the pure core: `createEngine({ now, emit, predict, newId })` returns `{ push(frame), setInstrument(id), setKeyScale(key, scale) }`. Live, `now` is `() => ctx.currentTime` and `emit` is `bus.emit`; in tests both are fakes and fixtures are pushed frame by frame.
- `layouts.ts` resolves `degree` and `chordTone` to notes on `instrument:select` and on `transport:state` (key and scale).
- Flags read once from `location.search`: `predict` (`'0'` turns it off; anything else is on), `record=<instrument>` (recorder and its line overlay, FIXTURES.md §1.1).
- `stats.ts` emits `vision:stats` once a second: frames processed in that second, mean `detectForVideo` time, the time source, the predict flag.
- Events out: `hand:frame`, `note:on`, `note:off`, `note:cancel`, `note:bend`, `control`, `hit:log`, `vision:stats`. In: `transport:state`, `instrument:select`.

### 9.2 sound (`src/sound/`)

- `tone-context.ts`: for a raw context, return `Tone.getContext()` when its `rawContext` is that context, else `new Tone.OfflineContext(raw)` for an `OfflineAudioContext`, else throw (TASKS L2.1; behaviour verified in §7.2).
- `buffers.ts`: one module-level cache `url → Promise<AudioBuffer>`, decoded with the live context captured by `startSound` (or with the rack's own context if no live rack exists, as in tests of the offline path). File names come from `INSTRUMENTS[id].samples`. Delete rejected URL promises from the cache on failure; preserve ready buffers and handle each instrument's error independently.
- `voices.ts`: two native voice types built from `AudioBufferSourceNode → GainNode → BiquadFilterNode (lowpass)` on the rack's context. The one-shot voice (tabla, drumkit) plays the pad's file at its own pitch. The sampler voice (keys, guitar, sitar) plays the nearest sampled note with `detune = 100 · (note − root)` cents and bends by moving `detune` with `setTargetAtTime(…, t, BEND_SMOOTH_S)`. Tone's `Sampler` is not used for these (TASKS L2.4, DECISIONS CR7): it has no per-voice gain, filter or detune, and TASKS L2.5 (soft hits darker) and the sitar's per-note `note:bend` both need them.
- Velocity: layer = 1 + number of `velocityLayers` thresholds ≤ velocity (INSTRUMENTS §2); gain = `VEL_GAIN_FLOOR + (1 − VEL_GAIN_FLOOR) · v²`, then × `NoteEvent.gain` (CONTRACTS `NoteEvent`); lowpass cutoff = `VEL_LP_MIN_HZ · (VEL_LP_MAX_HZ / VEL_LP_MIN_HZ)^v`.
- `noteOn` starts at `Math.max(e.time, ctx.currentTime)`. `noteOff` fades over `RELEASE_MS[instrument]`. `cancel` at or before the voice's start calls `source.stop(start)`, so it never sounds; a later one ramps the gain to 0 over `GHOST_FADE_MS` from `e.time` (clamped) and stops the source after the ramp. Polyphony is capped at `MAX_VOICES` per rack; the oldest voice is faded over `GHOST_FADE_MS`.
- theremin: a Tone `Synth` with `portamento` `THEREMIN_PORTAMENTO_S` into a Tone `Vibrato` (`THEREMIN_VIBRATO_HZ`, depth `THEREMIN_VIBRATO_DEPTH`), built with `{ context: tone }`; bends ramp its frequency, `control` volume moves the instrument channel with `setTargetAtTime(v, t, CONTROL_SMOOTH_S)`.
- Graph: voices → instrument channel `GainNode` (volume from `control`) → master `GainNode` → `DynamicsCompressorNode` as a limiter (threshold -3 dB, knee 0, ratio 20, attack 3 ms, release 250 ms) → `output` `GainNode` → `destination`.
- The live rack emits `sound:status` loading, ready or error per instrument; an offline rack emits nothing (CONTRACTS `InstrumentRack.load`). Live instrument-select handlers catch load failures. UI Retry may re-emit the same instrument selection; failed cache entries are reattempted, other tracks/ready samples remain intact.

### 9.3 studio (`src/studio/`)

- `transport.ts` wraps the Tone Transport captured at start-up (§7.1). `play()` starts the Transport at `ctx.currentTime + TRANSPORT_START_DELAY_S`; `loopStart` is that time plus one bar when the metronome's count-in plays. A BPM change while playing keeps the loop position: `frac = ((now − loopStart) mod D_old) / D_old`, then `loopStart = now − frac · D_new` (CONTRACTS `TransportState`). Metronome clicks are a 5 ms 1.5 kHz (downbeat 2.5 kHz) tone burst scheduled at each beat's context time.
- `playback.ts` uses `transport.scheduleRepeat(cb, PLAYBACK_WINDOW_S)`; each `cb(time)` emits, for the context-time window `[time, time + PLAYBACK_WINDOW_S)`, every unmuted note whose `cycleStart + offset` falls in it, as `note:on` with `source: 'loop'`, plus their `note:off` and `note:bend`. Scheduling a short window rather than a whole cycle makes a mute or volume change audible within one window.
- `recorder.ts`, `quantize.ts`, `tracks.ts`: as TASKS L3.2-L3.5. Quantize: `offset = (recordedOffset + strength · (round(recordedOffset / g) · g − recordedOffset)) mod loopDuration`, `g = 60 / bpm / 4`. `undo.ts` keeps, per track, a stack of takes (the note ids each recording pass or `addNotes` call added).
- `project.ts` + `storage.ts`: §10; autosave `AUTOSAVE_DEBOUNCE_MS` after the last change (not musical, so a timer is allowed under AGENTS rule 4).
- `clips.ts` decodes each `VocalClip.audio` once to an `AudioBuffer` with the live context and caches it by Blob, for playback and both exports.
- `export-audio.ts`, `export-video.ts`, `wav.ts`: §7.3-§7.5.

### 9.4 voice (`src/voice/`)

- `createVoice(ctx, mic)` starts capture at once (§8.1) and follows `transport:state`. With an empty `MediaStream` (no microphone, CONTRACTS wiring step 4), `level()` returns 0 and `hum`, `beatbox` and `recordTake` reject with `new DOMException('no microphone', 'NotAllowedError')`.
- Each recording method: wait for the next loop start, capture one loop (§8.1), process, resolve. Only one recording runs at a time; a second call rejects.
- `pitchCorrect` decodes the clip with `wav.ts` (own decoder, §7.5), runs the worker (§8.4) and encodes a new WAV Blob. The worker is created on first use and kept.
- `lyrics-client.ts`: base URL `import.meta.env.VITE_LYRICS_API_URL`, inlined at build time (§17). Unset: `lyricsAvailable()` resolves `false` without a request. Set: `GET {base}/api/health` with a `LYRICS_HEALTH_TIMEOUT_MS` timeout; no audio/text is sent by this probe. Only a deliberate user Lyrics help action calls `suggestLyrics`, which downsamples the selected clip to 16 kHz mono WAV, posts it to `/api/transcribe`, then posts the transcript to `/api/lyrics` using `server/README.md` (§9.7). Return the typed transcript/suggestions with demo = transcribe.demo OR lyrics.demo; never label a result containing bundled demo data as real. See PRIVACY §2.

### 9.5 ui (`src/ui/`, `src/styles/`)

- `start-screen.ts`: the first-run start screen behind `showStart` (TASKS L6.7, CONTRACTS "Module entry points"). It runs the start-up checks of §11, explains the camera and microphone, and resolves StartMode on the chosen click; `main.ts` creates the AudioContext, requests available devices independently only for devices mode, and requests neither in keyboard mode. Production has no Close control and Escape does nothing; after a choice both buttons stay disabled with the copy visible until `mountUI` replaces it.
- `mountUI` reads `deps.media`: without a camera the keyboard fallback is the main input; without a microphone the hum, beatbox, new vocal capture and lyrics panels are disabled with the §13 message. Without camera hide camera-dependent video export. Storage UI reads `studio.getStorageStatus()` initially and subscribes to `storage:status`; display the §13 fallback and export affordance.
- `camera-view.ts`: L6 moves the playing `<video data-camera-preview>` that `main.ts` already appended into the stage and mirrors it with CSS `transform: scaleX(-1)`; it never creates another video or requests a device. The overlay canvas draws in the mirrored coordinates of CONTRACTS `Landmark` (x = 0 is the left edge as the user sees it), so no second flip is applied to it.
- The overlay keeps only the latest `hand:frame` and draws on `requestAnimationFrame`, never inside a bus handler. A light starts when `ctx.currentTime` reaches a `note:on` event's time and lasts `LIGHT_MS`; `note:cancel` clears it at once, and `note:off` ends sustained sitar/theremin indicators. Hidden, muted or stale camera state clears hands and lights and shows "Camera paused".
- Export canvas: a separate 640x480 canvas redrawn every animation frame with the mirrored video frame plus the overlay, handed to `studio.setExportCanvas` only when a camera is available (TASKS L6.2); hide camera-dependent video export otherwise.
- `keyboard.ts`: the single production keyboard path maps physical `KeyboardEvent.code` values, labels the current layout, emits at `KEYBOARD_VELOCITY`, uses `time = perfToAudio(ctx, event.timeStamp)`, sends `note:off` on key-up and `source: 'keyboard'` (TASKS L6.4). Ignore repeat, text/select/textarea/contenteditable/modal input, but not a focused button; never map Space, Enter, Tab, Escape or arrows.
- `debug-panel.ts` (`?debug`): `vision:stats`, `outputLatency(ctx)` and `ctx.baseLatency` as separate values, and the predict flag. Missed frames and delegate show "Not available" until the contract carries them; warn when output latency exceeds `OUTPUT_LATENCY_WARN_MS` ("Bluetooth audio adds delay; use wired headphones or speakers").
- `credits.ts`: links `/samples/LICENSES.md`, and lists MediaPipe, the hand model and Basic Pitch with their licences (§4); CC BY needs the attribution visible (SAMPLES.md §9).
- Themes and type follow TASKS L6.7-L6.8 and the approved [DESIGN](design/DESIGN.md) and [tokens](design/tokens.css). Theme choice is not stored, every load starts dark, and no production text is smaller than 12 px. The silent mockup is documentation, not a production build input.

### 9.6 bench (`bench/`)

- `startBench(ctx)` (only with `?bench`) collects every `hit:log` and `vision:stats` row with `ctx.outputLatency` and `ctx.baseLatency` as separate columns (TASKS L7.1) and offers the CSV as a download.
- `analyse.ts` implements §14.4 per recorded run using independent references plus approved acoustic templates; a dev page `bench/analyse.html` takes the WAV, CSV, mode/session/run metadata, and verified reference labels when applicable, and writes explicit per-event and unmatched rows (FIXTURES.md §6).
- `summary.ts`: signed and absolute direct onset metrics, per-run unmatched/ambiguous accounting, ghost/missed-prediction/clamp metrics per §12.2. Separate optional counterfactual estimates from direct observations. Continuous theremin has its own control checks.

### 9.7 server (`server/`, optional)

A Cloudflare Worker, separate from the Pages site (§17), so the client calls it cross-origin.

| Route | Request | Response | Upstream |
|---|---|---|---|
| `GET /api/health` | none | `{ ok: true, demo: boolean }` | none |
| `POST /api/transcribe` | `multipart/form-data`, field `file` (WAV, at most `UPLOAD_MAX_MB`), optional `language` (`hi` or `en`) | `{ transcript: string, demo: boolean }` | `POST https://api.groq.com/openai/v1/audio/transcriptions`, model `whisper-large-v3-turbo`, `response_format: json` |
| `POST /api/lyrics` | JSON `{ transcript: string, language?: string }`, transcript at most `LYRICS_TEXT_MAX_CHARS` | `{ suggestions: string[], demo: boolean }` | Groq chat completions, model `openai/gpt-oss-20b`; prompt: suggest cleaner lines, keep the meaning, keep the language (Hindi, Hinglish or English) |

These shapes are the starting draft; L5 copies them into `server/README.md`, which is the authority L4 builds against (TASKS L5.4). Checked on Groq's docs: the transcription endpoint, both Whisper model ids, the 25 MB free-tier upload limit, and that `llama-3.3-70b-versatile` is now listed as Enterprise only while `openai/gpt-oss-20b` and `openai/gpt-oss-120b` are production models. The chat-completions URL (`https://api.groq.com/openai/v1/chat/completions`) was not opened (**UNVERIFIED**).

- Demo mode (TASKS L5.3): when `env.GROQ_API_KEY` is absent, health returns its status shape with `demo: true`; transcribe/lyrics return matching bundled responses with `demo: true`, without an upstream request. The user-initiated request still reaches the Worker, so consent remains necessary; clients preserve the demo flag.
- Rate limit: the Workers rate-limiting binding (wrangler ≥ 4.36.0; period must be 10 or 60 s), keyed by `CF-Connecting-IP`, limit `LYRICS_RATE_LIMIT`; over the limit returns 429. The binding is approximate and per Cloudflare location (Cloudflare docs).
- CORS: `Access-Control-Allow-Origin` echoes the request origin only when it is in `env.ALLOWED_ORIGINS` (the Pages URL and `http://localhost:5173`); `OPTIONS` answers preflight.
- The key lives only in Worker secrets (`wrangler secret put GROQ_API_KEY`); the Worker logs no transcript or audio.

## 10. Storage (IndexedDB)

`idb-keyval` (PLAN §4) cannot version a database: `createStore` opens it with no version number, and its docs say it cannot add a store to an existing database or two stores to one database. So Airchestra uses one database with one store and versions the records, not the database.

| Key | Value |
|---|---|
| `schema` | `number`, the highest schema version written (`STORAGE_SCHEMA_VERSION`, starts at 1) |
| `m:<projectId>` | `{ id, name, updatedAt }`, for `listProjects` without reading audio |
| `p:<projectId>` | `{ v: number; project: Project }`, `Project` exactly as CONTRACTS `types.ts`, vocal Blobs inside it |
| `last` | id of the last opened project |

- Store: `createStore('airchestra', 'kv')`.
- Save: write `p:id` and `m:id` in one transaction with the existing `setMany`; update `last` on successful open/create (include it in the same save transaction for the current project). Delete: `delMany` for project/meta and `last` if it refers to the deleted project. List: `keys()` filtered by `m:`, then `getMany`. On start, asynchronously restore valid `last` and emit project/transport state; if absent, open a new project.
- Load: if `record.v < STORAGE_SCHEMA_VERSION`, apply `migrate[v]` for each step in order (`migrate.ts`), write the result back, then use it. A change to `Project` in CONTRACTS bumps `STORAGE_SCHEMA_VERSION`, adds one migration step, and adds a test that loads a stored object of the previous version.
- After the first successful save, ask `navigator.storage.persist()` once if supported; record the outcome, do not promise data cannot be evicted.
- Size: a vocal take is `VOCAL_CLIP_BYTES_PER_S` per second, and a vocal track holds two (`clip` and `rawClip`).
- `storage.ts` takes the `idb-keyval` functions as parameters. Tests use the in-memory mock for round trips, independent injected open rejection and quota rejection for failure behaviour, and a browser-backed reload in L6 (§14).
- Store state is explicitly typed as CONTRACTS `StorageStatus`: opening while restoration is pending; persistent after successful open/save; memory when open is unavailable; quota when a save fails for space; migration-error if a record cannot be safely migrated. L3 retains current project in memory on storage failure and leaves prior persisted data untouched; export remains possible. Failed migration never overwrites the original record. L3 emits status on changes; UI reads the getter on mount so it cannot miss startup errors. Avoid clearing storage or treating persistence as backup. Failed sample load on project restoration is not a storage failure and cannot erase the restored contents.

## 11. Browsers, autoplay and permissions

Targets: Chrome and Brave on desktop ([PLAN.md §4](PLAN.md#4-stack)). Answers finding 11.

Start-up checks (§13): secure context (`https:` or `localhost`) and usable Web Audio are essential for playing; failure blocks the unsupported studio with a reason. Device-specific capability failures must not block keyboard/audio mode: missing `getUserMedia` disables capture; missing frame callbacks/WASM disables tracking; missing AudioWorklet disables voice capture. WebGL2 selects GPU vs CPU fallback. IndexedDB failure uses memory; MediaRecorder WebM capability and available camera determine video-export visibility. Keyboard mode deliberately requests no devices. Treat optional permission API failure as unknown, not permission denied.

Autoplay: the AudioContext is created and resumed right after the Start click resolves `showStart` (CONTRACTS wiring step 1), so the page already has a user gesture. If `ctx.state` is not `'running'` afterwards, the UI shows one "Turn on sound" button that calls `ctx.resume()`. The camera `<video>` is muted, so it may play without a gesture.

Permissions: when supported, query camera/microphone permission status without prompting; unsupported query/rejection means unknown and must not disable a supported device. On device mode, request supported, not-known-denied devices independently under CONTRACTS wiring step 2. Never issue a combined request or automatically repeat a refusal. Keyboard mode skips both. Actual prompt sequencing is browser-controlled; test on Chrome and Brave. Device-busy retry requires user action; overconstrained camera may retry with basic constraints only as §13 specifies.

Brave, Shields up and down. Brave's own wiki now describes its protections only in general terms (randomised values derived from a per-session, per-site seed, meant to be imperceptible). Specific behaviour, from Brave's GitHub issues:

| Brave behaviour | Source | Effect on Airchestra | Check |
|---|---|---|---|
| Camera and microphone through `getUserMedia` work | PLAN §4 | none | first-run screen in Brave |
| Web Speech API blocked | PLAN §4 | none: Airchestra records audio and uses no speech API | — |
| Script-readable Web Audio output is altered slightly (`AudioBuffer.getChannelData`/`copyFromChannel`, `AnalyserNode` reads) | issues #16179 (2021), #42356 (2024); a stricter mode once replaced it with noise up to 1 % of full scale, #9187 (2020) | L3 reads the rendered export with `getChannelData`: a tiny, inaudible change. L1, L4 and L7 never read samples through these APIs: worklet frames, own WAV decoder, `Float32Array` into Basic Pitch | L7 renders a 1 kHz sine offline in Brave Shields up and down and reports the largest difference from the exact sine |
| Whether AudioWorklet input samples are altered | **UNVERIFIED** | voice analysis | same page: an `OscillatorNode` into the capture worklet on an `OfflineAudioContext`, compared sample by sample with the exact sine |
| `getChannelData` reported to stall on large buffers | issue #26507 (2022) | export of long songs | L3 times a 4-loop export in Brave against `BUDGET_EXPORT_RTF` |
| Timer precision of `performance.now()` and frame timestamps | discussed in issue #24681 (2022); current behaviour **UNVERIFIED** | latency numbers | the spike page logs the smallest non-zero step of 10,000 `performance.now()` reads per browser |
| Canvas and WebGL readback farbling | issue #35646 (2024) | MediaPipe's GPU path reads results back from WebGL; any effect is **UNVERIFIED** | landmark 8 jitter on a still hand (as `JITTER_MAX`) in Chrome and in Brave Shields up and down |

The report's latency numbers come from Chrome unless the spike shows Brave is no different (§5.2). If a Brave check fails, the first-run screen tells Brave users how to lower Shields for the site, and the report says which numbers were taken with Shields up.

## 12. Numbers with units

Answers finding 27. Each number is defined once, here or in the file named. Kinds: **measured** (a result, never typed into code), **budget** (a target checked by measurement), **start** (a starting value the owning lane tunes on fixtures and reports in its PR), **tolerance** (a test threshold), **fact** (checked on 2026-12-24). These are spec names, not contract constants: a lane that needs one in code declares it in its own folder under the same name; none goes into `src/contracts/` unless Prince moves it there.

### 12.1 Defined in `constants.ts`, measured here

| Name | Defined in | How it is measured |
|---|---|---|
| `PREDICT_HORIZON_MS` | CONTRACTS `constants.ts` | p95 of `LAT_TAP_TO_HEARD`, rounded up to 5 ms (§5.2) |
| `FRAME_LAG_MS` | CONTRACTS `constants.ts` | spike, per field (§5.2) |
| `PREDICT_HISTORY_MS` | CONTRACTS `constants.ts` | tuned in 80-120 ms by the strike fixtures' predicted-minus-label error (TASKS L1.4) |
| `GHOST_WINDOW_MS`, `GHOST_FADE_MS` | CONTRACTS `constants.ts` | `ghost.take.json` (FIXTURES.md §3) and the offline render check of TASKS L2's done-when |
| `TARGET_FPS`, `FALLBACK_FPS` | CONTRACTS `constants.ts` | delivered rate is `VisionStats.fps`; every lane's logic must pass at `FALLBACK_FPS` |
| `STRIKE_PREDICT_TOL_MS` | TASKS L1 done-when (15 ms) | predicted `time` minus label on strike fixtures, at the recorded rate and at 30 fps |
| `PITCH_CENTS_TOL` | TASKS L4 done-when (10 cents) | §8.5 |
| `EXPORT_TAIL_S` | TASKS L3.7 (2 s) | length of the WAV beyond `loops · loopDuration` |
| `SAMPLE_LOAD_S` | TASKS L2 done-when (3 s "each", read here as per instrument) | `sound:status` `loading` to `ready` for one instrument, DevTools cache disabled, on Prince's connection |

### 12.2 Latency and outcome metrics (measured, L1 and L7)

| Name | Unit | Definition and method |
|---|---|---|
| `LAT_TAP_TO_HEARD` | ms | click onset minus acoustic tap onset in one recording, prediction off (§5.2, §14.4); reported as n, mean, p50, p95 (nearest rank), max per browser |
| `ONSET_ERR` | ms | actual audible onset minus independent reference onset for a matched event, signed: negative early, positive late; report signed mean/median, range and early/late counts per direct arm |
| `ABS_ONSET_ERR` | ms | abs(ONSET_ERR) per matched event, report mean/p50/p95 (nearest rank) and max; p95 is the primary comparison, not signed p95 |
| `BENCH_REFERENCES_MIN` | count = 100 | planned minimum attempted valid reference gestures per discrete instrument across both conditions in the primary browser, balanced between modes as practicable; independent crossing method required for guitar/sitar or mark acoustic NOT MEASURED |
| `UNMATCHED_REF_COUNT` / `UNMATCHED_SOUND_COUNT` | count | independent reference events or audible onsets with no defensible match, per run; report ambiguous counts separately and never infer good timing from omissions |
| `COUNTERFACTUAL_ONSET_EST` | ms | optional estimate = direct signed error + other scheduled start minus active scheduled start (converted to ms), only when both logged estimates exist; separate diagnostic, never pooled with actual other-arm observations |
| `GHOST_RATE` | % | ghosts / (hits + ghosts), from `hit:log` |
| `MISSED_RATE` | % | missed-predictions / (hits + missed-predictions), diagnostic missed-prediction rate, not a missed physical gesture rate |
| `CLAMP_SHARE` | % | predicted notes whose `HitLog.predictedStart` is more than 1 ms after `predictedTime` |
| `MISSED_FRAMES` | % | `presentedFrames` gaps per frame over 60 s; budget below |

### 12.3 Per-frame and per-module budgets

| Name | Value | Kind | How measured |
|---|---|---|---|
| `BUDGET_TRACK_MS` | ≤ 10 ms at 60 fps, ≤ 20 ms at 30 fps | budget | `VisionStats.trackMs`, GPU delegate, Prince's laptop. The model card gives 12.27 ms on a Pixel 6 GPU; laptop figures are **UNVERIFIED** until day 4 |
| `BUDGET_ENGINE_MS` | ≤ 1.0 ms per frame, two hands | budget | `performance.now()` around `engine.push`, dev builds, shown in the debug panel |
| `BUDGET_OVERLAY_MS` | ≤ 3 ms per animation frame | budget | `performance.now()` around the overlay draw, dev builds |
| `MISSED_FRAMES_MAX` | ≤ 2 % | budget | `MISSED_FRAMES` with the full UI running |
| `BUDGET_HUM_RTF` | ≤ 0.5 (inference time / audio length) | budget | `performance.now()` around `evaluateModel`, second run (the first includes model load) |
| `BUDGET_PSOLA_RTF` | ≤ 0.25 | budget | worker time / clip length |
| `BUDGET_EXPORT_RTF` | ≤ 0.5 | budget | render plus encode time / exported length, 4 loops |
| `BUDGET_COLD_START_S` | ≤ 10 s | budget | start click to first `hand:frame` with tabla `ready`, empty cache, Prince's connection |
| `BUDGET_WARM_START_S` | ≤ 3 s | budget | same, second visit |
| `BUNDLE_INITIAL_KB_GZ` | ≤ 400 KB | budget | gzip column of `vite build` for the entry JS and CSS; lazy chunks and `public/` excluded |
| `DECODED_SAMPLES_MAX_MB` | ≤ 64 MB | budget | sum of `length · channels · 4` bytes over the decoded-buffer cache |
| `OUTPUT_LATENCY_WARN_MS` | 60 ms | start | `outputLatency(ctx)` above it shows the Bluetooth warning (§9.5) |

### 12.4 Sizes and limits

| Name | Value | Kind | Source or method |
|---|---|---|---|
| `SIZE_VISION_WASM` | 13,793,926 B (+ 345,233 B loader) | fact | `@mediapipe/tasks-vision` 1.5.0 file listing |
| `SIZE_HAND_MODEL` | 7,819,105 B | fact | HTTP `Content-Length` of the pinned URL (§4) |
| `SIZE_BASIC_PITCH_MODEL` | 916,929 B (174,537 + 742,392) | fact | `@spotify/basic-pitch` 1.0.1 file listing |
| `PAGES_FILE_MAX_MIB` | 25 MiB per file; 20,000 files on the Free plan | fact | Cloudflare Pages limits page |
| `SAMPLE_MAX_S` | tabla 1.5 s; drumkit 1.5 s, but `crash` and `hat_open` 3.0 s; keys 2.4 s; guitar 3.0 s; sitar 4.0 s | budget | file length, `samples.test.ts` |
| `SAMPLE_FADE_MS` | 50 ms | start | cosine fade where a sample is cut (SAMPLES.md §2) |
| `SAMPLE_SET_MAX_MB` | 8 MB (10^6 bytes) per instrument folder | budget | sum of file sizes, `samples.test.ts`; 8 MB loads in about 2.6 s at 25 Mbit/s, inside `SAMPLE_LOAD_S` |
| `VOCAL_CLIP_BYTES_PER_S` | 96,000 B/s | fact | 48,000 samples/s × 2 bytes, mono |
| `FIXTURE_TAKE_MAX_MB` | 5 MB per landmark take | budget | file size (FIXTURES.md §1.1) |
| `UPLOAD_MAX_MB` | 25 MB | fact | Groq free-tier upload limit; the server rejects larger with 413 |
| `LYRICS_TEXT_MAX_CHARS` | 2,000 characters | start | server rejects longer with 413 |
| `LYRICS_RATE_LIMIT` | 10 requests per 60 s per IP | start | Workers rate-limit binding (§9.7) |
| `LYRICS_HEALTH_TIMEOUT_MS` | 3,000 ms | start | client gives up and hides lyrics |

### 12.5 Vision parameters (L1)

| Name | Value | Kind | Notes |
|---|---|---|---|
| `ONE_EURO_MIN_CUTOFF_HZ` | 1.0 Hz | start | §6.1 |
| `ONE_EURO_BETA` | 20 Hz per (normalised unit/s) | start | §6.1 |
| `ONE_EURO_D_CUTOFF_HZ` | 1.0 Hz | start | §6.1 |
| `SMOOTH_LAG_MAX_MS` | 5 ms | budget | mean smoothed crossing time minus label, strike fixtures |
| `JITTER_MAX` | 0.002 (normalised; 1.3 px across, 1.0 px down at 640x480) | budget | std of smoothed landmark 8 `y`, still hand in `idle.take.json` |
| `TRACK_RESET_MS` | 100 ms | start | gap in a hand's `HandFrame.time` after which filters and predictor state reset |
| `PREDICT_MIN_SAMPLES` | 3 samples | start | §6.3 |
| `PREDICT_MIN_APPROACH_MS` | 30 ms | start | §6.3; tuned on `ghost.take.json` |
| `BEND_DEADBAND_ST` | 0.05 semitone | start | §6.6 |
| `LABEL_FIT_MS` | 50 ms each side | start | FIXTURES.md §3 |
| `BEND_TOL_ST` | 0.25 semitone | tolerance | sitar and theremin bends against reference (FIXTURES.md §3) |
| `VOLUME_TOL` | 0.05 (of the 0-1 range) | tolerance | theremin volume against reference |
| `LATENCY_SPIKE_TAPS_MIN` | 30 taps per browser | budget | TASKS L1.0b ("30+") |
| `SPIKE_CLICK` | 10 ms chirp, 1 kHz to 6 kHz, amplitude 0.8, 0.5 ms raised-cosine edges | start | §5.2; the 10 ms is TASKS L1.0b's |
| `ACOUSTIC_PATH_DIFF_M_MAX` | 0.34 m | budget | difference between the phone's distances to the tap point and to the speaker; at 343 m/s it adds at most 1 ms |

### 12.6 Sound and studio parameters (L2, L3)

| Name | Value | Kind | Notes |
|---|---|---|---|
| `VEL_GAIN_FLOOR` | 0.1 | start | §9.2 gain curve |
| `VEL_LP_MIN_HZ`, `VEL_LP_MAX_HZ` | 800 Hz, 20,000 Hz | start | §9.2 lowpass curve |
| `RELEASE_MS` | keys 150, guitar 120, sitar 250, tabla and drumkit 30, theremin 80 ms | start | fade on `note:off` |
| `MAX_VOICES` | 32 voices per rack | start | oldest voice stolen with a `GHOST_FADE_MS` fade |
| `BEND_SMOOTH_S` | 0.01 s | start | `setTargetAtTime` time constant for `note:bend` |
| `CONTROL_SMOOTH_S` | 0.02 s | start | same, for `control` volume |
| `THEREMIN_PORTAMENTO_S` | 0.05 s | start | Tone `Synth` portamento |
| `THEREMIN_VIBRATO_HZ`, `THEREMIN_VIBRATO_DEPTH` | 5.5 Hz, 0.1 | start | Tone `Vibrato` |
| `TRANSPORT_START_DELAY_S` | 0.1 s | start | `play()` start offset, so the first beat is never in the past |
| `PLAYBACK_WINDOW_S` | 0.1 s | start | §9.3 |
| `AUTOSAVE_DEBOUNCE_MS` | 500 ms | start | §9.3 |
| `LIGHT_MS` | 120 ms | start | pad light after `note:on` (L6) |
| `KEYBOARD_VELOCITY` | 0.8 | start | velocity of keyboard and mouse `note:on` (L6.4) |
| `CLICK_GAIN` | 0.02 | start | metronome click peak; joins after L2's 0.98 ceiling |
| `TEMPO_BPM` | 40–240 BPM | limit | UI clamps tempo to this range |
| `TIME_SIGNATURES` | 4/4, 3/4, 6/8 | limit | only supported meter choices |
| `VIDEO_BITRATE_BPS`, `AUDIO_BITRATE_BPS` | 4,000,000 bit/s, 128,000 bit/s | start | MediaRecorder (§7.4) |
| `VIDEO_TIMESLICE_MS` | 1,000 ms | start | MediaRecorder chunk interval |

### 12.7 Voice parameters (L4)

| Name | Value | Kind | Notes |
|---|---|---|---|
| `CAPTURE_CHUNK_FRAMES` | 2,048 frames (42.7 ms) | start | §8.1 |
| `GATE_OPEN_DBFS`, `GATE_CLOSE_DBFS` | -50 dBFS, -56 dBFS | start | 10 ms RMS |
| `GATE_HOLD_MS` | 50 ms | start | §8.1 |
| `TAKE_ARM_MARGIN_S` | 0.05 s | start | a take never starts less than this after it is armed |
| `BEATBOX_FFT`, `BEATBOX_HOP` | 1,024 samples (21.3 ms), 256 samples (5.3 ms) | start | §8.2 |
| `BEATBOX_DELTA` | 0.07 (of the normalised flux) | start | §8.2 |
| `BEATBOX_MIN_IOI_MS` | 60 ms | start | §8.2 |
| `BEATBOX_FEATURE_MS` | 30 ms | start | §8.2 |
| `KICK_LOW_RATIO` | 0.5 | start | §8.2 |
| `KICK_CENTROID_MAX_HZ`, `HAT_CENTROID_MIN_HZ` | 1,000 Hz, 4,000 Hz | start | §8.2 |
| `BEATBOX_ONSET_TOL_MS` | 10 ms | tolerance | FIXTURES.md §5 |
| `HUM_MIN_NOTE_MS` | 100 ms | start | §8.3 |
| `HUM_ONSET_TOL_MS` | 100 ms | tolerance | reported, not gated |
| `PITCH_WINDOW` | 2,048 samples (42.7 ms) | start | pitchy input length; the 10 ms hop is TASKS L4.6's |
| `PITCH_CLARITY_MIN` | 0.9 | start | §8.4 |
| `PITCH_MIN_HZ`, `PITCH_MAX_HZ` | 70 Hz, 1,000 Hz | start | §8.4 |
| `PSOLA_GLIDE_MS` | 20 ms | start | §8.4 |
| `PSOLA_SETTLE_MS` | 30 ms | tolerance | excluded after each target change (§8.5) |

### 12.8 Cross-correlation method (L1 spike, L7 bench)

| Name | Value | Kind | Notes |
|---|---|---|---|
| `XCORR_MIN` | 0.5 (normalised correlation) | start | peak accepted as a synthesised onset |
| `PAIR_MAX_MS` | 400 ms | start | symmetric maximum absolute separation for association of an isolated reference/sound pair (§14.4); not a performance target |
| `TAP_MIN_IOI_MS` | 150 ms | start | minimum spacing of taps and of synthesised onsets |
| `TAP_HP_HZ` | 2,000 Hz | start | high-pass before tap detection |
| `TAP_THRESHOLD` | 8 × noise floor | start | §14.4 |
| `ANALYSER_SYNTH_TOL_MS` | 0.5 ms | tolerance | seeded synthetic fixture error tolerance for clean known early/late delays, not claimed physical accuracy |

## 13. Error handling

Rules: nothing fails silently; every failure that changes what the user can do shows one plain sentence and, where possible, a way forward; the debug panel and the console get the technical detail. The bus (L0) calls each handler in its own `try`/`catch`, logs the event name and the error, keeps calling the other handlers, and in dev builds rethrows the error from a microtask so tests and the console still see it. `main.ts` adds a global `unhandledrejection` handler that does the same.

| Failure | Detected by | Behaviour | User message |
|---|---|---|---|
| Not a secure context | `window.isSecureContext` | stop at the start screen | "Open Airchestra over https or on localhost." |
| Essential platform unsupported (§11) | start-up checks | stop at the start screen | "Airchestra needs a supported browser with Web Audio." |
| Optional capture, tracking or storage capability missing | §11 start-up checks | retain independently available features; keyboard, voice or memory fallback as appropriate | use the relevant device/storage message below |
| Camera refused or missing (`NotAllowedError`, `NotFoundError`) | independent request (CONTRACTS wiring step 2); no automatic re-prompt | keyboard/mouse, audio export; granted voice still works; camera video export hidden | "No camera: play with the keyboard, or allow the camera in site settings." |
| Microphone refused or missing | independent request or voice capability check | hum, beatbox, new vocal capture and lyrics panels disabled; existing clips remain playable/exportable | "No microphone: voice features are off." |
| Device busy (`NotReadableError`) | same | show a Reload button (`location.reload()`); after reload the user starts again from the start screen | "Another app is using the camera or microphone." |
| `OverconstrainedError` | same | retry once with `video: true` | none |
| AudioContext not running after the click | `ctx.state` | "Turn on sound" button calls `ctx.resume()` | "Click to turn on sound." |
| WASM or model missing (404) | `createFromOptions` rejects | keyboard mode; user message waits for a contracted L1 failure signal | "Hand tracking could not load." |
| GPU delegate fails | first `createFromOptions` rejects | retry on CPU (§4); delegate shows "Not available" in the UI until `VisionStats` carries it | none |
| Delivered FPS below `FALLBACK_FPS` for 5 s | `vision:stats` | keep running | "The camera is slow (n fps): close other tabs or add light." |
| A sample set fails to load | `sound:status` `error` | that instrument greyed out with retry; others unaffected | "Tabla sounds did not load. Retry." |
| Basic Pitch import, model or inference fails | `hum.ts` | pitchy fallback (§8.3); the result is labelled "basic" | none |
| PSOLA worker fails | `pitch-correct.ts` | snap fallback (§8.4); if that fails, the raw clip stays | "Pitch correction failed; the original take is kept." |
| Transport changed during a take | §8.1 | take rejected | "Tempo or loop changed during the take. Record again." |
| Lyrics route unreachable | `lyricsAvailable()` false | lyrics panel hidden | none |
| Lyrics route returns 429 | `lyrics-client.ts` | keep the panel | "Too many requests; try again in a minute." |
| `Tone.Offline` throws or renders silence | `export-audio.ts` | plain `OfflineAudioContext` fallback (§7.3); if both fail, nothing is changed | "Export failed." |
| No WebM type for MediaRecorder or no usable camera | capability/media check | video export hidden; WAV remains available | none |
| MediaRecorder `error` event | `export-video.ts` | stop, discard, restore metronome | "Video export failed." |
| IndexedDB cannot open | `storage.ts`; storage:status memory | in-memory session; export available | "Projects will not be saved in this window." |
| `QuotaExceededError` on save | `storage.ts`; storage:status quota | keep current project in memory, leave prior persisted record intact, offer audio export | "Storage is full; export your song to keep it." |
| A migration throws | `migrate.ts`; storage:status migration-error | stored record left untouched; a new project opens | "Project <name> could not be opened." |
| Tab hidden | `visibilitychange` | vision resets immediately and releases held notes; overlay clears hands/lights; audio and loop continue; resume when frames return without a prompt | "Camera paused." |
| Camera track muted | video track `mute` event | same immediate reset/release and overlay clear; resume when frames return without a prompt | "Camera paused." |

## 14. Testing

[TEST_PLAN](quality/TEST_PLAN.md), [TEST_MATRIX](quality/TEST_MATRIX.md) and [TRACEABILITY](quality/TRACEABILITY.md) index planned case evidence; they do not change the PR gates. The lane PR gate is AGENTS.md rule 7 and TASKS done-when (`npm run build`, `npm test`); E2E is L6's lane check, and is also required for configured main preview deployment by §16.

### 14.1 Vitest

Config lives in `vite.config.ts`:

```ts
test: {
  environment: 'node',
  include: ['src/**/*.test.ts', 'bench/**/*.test.ts', 'server/src/**/*.test.ts'],
  exclude: ['src/ui/e2e/**', 'node_modules/**'],
}
```

A DOM test opts in per file with `// @vitest-environment jsdom`. Tests make no network calls (`fetch` is stubbed), read no clock (clocks and ids are injected), and seed any random signal (a 32-bit seeded generator such as mulberry32 written in the test).

### 14.2 What each lane tests

| Lane | Tests |
|---|---|
| L0 | Startup mode/independent permission tests (TASKS L0); `clock.test.ts`: the two CONTRACTS cases. `bus.test.ts`: subscription order, unsubscribe, a throwing handler does not stop the others. `instruments.test.ts`: INSTRUMENTS §3's C major row for degrees 0-14, a tie in `snapToScale` goes to the lower note, every scale's intervals |
| L1 | `frame-time`: field chosen once, lag subtracted, non-increasing times skipped. `smoothing`: output equals the §6.1 formula step by step; uneven `Te`; reset. `crossing`: both directions, `x0` inclusive and `x1` exclusive, the 0.6 speed floor, velocity at 0.6 and 3.0, re-arm. `predictor`: an exact quadratic trajectory gives its crossing to 1e-6 s; no emission beyond the horizon; no crossing when decelerating to a stop. `engine` on every take (FIXTURES.md §3), at the recorded rate and at 30 fps. Voicing for C major chord 1 is 48 52 55 60 64 67. `analyse.ts` on the synthetic recording (§14.4) |
| L2 | Sample failure/retry isolation and cache eviction (TASKS L2); layer choice and both velocity curves; `tone-context` picks the global context only when `rawContext` matches; a cancel at or before a voice's start never sounds (scheduling decisions are pure functions). `samples.test.ts` reads `INSTRUMENTS` and `public/samples/**`: every listed file exists; RIFF/WAVE PCM 16-bit mono at `SAMPLE_RATE`; the first sample at 10 % of the file's peak is within the first 48 samples (1 ms, INSTRUMENTS §6); length within `SAMPLE_MAX_S` plus 1 ms; each folder within `SAMPLE_SET_MAX_MB`; `LICENSES.md` has a row per file. It fails for instruments in `ENABLED_INSTRUMENTS` and only reports for the rest |
| L3 | Storage state, last-project restore and injected open/quota failure including no loss of prior data (TASKS L3, §10); context time → loop time → context time round trip; quantize at strengths 0, 0.5 and 1; BPM rescale of `offset`, `recordedOffset`, `duration` and `bends[].at`; `loopStart` re-anchor keeps the loop position; playback window boundaries; project round trip and one migration through the in-memory store; WAV golden vector (§7.5). The 5-minute drift check of TASKS L3 is run by hand and reported |
| L4 | Empty mic stream and optional lyrics client demo flag/no implicit content upload (TASKS L4); WAV golden vector; resampler: a 1 kHz sine keeps its frequency and level, a 15 kHz sine is at least 60 dB down after 48 kHz → 22,050 Hz; gate; take-window arithmetic (§8.1); beatbox and hum on the fixtures (FIXTURES.md §5); pitch correction on the generated sweep (§8.5) |
| L5 | the request handler as a plain function in Node: demo mode, CORS allow and deny, size limits (413), the rate-limit binding mocked to refuse (429) |
| L6 | key maps, note names (INSTRUMENTS §3), overlay coordinates; explicit startup/refusal paths, per-instrument Retry and storage-status UI tests; real IndexedDB reload and Playwright smoke (§14.5) |
| L7 | CSV writer columns; separate direct/estimate summary math and null/unmatched rows; signed/ambiguous/unmatched analyser synthetic checks (§14.4); continuous family not counted as hits |

Basic Pitch under Vitest runs on TF.js's CPU backend in Node, with the model passed as `tf.loadGraphModel(tf.io.fromMemory(...))` built from the files in `node_modules`. Whether that is fast enough for the hum fixture is **UNVERIFIED**; if it takes more than 60 s, L4 marks that one test `skip` with the reason, runs the fixture through Basic Pitch on its dev page instead, and says so in the PR (AGENTS rule 10).

### 14.3 Fixtures

Every fixture, its recording and its labels: [FIXTURES.md](FIXTURES.md).

### 14.4 Cross-correlation latency method

L1's `src/vision/spike/analyse.ts` and L7's `bench/analyse.ts` implement the same signed association policy independently because of lane boundaries. L7 writes the full report method in `docs/report/latency-method.md` before bench collection. Values are owned by §12.2 and §12.8. This is a proposed test method, **UNVERIFIED on hardware** until the spike.

**Strike reference.** Use tabla, drumkit and keys individually, isolated hits, controlled sample/note/velocity and unchanged output configuration where practicable. Align the intended camera strike line with a physical tap reference; place the external microphone approximately equidistant from tap and speaker using FIXTURES §4 geometry. Record reference-only and speaker-only calibration clips in the same setup; retain their hashes and anchor the speaker template to the actual recorded acoustic onset (compare with approved exact source sample). No overlapping windows for isolated benchmark trials: references separated by more than twice PAIR_MAX_MS and sufficiently for the sample tail; an ambivalent or clipped recording is not a valid timing observation. Save raw recordings and metadata; do not tune matching rules to make prediction look better. The reactive day-4 spike uses its own fixed click.

```
1. detect audible onsets
   c[k] = Σ_n r[k+n] s[n] / (‖s‖ · ‖r[k .. k+len(s))‖)
   find isolated peaks ≥ XCORR_MIN, refine with parabolic interpolation;
   locate actual acoustic onset using the calibrated template anchor.
   Retain low-confidence/ambiguous candidates and settings.
2. detect independent reference onsets
   Detect taps using the high-pass transient detector (TAP_HP_HZ, TAP_THRESHOLD,
   TAP_MIN_IOI_MS). Compare against tap-only calibration.
   When a sound overlaps a possible tap, fit/subtract the aligned calibrated
   speaker template (least-squares amplitude), then inspect the residual.
   Never blanket-mask the sound interval: it could erase an early/close tap.
   If the residual cannot reliably identify the tap, mark ambiguous; inspect
   raw waveform and independently synchronized reference evidence if available.
3. associate without direction bias
   Candidate pair iff |soundOnset - referenceOnset| <= PAIR_MAX_MS.
   Match one-to-one in time order; for deliberately isolated trials accept
   only mutually unique candidates. If multiple plausible pairs, flag
   ambiguous instead of choosing a favorable pairing or shifting later rows.
   Keep every unpaired reference and unpaired sound; don't pair by CSV index.
   Match app log rows only when independently defensible via run/event metadata;
   missing/ambiguous log association does not change valid acoustic error.
4. error_ms = 1000 * (soundTimeSec - referenceTimeSec)
   negative = early, positive = late; abs_error_ms = |error_ms|.
   Missing and ambiguous items have null error, never zero.
5. report signed bias/early/late and absolute error distribution, with attempted,
   matched, unmatched and ambiguous counts; retain per-event data and settings.
```

**Direct A/B comparison.** Record prediction on and off as separate audible runs within matched sessions; alternate or counterbalance run order, keep commit, browser, camera, output device, instrument, task, tempo and analysis settings constant, record deviations. Both conditions need valid external measurements. Compare p95 ABS_ONSET_ERR and report signed errors, sample sizes and unmatched/ambiguous counts alongside it. Log-derived GHOST_RATE/MISSED_RATE/CLAMP_SHARE describe predictor diagnostics, not external missed gestures. COUNTERFACTUAL_ONSET_EST is optional, separately labelled estimate only, calculated from a direct signed error plus the other minus active logged start estimate in milliseconds when both values exist. Never use it as the actual unplayed arm, impute missing observations or count it in the direct comparison. Low/unequal matched coverage limits any improvement claim.

**Other gesture families.** Guitar/sitar: fixtures test expected crossings, notes/bends and mirror; if claiming crossing-to-heard latency, record separate externally synchronized video+audio with a visible reference line/plane and label crossings in the external video independent of application timestamps. Verify A/V sync using a simultaneous visible/audible reference at the start/end, report frame-time/sync uncertainty, match only unambiguous isolated crossings with known sound reference and mode. If dense polyphonic strums, occlusion, synchronization, or ambiguous pairing make this invalid, report observable fixture/interaction results and acoustic timing NOT MEASURED for that family, not a strike benchmark. Do not treat table taps as ground truth for continuous free-air gestures.

Theremin: no predictor, no discrete hit:log or prediction on/off metric. Use recorded fixture pitch and volume tolerance (TASKS L1 day-16) and manual checks of actual audible pitch/volume response and hand loss. Optional externally calibrated continuous step/transition latency may be reported separately with defined threshold, timestamps and uncertainty; unless separately validated, label it NOT MEASURED. Never compare with discrete hit metrics.

**Deterministic analyser tests.** Generate a seeded noise fixture with known isolated references and calibrated short sound templates, using both negative and positive delays (including near-zero and overlap), enough spacing for the pairing window, one missing sound, one unmatched extra sound and deliberately ambiguous candidates. Clean pairs must recover signed delays within ANALYSER_SYNTH_TOL_MS; missing/ambiguous records remain null and counted, additional onsets must not shift later pairings. Check signed and absolute summaries and differing mode tags; tests must not insert a fake acoustic value for an unmeasured condition. Generated synthetic cases validate software logic, not laptop latency.

### 14.5 Playwright smoke test (L6)

`playwright.config.ts` (L0, values from L6):

```ts
export default defineConfig({
  testDir: 'src/ui/e2e',
  webServer: { command: 'npm run build && npm run preview -- --port 4173 --strictPort',
               url: 'http://localhost:4173', reuseExistingServer: !process.env.CI },
  use: {
    baseURL: 'http://localhost:4173',
    permissions: ['camera', 'microphone'],
    launchOptions: { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream',
                            '--autoplay-policy=no-user-gesture-required'] },
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
```

`smoke.spec.ts`: open `/`, click start, wait for the studio shell; add a tabla track and arm it; record; press the tabla keyboard keys eight times; stop; play; expect the lane to draw at least eight notes; export audio and `waitForEvent('download')`; the file name ends in `.wav` and the file is larger than 44 bytes. Chromium's fake camera shows a test pattern with no hands, which exercises the tracker's start-up and the GPU-to-CPU fallback in CI. Extend the smoke suite: explicit keyboard-only choice intercepts/records getUserMedia calls (zero); refused-camera, refused-mic and both-refused flows use stubbed/controlled device outcomes, sample Retry and storage-status rendering have isolated UI tests. Save representative project with notes/settings and permitted fixture clip via test setup through the real IndexedDB-backed application; reload in the same fresh browser context, verify restored values and ability to export. In CI intercept configured health/demo routes as needed; never send user media/text or real keys. Real device prompts and Chrome/Brave behaviour are separately verified manually; fake devices are not proof. The three Chromium switches and Playwright permission names remain UNVERIFIED in this environment.

## 15. npm scripts

| Script | Command | Notes |
|---|---|---|
| `predev`, `prebuild` | `node scripts/copy-assets.mjs` | §4 |
| `dev` | `vite` | also serves the dev pages (§3) |
| `build` | `tsc && vite build` | the template's form; `tsconfig.json` has `noEmit` |
| `preview` | `vite preview` | |
| `test` | `vitest run` | §14.1 |
| `test:watch` | `vitest` | |
| `test:e2e` | `playwright test` | L6 owns suite; L0 integrated CI gate |
| `typecheck` | `tsc` | |
| `lint` | `eslint .` | |
| `format`, `format:check` | `prettier --write .`, `prettier --check .` | |

`server/package.json` (L5): `dev` = `wrangler dev`, `deploy` = `wrangler deploy`, `typecheck` = `tsc`.

## 16. CI (GitHub Actions)

`.github/workflows/ci.yml` (L0). The required lane check mirrors AGENTS rule 7 and TASKS done-when: build and test. Lint and format run but do not block. Main preview deployment additionally requires the integrated E2E job and a present smoke suite; no separate untested rebuild is deployed. A main push before the smoke test exists reports preview unavailable, not a passed E2E.

```yaml
name: ci
on:
  pull_request:
  push:
    branches: [main]
concurrency: { group: "ci-${{ github.ref }}", cancel-in-progress: true }
permissions: { contents: read }
jobs:
  check:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7.0.1
      - uses: actions/setup-node@v7.2.0
        with: { node-version-file: .nvmrc, cache: npm }
      - run: npm ci
      - run: npm run lint
        continue-on-error: true
      - run: npm run format:check
        continue-on-error: true
      - run: npm test
      - run: npm run build
  e2e:                                   # L6 PR check and main preview gate
    needs: check
    if: github.head_ref == 'l6-ui' || (github.event_name == 'push' && github.ref == 'refs/heads/main')
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7.0.1
      - id: smoke_files
        name: Check smoke-suite readiness
        env:
          EVENT_NAME: ${{ github.event_name }}
        run: |
          if test -f src/ui/e2e/smoke.spec.ts; then
            echo "ready=true" >> "$GITHUB_OUTPUT"
          else
            echo "ready=false" >> "$GITHUB_OUTPUT"
            echo "Smoke suite not yet present; no deployment."
            if test "$EVENT_NAME" = "pull_request"; then exit 1; fi
          fi
      - uses: actions/setup-node@v7.2.0
        if: steps.smoke_files.outputs.ready == 'true'
        with: { node-version-file: .nvmrc, cache: npm }
      - run: npm ci
        if: steps.smoke_files.outputs.ready == 'true'
      - run: npx playwright install --with-deps chromium
        if: steps.smoke_files.outputs.ready == 'true'
      - id: smoke
        name: Build and smoke-test preview
        if: steps.smoke_files.outputs.ready == 'true'
        run: npm run test:e2e
        env:
          VITE_LYRICS_API_URL: "${{ github.event_name == 'push' && vars.VITE_LYRICS_API_URL || '' }}"
      - uses: actions/upload-artifact@v7.0.2
        if: failure() && steps.smoke_files.outputs.ready == 'true'
        with: { name: playwright-report, path: playwright-report, retention-days: 7 }
      - name: Deploy tested preview only
        if: success() && steps.smoke.outcome == 'success' && github.event_name == 'push' && github.ref == 'refs/heads/main'
        uses: cloudflare/wrangler-action@v4.1.3
        with:
          apiToken: ${{ secrets.CLOUDFLARE_API_TOKEN }}
          accountId: ${{ secrets.CLOUDFLARE_ACCOUNT_ID }}
          wranglerVersion: "4.177.0"
          command: pages deploy dist --project-name=airchestra --branch=main
```

The deployment is a guarded step within the E2E job, not an independent job. It depends on the successful check job, present smoke suite and successful smoke step on a main push. Playwright's webServer builds dist with the deployment configuration and CI uses that same dist (no second untested build). Before smoke exists, main can pass build/unit checks but preview is not deployed. A failed L6 or integrated smoke test cannot reach deploy. No deploy secrets are used in PRs. Preview deployment is not a final-project signoff (PLAN §5). Workflow syntax is based on [GitHub workflow syntax](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax) and [expression status checks](https://docs.github.com/en/actions/reference/workflows-and-actions/expressions); actual execution and Cloudflare permissions remain UNVERIFIED. The API token needs only Account → Cloudflare Pages → Edit. The server is type-checked by `npm --prefix server run typecheck` in a second workflow limited to `paths: ['server/**']`. The `--branch` flag of `wrangler pages deploy` was not opened for this spec (**UNVERIFIED**).

## 17. Deploy

- Site: Cloudflare Pages preview project `airchestra`, deployed by Direct Upload only from the successful main smoke-tested dist (§16), using pinned Node/lockfile. Full release signoff remains PLAN §5; candidate process is [RELEASE](quality/RELEASE.md) and [ACCEPTANCE](quality/ACCEPTANCE.md), pending Prince review. Every asset is under the 25 MiB per-file limit (§12.4).
- `public/_headers` (L0):

  ```
  /*
    X-Content-Type-Options: nosniff
    Referrer-Policy: strict-origin-when-cross-origin
    Permissions-Policy: camera=(self), microphone=(self)
  /assets/*
    Cache-Control: public, max-age=31536000, immutable
  /mediapipe/*
    Cache-Control: public, max-age=604800
  /models/*
    Cache-Control: public, max-age=604800
  /samples/*
    Cache-Control: public, max-age=86400
  ```

  Vite's hashed bundles in `/assets/` never change, so they cache for a year; the other paths keep fixed names and cache for a week or a day. No Content-Security-Policy yet: which directives MediaPipe's WASM and TF.js's WebGL backend need was not checked (**UNVERIFIED**), and a wrong policy breaks hand tracking. See [SECURITY](quality/SECURITY.md) for a candidate test-first policy review, not an implemented header.
- Lyrics Worker (optional, cut first, [PLAN.md §5](PLAN.md#5-schedule-30-days)): `server/wrangler.toml`

  ```toml
  name = "airchestra-lyrics"
  main = "src/index.ts"
  compatibility_date = "2026-11-01"
  [vars]
  ALLOWED_ORIGINS = "https://airchestra.pages.dev,http://localhost:5173"
  [[ratelimits]]
  name = "LYRICS_LIMITER"
  namespace_id = "1001"
    [ratelimits.simple]
    limit = 10
    period = 60
  ```

  Prince deploys it by hand: `npm --prefix server run deploy`, then optionally `npx wrangler secret put GROQ_API_KEY` from `server/`. The `pages.dev` host name assumes the project name `airchestra` is free (**UNVERIFIED**).
- How the client finds the Worker: the Worker URL goes into the GitHub Actions variable `VITE_LYRICS_API_URL`, which the main smoke step passes to Playwright's preview build; deploy uploads that tested dist. Vite inlines `VITE_` variables at build time, so setting it in the Pages dashboard does nothing; check a deploy by searching the live bundle for the URL.
- No-keys demo mode, two layers: no `VITE_LYRICS_API_URL` → the lyrics panel is hidden and nothing is called; a Worker with no `GROQ_API_KEY` → bundled demo responses labelled "demo" (TASKS L5.3, AGENTS rule 8).
- Rollback: Prince verifies the intended project/audience, valid compatible known-good deployment and storage/Worker compatibility before authorized rollback. See candidate [RELEASE runbook](quality/RELEASE.md#5-rollback--release-failure-runbook); no actual rollback target supplied.

## 18. UNVERIFIED

Everything below is stated in this spec without having been checked, with where it is settled:

1. Whether Chromium and Brave fill `captureTime` for a local camera, and each field's lag: the day-4 spike (§5.2).
2. Laptop numbers: `detectForVideo` time, delivered FPS, `LAT_TAP_TO_HEARD`: day 4.
3. `Tone.Offline` and the plain `OfflineAudioContext` path hosting the rack at runtime (read from source, not executed): L2's dev page offline-render button (TASKS L2 done-when).
4. `@tensorflow/tfjs` 3.21.0 and `@spotify/basic-pitch` bundling under Vite 8 (Rolldown): L0's first build.
5. Basic Pitch inference speed under Vitest in Node (§14.2) and in the browser (`BUDGET_HUM_RTF`).
6. Vite's `?worker&url` output loading as an AudioWorklet module (§8.1).
7. Brave: whether AudioWorklet input is altered, `performance.now()` precision, any effect of WebGL readback farbling on MediaPipe, `getChannelData` speed on long buffers (§11 table).
8. Chrome's MediaRecorder WebM files lacking a duration header (§7.4).
9. The hand model's licence text in Google's model-card PDF (read through the Hugging Face card, §4).
10. The Groq chat-completions URL, and whether the rate-limit table on Groq's docs is the free tier or the Developer plan (§9.7).
11. Playwright's camera and microphone permission names and the three Chromium switches (§14.5).
12. `wrangler pages deploy --branch`, the Pages project name, the Worker `compatibility_date` being accepted (§16, §17).
13. The CSP directives MediaPipe and TF.js need (§17).
14. Sample archive contents, take loudness and remaining licences in [SAMPLES.md §10](SAMPLES.md#10-unverified-in-this-file).
15. Round 1 guard/Flow: real initial choice and failure paths on Chrome/Brave; actual GitHub Actions and Cloudflare preview deployment with the smoke gate; L0/L6 tests and live CI.
16. Independent acoustic template isolation, symmetric reference detection in real rooms, A/V sync for optional non-strike timing, paired-condition coverage and measurement accuracy; day-4 spike and L7 method/bench.
17. Groq data retention/training terms and optional live service readiness; verify before external service use or report claims. No automatic media/text transfer.

