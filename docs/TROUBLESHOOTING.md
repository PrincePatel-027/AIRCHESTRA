# Airchestra — Troubleshooting

This guide is for agents and Prince while building, integrating and demonstrating Airchestra. It addresses review finding 38. All behaviours below are **designed**, not confirmed runtime observations, because the supplied archive contains specifications only. Record actual failures in GitHub Issues via [STATUS.md](STATUS.md); consult [HANDOFF.md](HANDOFF.md) at a session boundary.

The source for exact UI messages and recovery behaviour is [TECH_SPEC.md §13](TECH_SPEC.md#13-error-handling). Commands and startup requirements come from §2, §4, §11 and §15. Do not create new technical constants or alternate recovery behaviours here. Follow the lane boundaries and bounded verification policy in [AGENTS.md](../AGENTS.md).

## First response to any issue

1. Confirm branch, commit, task, browser/OS, active instrument and whether `?debug`, `?predict=0`, `?bench` or `?record` was in use, as relevant.
2. Preserve the project: export an available song before risky troubleshooting. Do not clear site data, reset IndexedDB, delete files, overwrite another agent's changes, or downgrade packages to get a green build.
3. Use the smallest reproducible flow and compare the expected behaviour in TASKS/PRD/TECH_SPEC. Capture sanitized error text and actual evidence. Avoid posting recordings, personal paths, secrets or camera frames.
4. Isolate the failing lane with its local dev page or stubs where supplied. Confirm that missing/stubbed work is not being mistaken for a regression.
5. Search for a matching issue, report or update it, and request the owning lane's action. Never repair outside your own path. Retest the owner-approved fix on the relevant revision; record exact results.

## Development setup and CI

| Symptom | First checks and safe recovery | Owner / reference |
|---|---|---|
| `npm ci` rejects lockfile or engines | Compare `node --version`, `npm --version` and the repository lockfile to the approved `.nvmrc` and TECH_SPEC pins. Do not run an automatic dependency upgrade or regenerate lockfile in a different lane. If repo has not been scaffolded, report pre-L0, not a runtime bug. | L0 / TECH_SPEC §2, §15 |
| Build/typecheck fails | Once, capture the first actionable compiler error from `npm run build`. Check branch and frozen interface revision; distinguish missing dependency from your code. Report shared-contract issues to Prince. | Owner of the error path, L0 for contract/config / AGENTS rule 7 |
| Unit test fails | Record failed test path, assertion and revision from the bounded `npm test` run. Inspect fixture provenance and mock clock before changing logic. Do not weaken expectations, skip tests without an approved reason, or alter external lane fixtures. | Test-owning lane / TECH_SPEC §14, FIXTURES |
| CI passes locally but fails remotely | Compare exact tested SHA, workflow job, Node pin, lockfile and generated/copied assets. Read logs; file issue rather than bypass a gate. Do not claim remote passes based on local output. A missing/unpassed integrated main smoke step means no preview deployment under TECH_SPEC §16. | L0 / TECH_SPEC §16 |
| End-to-end smoke fails | L6 records browser/browser fixture, step, screenshot/log and application revision. Check whether L6 fake media or a real device was used; these are different verification methods. | L6 / TECH_SPEC §14.5 |

The documented commands, once L0 actually supplies the scripts, are `npm run dev`, `npm run build`, `npm test`, and `npm run test:e2e` (L6's check under existing policy). A documentation-only ZIP does not contain the package manifests or runtime assets to run these.

## First run and media permissions

| Symptom | Safe diagnosis and fallback | Owner / reference |
|---|---|---|
| Camera prompt refused or blocked | Use the designed keyboard fallback. If the user intends to enable the camera, check that site's browser permission and OS camera access; reload only when ready. Refusing camera must not disable mic features. | L0/L6, L1 if stream exists / CONTRACTS wiring, TECH_SPEC §11/§13 |
| Microphone denied/missing | Check site/OS mic permissions and chosen input; continue playing instruments and looping while voice panels remain off with an explanation. | L0/L6, L4 if stream exists / TECH_SPEC §11/§13 |
| Device busy | Close the app using that camera/mic if appropriate, then use the documented retry. Record NotReadableError if persistent. | L0/L6 / TECH_SPEC §13 |
| Start page reports unsupported origin or browser | Use approved desktop Chrome/Brave and HTTPS or localhost; do not work around secure-context restrictions. | L0/L6 / TECH_SPEC §11 |
| No sound until first click | Click Start, then the designed Turn on sound control if audio remains suspended. Check output device/volume and mute state. Confirm start/setup order and inspect actual `ctx.state`; never create a second live AudioContext to bypass the shared clock. | L0, L2, L6 / CONTRACTS time/wiring; TECH_SPEC §11/§13 |
| Camera works but tracking slow | Use good lighting, close competing tabs, inspect FPS/time source/delegate in `?debug`. Compare actual measurements with TECH_SPEC budgets; do not invent a measured latency or change global constants without approval. | L1 / TECH_SPEC §5/§12/§13 |

Explicit keyboard-only selection now has a specified startup mode in CONTRACTS and no media request; device-mode requests are independent. Verify actual Chrome/Brave behaviour under TASKS L0/L6 before calling it operational. Treat the proposed round-1 decision as pending maintainer review, not already implemented.

## Model, WASM and sample assets

| Symptom | Safe diagnosis and fallback | Owner / reference |
|---|---|---|
| MediaPipe WASM or task model 404 | In DevTools network, check `/mediapipe/wasm/` files and `/models/hand_landmarker.task`. At L0, verify predev/prebuild copy-assets and checks against approved paths/hash in TECH_SPEC §4. Never substitute an arbitrary CDN, model or version. If tracking cannot load, use keyboard mode. | L0 assets; L1 load / TECH_SPEC §4/§13 |
| WASM version mismatch / GPU fails | Compare served `/mediapipe/VERSION` to installed JS version; check intended GPU-to-CPU fallback; record delegate and failure. Do not disable security settings or patch dependencies. | L0/L1 / TECH_SPEC §4 |
| Sample set not loaded | Identify affected instrument, inspect `sound:status`, manifest/file names and approved assets; use the designed retry. Other enabled instruments should remain available. Do not fetch or substitute unlicensed samples. | L2, L6 for UI / SAMPLES, INSTRUMENTS §6, TECH_SPEC §13 |
| Hum model unavailable | Verify self-hosted Basic Pitch model and assets against TECH_SPEC §4; note designed labelled pitchy fallback if used. | L0/L4 / TECH_SPEC §8.3/§13 |

## Performance, recording and export

| Symptom | Safe diagnosis | Owner / reference |
|---|---|---|
| Duplicate, late or missing note in gesture mode | Compare one valid gesture against the same instrument's keyboard mode; record frame time source, event ID/time, prediction flag and sample status. If possible replay approved landmark fixture and record event traces. A prediction cancelled after attack may already have been audible; distinguish this design limitation from a stuck note. | L1 (detection), L2 (sound), Prince cross-lane / CONTRACTS, TECH_SPEC §6–7 |
| Loop drifts or re-records playback | Check source of note events, armed track, transport state and recorded offset. Do not introduce wall-clock timers; follow one-clock and loop-time contracts. | L3 / CONTRACTS Time, TASKS L3 |
| Mic take rejected or pitch correction fails | Check whether tempo/loop changed mid-take; retry with a stable project after user agrees. If correction fallback fails, preserve raw clip per spec. | L4/L6 / TECH_SPEC §8/§13 |
| No lyrics panel / demo result | Confirm whether VITE_LYRICS_API_URL configured at build and route reachable. No URL means panel absent; no server key means labelled demo. Never put server secrets in client config or send a vocal take without the user's intentional action. | L5/L6, L4 client / PRIVACY §2, TECH_SPEC §9.7, §17 |
| Lyrics route rate-limited | Follow existing UI guidance; capture HTTP status and sanitised route metadata, never text/audio payload in shared reports. Do not bypass limits. | L5/L4/L6 / TECH_SPEC §9.7/§13 |
| WAV silent/failed | Inspect enabled track mute/volume, loaded samples and offline rack. Verify designed native offline-render fallback if supported. Test resulting file rather than checking only that a download exists. | L3/L2 / TECH_SPEC §7/§13 |
| WebM unavailable/failed | Check browser WebM support, export canvas and mixed audio path. Preserve current project; follow documented discard/restore behaviour on error. | L3/L6 / TECH_SPEC §7.4/§13 |
| Project not restored / storage full | Work with the in-memory session and export before restarting if possible. Record browser profile, schema version and error code, never clear site data without explicit approval. Keep stored records untouched on migration failure. | L3 / TECH_SPEC §10/§13 |
| Bluetooth delay / browser discrepancy | Compare wired output and same approved browser settings; record actual hardware, browser and prediction state. Do not subtract output latency again. Compare Chrome/Brave through planned checks; treat listed Brave behaviours in TECH_SPEC §11 as UNVERIFIED where marked. | L1/L7, L2 output / TECH_SPEC §11, §12, CONTRACTS Time |

## Demo contingency

Use the approved local/HTTPS preview, supported browser and proven input/output paths. Show the designed keyboard fallback if camera unavailable; leave optional lyrics off if route not configured; preserve a verified working build and a local audio export. Do not claim offline/PWA support (PRD out of scope), a release, or a benchmark success without evidence. Route unresolved issues to Prince rather than improvising scope changes.

## Close an incident

- Link the original GitHub issue and exact fixing PR; report root cause, affected commit, fix and regression evidence.
- Verify on the relevant integrated revision with the user's original flow, not just a stub or unit test; distinguish what remains untested.
- Update the issue, then let Prince close it under STATUS lifecycle. Suggest a troubleshooting addition if the diagnosis is repeatable; shared docs are maintainer-owned.
