# Privacy

Answers DECISIONS finding 35. Camera and microphone are the two most sensitive permissions a browser grants, so this file states exactly what Airchestra does with them, what is stored, what an export writes to disk, and the words the first-run screen says. The architecture behind these statements is [PLAN.md §3](PLAN.md#3-architecture); storage is [TECH_SPEC.md §10](TECH_SPEC.md#10-storage-indexeddb), the optional route is [TECH_SPEC.md §9.7](TECH_SPEC.md#97-server-server-optional), and every size limit is [TECH_SPEC.md §12.4](TECH_SPEC.md#124-sizes-and-limits). No number with a unit is restated here.

This document describes the product as the contracts define it. It is not a legal notice, and it is written to be true of the code, so a lane that changes any of it must change this file in the same PR.

## 1. Local processing and network exception

**Camera frames.** The video stream goes to a `<video>` element and to the hand landmarker, both inside the page. The landmarker's WASM and model are served from Airchestra's own origin, not a CDN ([TECH_SPEC.md §4](TECH_SPEC.md#4-model-and-wasm-assets)), so no frame or derived image is sent anywhere. Nothing in the codebase uploads a frame, and nothing records the camera to disk except the video export the user asks for (§3).

**Microphone audio.** The mic stream goes to an AudioWorklet in the page. Hum detection, beatbox detection, the vocal take and pitch correction all run in the page or in a Web Worker ([TECH_SPEC.md §8](TECH_SPEC.md#8-voice-algorithms-l4)). The one exception is the lyrics route, which the user has to click, and which is described in §2.

**Hand positions.** Landmarks exist in memory and on the bus. With `?record` set, the landmark stream can be downloaded as JSON for testing ([TECH_SPEC.md §9.1](TECH_SPEC.md#91-vision-srcvision)); that file holds coordinates and timestamps, never pixels, and it is downloaded, never uploaded. The take files committed to the repository as fixtures are the same kind of coordinate JSON ([FIXTURES.md](FIXTURES.md)).

**Everything else.** There is no account, no login, no analytics, no telemetry, no error reporting service, no cookie, no fingerprinting, and no third-party content processing except the optional lyrics route in §2. When that route is configured, a health probe may contact the Worker without audio or text. Normal requests to serve app assets also convey ordinary network metadata to the host. The project must run with no API keys at all (AGENTS rule 8), which is also why the whole thing works with the lyrics route switched off.

## 2. What the optional lyrics route sends

Lyric cleanup is the only feature that sends user media or creative text off the device. It is off unless a Worker URL was built into the page, it is hidden when the route is unreachable, and it is first on the cut list ([PLAN.md §5](PLAN.md#5-schedule-30-days)).

If configured, the lyrics availability check may contact the Worker before any click using GET /api/health; it sends no vocal audio, transcript, project or hand data. The Worker receives ordinary request metadata including IP. The following content transfers occur only after the user intentionally activates Lyrics help:

| Step | What is sent | To | Why |
|---|---|---|---|
| Transcribe | One vocal take: the audio the user just sang, downsampled to 16 kHz mono WAV, within `UPLOAD_MAX_MB` | Airchestra's Cloudflare Worker, then Groq's transcription endpoint | To turn the sung line into text |
| Suggest | The transcript text, within `LYRICS_TEXT_MAX_CHARS`, and the language | The same Worker, then Groq's chat endpoint | To get cleaner wording back |
| Network requests | Ordinary request metadata including IP; Worker uses `CF-Connecting-IP` for rate limiting | Worker/hosting infrastructure | Request delivery and rate limiting |

What is **not** sent, ever: camera frames, the project, other tracks, the raw instrument audio, the hand data, the file names, application-level user/device identifiers (ordinary request metadata is the exception described above).

What the Worker does: the API key lives only in Worker secrets, the Worker logs no transcript and no audio, and with no key it answers from bundled demo files and labels the result demo without calling Groq. The user-initiated request can still reach the Worker in demo mode, so the same consent applies ([TECH_SPEC.md §9.7](TECH_SPEC.md#97-server-server-optional)). The route is cross-origin and only answers the origins in `ALLOWED_ORIGINS`.

What is outside Airchestra's control, and is stated rather than glossed: once a take reaches Groq, Groq's own retention and training policy applies. That policy was **not** read for this document (**UNVERIFIED**), so the first-run screen and the lyrics panel both say that this one feature sends the take to a third-party service, and the user can simply not use it. The honest summary for the viva: Airchestra is local except for one clearly labelled button.

## 3. What is stored, and what an export writes

**In the browser (IndexedDB).** One database with one store, written after every change ([TECH_SPEC.md §10](TECH_SPEC.md#10-storage-indexeddb)):

| Key | What it holds | Personal content |
|---|---|---|
| `p:<projectId>` | The whole `Project` as [CONTRACTS.md `types.ts`](CONTRACTS.md#typests) defines it: name, bpm, key, scale, time signature, loop bars, tracks, notes, and every vocal clip as a WAV Blob | The user's recorded singing, both the corrected clip and the raw take |
| `m:<projectId>` | Project id, name and `updatedAt`, so the list loads without touching audio | The project name |
| `last` | Id of the last opened project | none |
| `schema` | Storage schema version | none |

This lives in the browser profile on the user's own computer. Airchestra asks `navigator.storage.persist()` once after the first successful save; persistence is not guaranteed and the result must not be treated as a backup. Deleting a project deletes both of its keys in one transaction; clearing site data in the browser removes everything Airchestra has stored. There is no copy anywhere else.

**What an export writes to disk** (both are downloads the user asks for):

- **Audio, WAV.** The unmuted tracks rendered offline: instrument sounds and any vocal takes. It contains the user's voice if a vocal track is in the song. It contains no camera data.
- **Video, WebM.** The camera-and-overlay canvas plus the song's audio. **This file contains camera video: the user's face, their room, and anything behind them, for the whole length of the export.** It is a local download, not an upload. Sharing it later is the user's choice. Camera-dependent video export is hidden when no camera is available. The export panel says so next to the button.

**What the measurement work records.** The bench CSV holds timing rows only ([TECH_SPEC.md §9.6](TECH_SPEC.md#96-bench-bench)). The strike latency recordings are planned audio files of a table tap and output sound; optional synchronized video for other gesture families is recorded only by the team with participants' permission. Keep raw reference video private and do not publish faces or private room content; report timing evidence and provenance without unnecessary personal media ([FIXTURES.md](FIXTURES.md)).

## 4. Permissions, and saying no

On Start playing, camera and microphone are requested separately only after the initial choice, so refusing one leaves the other usable. Use the keyboard instead requests neither device. The start screen checks available capabilities and permission states where supported, skips a known refusal, and shows how to allow a site in settings if desired. See [CONTRACTS wiring](CONTRACTS.md#maints-wiring-order-l0) and [TECH_SPEC.md §11](TECH_SPEC.md#11-browsers-autoplay-and-permissions).

- No camera: instruments are playable from the keyboard; camera-dependent video export is hidden.
- No microphone: hum, beatbox, new vocal takes and lyrics are off; playing, looping and export of existing project content remain available.
- Neither: Airchestra is still a keyboard-played loop studio that exports audio.

Airchestra does not automatically re-prompt for an explicitly refused device. Permission failure cannot block independent features; an unresolved browser prompt may delay startup until resolved. The exact sentences shown for each failure are [TECH_SPEC.md §13](TECH_SPEC.md#13-error-handling) and are not restated here, so the two documents cannot drift.

## 5. The first-run start screen: exact text

This is the copy L6 ships in `start-screen.ts` (TASKS L6.7), shown before any permission prompt, with the start click being the click that creates the AudioContext ([CONTRACTS.md "main.ts wiring order"](CONTRACTS.md#maints-wiring-order-l0)). Tone and length are fixed here; styling is `docs/design/`.

> # Airchestra
> ### Play instruments in the air, with your hands and your voice.
>
> Airchestra uses your **camera** to see where your hands are, and your **microphone** to hear you hum, beatbox and sing.
>
> - Camera images and hand positions are processed on this computer and are not uploaded.
> - Your microphone audio and projects stay in this browser by default.
> - **Lyrics help** is optional. When you choose it, the selected vocal take and its transcript are sent to Airchestra's service and, in live mode, to Groq for transcription and suggestions. Its retention policy is not verified here. A configured availability check sends no audio or text. You can skip Lyrics help; everything else works without it.
> - A video export includes the camera picture in a local file you download.
>
> **[ Start playing ]**
> [ Use the keyboard instead ] · [ What is stored ]
>
> Start playing may request your camera and microphone separately. Allow or refuse either. Use the keyboard instead starts without requesting either device. Without a camera you can play instruments and export audio; without a microphone voice features are off.
>
> <sub>Works in Chrome and Brave on a computer. Sound starts on your click, because browsers do not allow sound before one.</sub>

**"What is stored"** opens a panel with this text:

> Airchestra stores your projects in this browser: the name, tempo, key, the notes you played, and any singing you recorded, including the uncorrected take. There is no account or cloud project backup. Only the selected take and transcript can be sent by the optional Lyrics help action described above. Deleting a project removes its local saved record; clearing this site's data in your browser removes all of them. Exported files are saved only where your browser puts downloads.

**Rules for anyone editing this copy:** say what leaves the device before asking for anything; never promise more than the code does; keep the lyrics exception visible rather than in a footnote; keep the refusal paths offered as choices, not as errors.

## 6. What this document does not cover

- Sample and model licensing: [SAMPLES.md](SAMPLES.md), `public/samples/LICENSES.md` and the credits panel.
- Security of the Worker (CORS, rate limit, secrets): [TECH_SPEC.md §9.7](TECH_SPEC.md#97-server-server-optional) and [§17](TECH_SPEC.md#17-deploy).
- Browser-side hardening: there is no Content-Security-Policy yet, and that is listed as unverified in [TECH_SPEC.md §18](TECH_SPEC.md#18-unverified), not claimed as done here.
