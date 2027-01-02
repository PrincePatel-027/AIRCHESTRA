# Airchestra — Studio experience and design system

**Status:** approved L6 visual baseline, locked 2026-12-31.
**Owner:** L6 for production `src/ui/` and `src/styles/`; Prince owns shared documentation and frozen contracts.

This document describes presentation and interaction—not new features, algorithm values or a second PR gate. [PRD](../PRD.md) owns user outcomes and screen inventory; [PLAN](../PLAN.md) owns scope and cuts; [TASKS](../TASKS.md) L6 and AGENTS rule 7 own completion; [CONTRACTS](../CONTRACTS.md), [INSTRUMENTS](../INSTRUMENTS.md) and [TECH_SPEC](../TECH_SPEC.md) own interfaces, geometry, timing and values. Use [tokens.css](tokens.css) for the approved visual values, and [mockup-studio.html](mockup-studio.html) as the locked layout/interaction reference. Mockup data and scenario controls are illustrative, never production defaults or evidence.

## Resolved design decisions

- **R2-01 — project rename.** Closed as option (b) on 2026-12-31: existing-project rename is removed from the PRD and design inventory. Existing project names are read-only; new-project naming stays supported. No `renameProject` API or delete/recreate workaround is authorized.
- Prince approved P1–P18 from the [L6 design review](https://github.com/PrincePatel-027/AIRCHESTRA/issues/20#issuecomment-8248671961). Any later dependency, screen behavior or API discovered during coding still goes through the existing request process.

## 1. Design intent

**Studio, not dashboard.** Airchestra should feel like a focused instrument surface: quiet deep charcoal, restrained mint for active actions, one warm record/error palette, track colors as identifiers rather than decorations. No gradients as a default, oversized hero marketing text, decorative badges, glass effects, or gratuitous cards. The camera/playing surface and loop timeline are what make the interface valuable.

Principles:
- Stage and timeline first; tools around them. No blocking navigation or full-page route change when recording.
- Visible modes, stable layout, quick recovery. Silence/errors must not be disguised as success.
- Immediate visual confirmation of a genuine note event, no fake metering or invented latency values.
- Hands and camera plane remain legible. Overlay is drawn from the authoritative instrument definition, not interpreted from decorative art.
- Use text and shape as well as color; no color-only armed, muted, selected, failure or loading indicator.

## 2. Visual system

| Element | Design direction |
|---|---|
| Colors | Semantic names in tokens.css. Dark by default; light mode via root data-theme. The theme choice is not stored; every load starts dark (`tokens.css:3`). Accent for a single primary action in a region; warning and danger reserved for recording/issues. Track colors never signal error severity. |
| Type | Local system/Segoe UI with optional installed Inter; no remote font calls. UI text typically base/small; mono only time/measurement values. Weight ≤600. Tabular numerals in transport/readouts. |
| Spacing | Token grid; compact controls with comfortable targets for interactive rows. Avoid crowding; give stage priority. |
| Surfaces | Flat surfaces separated by border, not stacked floating cards. Reserved shadow/overlay for dialogs. |
| Iconography | Simple, consistent line icons with accessible names; transport symbols always have labels or tooltips. Text on destructive/permission/export actions. |
| Motion | Short purposeful transitions, obey reduced-motion. Actual pad lighting duration is LIGHT_MS from TECH_SPEC, not the CSS duration; no decorative timer controls musical events. |
| Focus | High-contrast visible focus ring on every operable element; native controls or correctly labeled equivalents. Distinguish disabled/hidden states without opacity alone. |

Production: L6 copies the semantic tokens to `src/styles/tokens.css` (owned path), imports once and maps theme with `data-theme`. Components use tokens rather than hard-coded colors; stage tokens stay dark in both themes to contrast on a camera plane. With real camera, use a backing stroke/halo and high-contrast labels so underlying lighting does not obscure playing lines. Check contrast across light/dark and video backgrounds; inclusive design guidance, not an additional lane gate.

## 3. Workspace information architecture

Desktop primary layout (visual sizing, not hardware/algorithm parameters):

```
┌─ project / storage status ─────────────────────── theme / projects / export ─┐
├─ transport: play stop | record | bpm | meter | key | scale | bars | click ──────┤
│ instruments       │        camera / playing stage          │ voice & tools  │
│ enabled only      │        4:3 plane, fit not crop          │ contextual tab │
│ selected clearly  │        exact lines / pads, key hints   │ capture state  │
├───────────────────┴────────────────────────────────────────┴────────────────┤
│ track controls              bar / beat ruler, loop lanes, playhead           │
│ arm, mute, name, level       note blocks & vocal clip / quantize / undo        │
└───────────────────────────────────────────────────────────────────────────────┘
```

- Wide desktop: narrow instrument rail, centered stage, inspector on right; timeline full width below. Header and transport remain together. Stage is fit-contained at the contracted camera ratio; no stretching or cropping.
- Intermediate viewport: transport wraps by group, inspector below or as a local panel, stage retains usable space. Timeline scrolls horizontally as a whole (ruler and lanes share scroll) with track controls visible when feasible. Stage labels and lane metadata are at least `--text-xs` (12px, tokens.css:83); the selected instrument keeps its text at every width.
- Small viewport: stack sections for readability; actual supported playing platforms are desktop Chrome/Brave per TECH_SPEC §11. Show the narrow-screen notice "Works in Chrome and Brave on a computer." Do not promise mobile camera or MIDI functionality; keyboard/mouse use is still navigable where supported.
- First-run is separate. Modal/panel focus returns to the trigger on close. Preserve current transport state when opening nonblocking inspector/credits.

## 4. Screen inventory and implementation handoff

Every row maps to the PRD screen inventory and TASKS L6. Component names and actual API are defined in TECH_SPEC §9.5 and CONTRACTS; no direct inter-lane imports.

| PRD screen / source file | Layout, controls and interaction | Wiring / task |
|---|---|---|
| Start / start-screen.ts | Centered content, exact PRIVACY §5; two explicit modes with full labels, expandable What is stored. Production has no Close control and Escape does nothing. PRIVACY §5 fixes the words, not heading levels. L6 keeps h1 and h2 as the stub does, so no level is skipped. After a choice, both buttons are disabled and the copy stays until `mountUI` replaces it. The secure-context and Web Audio messages (TECH_SPEC.md:746-747) show below the buttons with both disabled. When `navigator.permissions` reports camera or microphone `denied`, the start screen shows the TECH_SPEC §13 sentence for that device under Start playing. | `showStart` resolves StartMode; L0 creates context/requests devices; L6.7 |
| Shell / shell.ts | Project name, storage status, theme, access to projects/export and credits. Same shell for device or keyboard mode. | getProject, getStorageStatus, project:changed/storage:status; L6.1/6/7 |
| Camera / camera-view.ts, overlay.ts | Mirrored video behind transparent canvas, latest frame only; controls outside plane. Stage title, selected instrument and brief cue; visible no-camera mode. With a camera, `main.ts` appends the playing `<video data-camera-preview>` to `root` before `mountUI`. L6 moves that element into the stage and mirrors it with CSS. It never creates a second video and never requests a device. | hand:frame and note:on; mirrorInstrument; setExportCanvas if camera; L6.2 |
| Picker / picker.ts | Enabled instruments only; selected via persistent indicator and text. Per-item loading/error; error retains Retry, other tracks remain operable. | instrument:select, sound:status; L6.1/6 |
| Transport / transport-bar.ts | Play/stop, record, tempo clamped to 40–240 BPM, signature limited to 4/4, 3/4 or 6/8, key, scale, loop bars, metronome, mirror hands. Current position uses contract time; no reimplementation in UI. The transport shows "Count-in" and the playhead stays at bar 1 until `ctx.currentTime >= loopStart`. The UI holds the metronome state it last set. It starts off on each load and is not stored. | play/stop, setRecording, setBpm, setTimeSig, setKey, setLoopBars, setMetronome, setMirrorHands, getTransport; L6.1 |
| Track lanes / track-lanes.ts | Label/edit name, instrument, arm, mute, gain, undo, quantize, remove; timeline shows notes and vocal clips, bar/beat ruler. Add track disabled at MAX_TRACKS with reason. Arming a track selects its instrument (`instrument:select`). Choosing a different instrument in the picker while a track is armed disarms it (`armTrack(null)`), and the lane shows the plain-text state "Not armed". Quantize is a strength slider from 0 to 1 on the selected track. Track colours repeat after four; the lane number and name identify a lane. | addTrack, removeTrack, renameTrack, armTrack, setMuted, setVolume, undoLastTake, quantize; project:changed; L6.1/3 |
| Hum / panels/hum.ts | Capture panel, choose enabled destination track, record one loop, cancel, state/result and commit to track. Distinguish basic fallback label. While stopped, capture buttons are disabled with "Press Play first: capture starts at the next loop." | Voice.hum/cancel, Studio.addNotes; L6.3 |
| Beatbox / panels/beatbox.ts | Choose compatible drumkit/tabla track, record next loop, cancel, add notes. While stopped, capture buttons are disabled with "Press Play first: capture starts at the next loop." | Voice.beatbox/cancel, Studio.addNotes; L6.3 |
| Vocal / panels/vocal.ts | Start take, capture/processing, raw take and correction strength, keep or discard; retain raw on correction fail. While stopped, capture buttons are disabled with "Press Play first: capture starts at the next loop." The vocal panel writes to a selected `vocal` track or creates one with `addTrack('vocal')`. That counts toward `MAX_TRACKS`, and the button is disabled with its reason at the limit. | Voice.recordTake/cancel/pitchCorrect; Studio.setClip; L6.3 |
| Lyrics / panels/lyrics.ts | Only when mic available and lyricsAvailable true; explicit selected take & transcript consent notice, send only on Lyrics help, show transcript/suggestions/demo indicator or error. | Voice.lyricsAvailable/suggestLyrics; L6.3 |
| Export / panels/export.ts | Count of loops; WAV always offered when supported, WebM only with camera/canvas/mime support. Plain text says camera is included in WebM. Progress/status and retry on error, no silent downloads. | Studio.exportAudio/exportVideo, local Blob download; L6.3 |
| Projects / panels/projects.ts | List actual local project names and last opened; new name, open, delete with confirm; persistence warning. Existing project names are read-only. | Studio.listProjects/newProject/loadProject/deleteProject; L6.3/6 |
| Keyboard / keyboard.ts | Pad/string hints and mouse targets; not a second musical engine. Map by `KeyboardEvent.code` (physical position) and label each key with what that key types on the user's layout. Ignore keys only while focus is in a text input, select, textarea or contenteditable element, or while a modal is open; do not ignore them when a button has focus. Never map Space, Enter, Tab, Escape or the arrow keys. Day 8 maps tabla (five pads plus `dha`), drumkit (eight) and keys (15); guitar, sitar and theremin maps belong to the Day 14 slice. | note:on/off at `KEYBOARD_VELOCITY`, source keyboard, perfToAudio; L6.4 |
| Debug / debug-panel.ts | Only ?debug; actual FPS, tracking time/source, prediction flag, `outputLatency(ctx)` and `ctx.baseLatency` as two values. Warn above `OUTPUT_LATENCY_WARN_MS`. Show "Not available" for missed frames and delegate because `VisionStats` does not carry them; the tracking-failure message waits for a contract signal. | vision:stats, clock helper; L6.5 |
| Credits / credits.ts | Local sample manifest links, hand model, MediaPipe, Basic Pitch and required attributions, clear source/license. | SAMPLES §9, TECH_SPEC §4/§9.5; L6.8 |

## 5. Instrument plane and timeline

Stage is an exact transform of the mirrored source. Draw the camera mirrored once, overlay in mirrored normalized coordinates with the same scale and offsets; when fit-contained, pointer conversion uses the content rectangle not the outer panel. Never mirror the overlay a second time. Draw labels at the defined surface line; pad area guides are decoration only and do not change hit bounds. Use `mirrorInstrument(def)` for two-handed mode and leave hand-agnostic layouts unchanged.

| Family | Stage appearance and hint |
|---|---|
| Tabla | Bayan and dayan ellipse silhouettes; ge/ke and ta/tin/na boundary segments from definitions, labelled bols. Keyboard-only dha has a separate accessible control; do not fabricate a sixth gesture zone. |
| Drumkit | Eight clearly delineated horizontal surfaces at the contract heights and ranges; give short labels and keyboard hints. |
| Keys | Scale-degree pads across the line; show computed note names from key/scale helpers, not fixed chromatic labels. |
| Guitar | Six string lines and chord selector rectangles; left/right hand roles reflect mirror flag; computed voicing note labels. |
| Sitar | Fretboard positions, pluck line, computed notes, moving pitch feedback when available; hand roles reflect mirror. |
| Theremin | Pitch/volume regions, continuous indicator; no predicted-hit lighting or strike metrics. |

For production L6, note feedback comes from actual `note:on` and the contract light duration. Keyboard or mouse fallback emits contracted events with real AudioContext time at `KEYBOARD_VELOCITY`, not an HTML timer; hide camera-dependent video when unavailable. A light starts when `ctx.currentTime` reaches the event's `time` and lasts `LIGHT_MS`, checked in the animation-frame draw. A `note:cancel` for that id removes it at once, so a ghost never stays lit. `note:off` ends a sustained sitar or theremin indicator.

The keyboard path uses the physical `KeyboardEvent.code` map defined in §4, ignores repeat keydown, sends note-off on release and does not intercept browser or text-edit shortcuts. On `visibilitychange` to hidden, on window `blur`, and when a modal opens, it sends `note:off` for every held key at `perfToAudio(ctx, performance.now())`, then ignores the matching key-up. On a muted camera, hidden document, or a newest `hand:frame` older than `TRACK_RESET_MS` by `ctx.currentTime`, the overlay drops the last frame and draws no hands; lights and sustained indicators clear through the note events above. The UI shows "Camera paused" while muted or hidden, removes it when frames return, never prompts again, and needs no extra recording action because the engine's `note:off` closes the recorded note. Actual key mapping for the playable definitions is L6.4's approved implementation detail; mockup clicks are silent visual feedback only.

Timeline reads stored offsets/durations and bends/clips, mapped to the current loop length; draw out-of-loop notes only if presented as retained but inactive (never erase them because loop shortened). Playhead comes from current context and TransportState; quantize preview derives from studio state. No drag-to-edit notes or arbitrary scrub API in this baseline. Text controls remain accessible if canvas drawing is not. Track colours repeat after four; the lane number and name identify a lane. Instrument and state text remain visible with the colour.

## 6. State, failure and permission matrix

Use the exact error messages and recovery behavior from TECH_SPEC §13; do not copy them into a second source of truth in production. PRIVACY §5 owns exact first-run copy. The mockup mirrors representative messages and labels them simulated.

| State | UI treatment / availability |
|---|---|
| Before start | Show both choices + policy drawer. No automatic permission calls. Stop on essential platform/security failure. |
| Camera granted, mic granted | Full eligible playing and voice features; optional lyrics subject to configured health; video only if supported. |
| Camera muted or tab hidden | hand playing pauses; the engine has released held notes; the overlay clears hands and lights; text "Camera paused" near the stage title; it resumes when frames return, with no new prompt. |
| Slow camera | Keep running and show "The camera is slow (n fps): close other tabs or add light." |
| Camera refused/missing/tracking failure | Keyboard/mouse primary, visible reason, preserve mic features if granted. Camera refusal/missing hides video; tracking failure with camera is distinct, and its message waits for a contract signal. |
| Device busy | Show the TECH_SPEC §13 message with a Reload button (`location.reload()`); after reload the user starts again from the start screen. |
| Mic refused/missing | Disable hum, beatbox, new vocal and lyrics with reason (lyrics absent when route unavailable); existing clips, instruments, loops and authorized exports remain usable. |
| Keyboard-only or both refused | No device request for explicit keyboard mode; functional audio studio, no new capture or camera export. Do not auto-reprompt. |
| Sample loading/error | One instrument pending or disabled with Retry, not global blocking spinner. Ready sets remain usable. Retry issues instrument:select; ready status restores control. |
| Storage opening/persistent | Opening status until restore, persistent means successful local save only—not guaranteed persistence or cloud backup. |
| Storage memory/quota/migration-error | Status message near project name, export affordance; no destructive reset. Migration failure leaves prior record untouched, new project usable. |
| Voice idle / waiting / recording / processing / complete / error / cancelled | Explain next loop start, stop conflicting captures, allow cancel while appropriate, return to available state with meaningful feedback. No fabricated progress or mic waveform. |
| Lyrics absent / demo / live / rate limited | Panel absent when unavailable, demo visibly labelled when either result came from demo; no automatic content transfer, keep recoverable error. |
| Export busy / failure / success | Announce state, prevent duplicate request, preserve project; only say exported when Blob download is actually offered. Video unsupported → hidden. |
| Audio suspended | Show Turn on sound action, no silent autostart. |
| Debug / missing data | ?debug only; source/actual measurements or “Not available”. Do not render fake actual performance. |

## 7. Interaction, accessibility and review

- Semantic headings/regions, real button/label/input elements, visible focus, no keyboard traps. Inputs have associated labels; toggle controls expose pressed/checked state; live regions announce meaningful state transitions (not every frame). Modal focus restoration, escape and deliberate confirmation for deleting projects/tracks. Keyboard input must not steal focus from forms. Never communicate record/mute solely via colored icons.
- Contrast: target readable text at WCAG AA contrast; active controls also discernible without color. Stage labels use background plates/halo for video contrast; respect OS reduced-motion. Do not hide information at zoom; wrap controls and allow timeline horizontal scrolling.
- Design review: check wide and medium desktop, narrow reflow, dark/light, focus and start, enabled picker/track interactions, error and permission scenarios, no overlap or unexpected overflow. Review the design artifact before production; it cannot validate camera/audio/IDB, accessibility with every assistive technology or integration. Use existing L6 done-when tests for implementation; any newly proposed requirement needs Prince approval.
- Timebox the mockup to visual/representative state reference, not a second application or source of note formulas. No actual audio, camera, mic, fetch, assets, exports, persistence, real benchmarking or new APIs. Mockup may use illustrative values/track blocks, explicitly identified. Preview stage for future instruments can be enabled in the mockup only; production picker obeys ENABLED_INSTRUMENTS.

## 8. Design-to-code delivery

1. Prince approved this document, tokens and mockup as the locked L6 baseline on 2026-12-31; L6 reads the [lane brief](../lanes/L6.md) and requirements.
2. Copy tokens into L6-owned styles; implement components in source files enumerated by PRD and TECH_SPEC. Use the source contracts rather than mockup JS. Keep mockup under docs/design and excluded from app build.
3. Use typed stubs for other lanes and real integration when available. Verify exact mapping, capabilities, recovery and E2E smoke with L6 done-when. Review startup with L0, persistence with L3, sample failure with L2, lyrics with L4/L5.
4. Submit actual screenshots, test results and known limitations using existing PR template. Report design-only discrepancies through STATUS issue process. No unsupported claim of readiness; Prince approves integration, preview and final six-instrument scope.
