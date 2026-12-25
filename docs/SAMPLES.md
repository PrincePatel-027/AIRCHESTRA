# Samples: sources, licences and file mapping

Answers DECISIONS.md finding **33** (no sample sourcing plan). The files to produce are fixed by [INSTRUMENTS.md §4](INSTRUMENTS.md#4-per-instrument) (names, notes, layers) and [§6](INSTRUMENTS.md#6-sample-file-format) (WAV, mono, `SAMPLE_RATE`, 16-bit, attack within the first 1 ms). This file only says where each file comes from and how it is made. Owner of `public/samples/**` and `public/samples/LICENSES.md`: L2 ([TASKS.md L2.7](TASKS.md#l2-sound-srcsound-publicsamples)); L7 hands files to L2. Size and length caps are named in [TECH_SPEC.md §12](TECH_SPEC.md#12-numbers-with-units) (`SAMPLE_MAX_S`, `SAMPLE_SET_MAX_MB`, `SAMPLE_FADE_MS`).

How this was checked (2026-12-24): every URL below was opened. For Freesound sounds the licence was read from the licence link on the sound's own page; for archives the download URL answered HTTP 200 with the byte count given. Nothing was downloaded or listened to, so which take is softer and the exact contents of the archives are **UNVERIFIED** until L2 opens them.

## 1. Licence rules

| Licence | Allowed | Why |
|---|---|---|
| CC0 1.0 | yes | AGENTS.md rule 9 |
| CC BY 3.0 / 4.0 | yes, with attribution in `LICENSES.md` and on the app's credits view | AGENTS.md rule 9 |
| Self-recorded by the team | yes, logged with performer and date | AGENTS.md rule 9 |
| CC Sampling+ 1.0, CC BY-SA, CC BY-NC, GPL, "royalty free", custom | no | not CC0/CC-BY |

Excluded on this basis: the msarkar tabla pack (CC Sampling+ 1.0, read on [Tin.aif](https://freesound.org/people/msarkar/sounds/56152/) and [Dha.aif](https://freesound.org/people/msarkar/sounds/56144/)), the Salamander Drumkit (CC-BY-SA-3.0 per [SFZ Instruments: Drums](https://sfzinstruments.github.io/drums/)), and the FreePats steel-string guitar (GPL-3.0, [page](https://freepats.zenvoid.org/Guitar/steel-acoustic-guitar.html)).

## 2. Processing every file goes through

1. Take one channel or the mean of both (`(L + R) / 2`); keep whichever has no phase cancellation by ear.
2. Convert to 48 kHz mono 16-bit with dither, for example `ffmpeg -i in.flac -ac 1 -af "aresample=48000:resampler=soxr:osf=s16:dither_method=triangular" -c:a pcm_s16le out.wav`. `resampler=soxr` needs an ffmpeg build with libsoxr (most full builds; **UNVERIFIED** for the build on Prince's machine); without it, drop that option and ffmpeg uses its default resampler.
3. Trim the start so the attack is within the first 1 ms (INSTRUMENTS §6): find the first sample whose absolute value reaches 10 % of the file's peak, step back to the previous zero crossing, and cut there. L2's format test ([TECH_SPEC.md §9.2](TECH_SPEC.md#92-sound-srcsound)) checks the result.
4. Cut the tail at `SAMPLE_MAX_S` for the instrument with a `SAMPLE_FADE_MS` cosine fade-out. Drums and tabla usually decay before the cap.
5. Gain: one gain per instrument, chosen so the loudest file of the instrument peaks at -1 dBFS. Never normalise files one by one: that would erase the difference between `_v1` and `_v2`.
6. Repitching (only where a section below says so): resample by `2^(semitones/12)` and name the file with the target MIDI number; log "repitched from NNN" in `LICENSES.md`.

## 3. tabla (12 files)

Files: `na tin ta ge ke dha` × `_v1 _v2` (INSTRUMENTS §4.1). Free sets exist, but none found has all six bols with two takes each, and none of the sounds found is an isolated `ta` (12 of mmiron's 26 names were seen).

| Source | Licence (checked on) | Contains | URL |
|---|---|---|---|
| mmiron, "tabla bols", pack 8162 (2011) | CC0 1.0 (sounds 130411, 130419, 130422, 130428) | 26 strokes: ringing `na` plus `na_sharp` and `na-open` variants, bass `ghe` in several takes (`ghe_2`, `ghe_4`, `ghe_8`), closed `ke` (two takes), `te`, `re`, `tas`, `tun`; 130411 is 0.796 s, 44.1 kHz, 16-bit mono | [pack](https://freesound.org/people/mmiron/packs/8162/) |
| ajaysm (CompMusic), "Tabla Strokes", pack 10737 | CC BY 4.0 (sounds 171897-171901, 171911) | 17 strokes, one take each: `dha` 171900, `dhe`, `dhec`, `dhen`, `dhin` 171904, `dhun`, `ga` 171902, `ka` 171901, `kat`, `na` 171905, `ne`, `re`, `tak`, `te`, `tin` 171911, `tit`, `tun` | [pack](https://freesound.org/people/ajaysm/packs/10737/) |
| subodh3012 (CompMusic), `Da_Test` sounds | CC0 1.0 (sound 345575) | several `dha` strokes: 345573, 345574, 345575, 345577, 345580 | [Da_Test02](https://freesound.org/people/subodh3012/sounds/345575/) |

Mapping (pick `_v1` = the quieter take, `_v2` = the louder, by measured peak after step 5):

| File | First choice | If that fails |
|---|---|---|
| `na_v1`, `na_v2` | mmiron ringing `na` and [`na_sharp`](https://freesound.org/people/mmiron/sounds/130428/) | ajaysm [`na`](https://freesound.org/people/ajaysm/sounds/171905/) |
| `tin_v1`, `tin_v2` | ajaysm [`tin`](https://freesound.org/people/ajaysm/sounds/171911/) (one take) | self-record |
| `ta_v1`, `ta_v2` | none found | stand-in: mmiron [`na-open`](https://freesound.org/people/mmiron/sounds/130422/), logged as a stand-in, until self-recorded |
| `ge_v1`, `ge_v2` | mmiron [`ghe_2`](https://freesound.org/people/mmiron/sounds/130405/), [`ghe_4`](https://freesound.org/people/mmiron/sounds/130411/), [`ghe_8`](https://freesound.org/people/mmiron/sounds/130414/) | ajaysm [`ga`](https://freesound.org/people/ajaysm/sounds/171902/) |
| `ke_v1`, `ke_v2` | mmiron `ke` (two takes in pack 8162) | ajaysm [`ka`](https://freesound.org/people/ajaysm/sounds/171901/) |
| `dha_v1`, `dha_v2` | subodh3012 `Da_Test` takes (check each page's licence; only 345575 was checked) | ajaysm [`dha`](https://freesound.org/people/ajaysm/sounds/171900/) |

Where a bol has only one take, `_v1` is the `_v2` file at -9 dB, logged as "derived soft layer" in `LICENSES.md`. That is not a real soft stroke, so a self-recording replaces it as soon as one exists. Licences of 171902-171910 and 171912-171913 were not opened one by one; L2 reads each page before downloading.

### 3.1 Self-recording procedure (tabla)

Use this for `ta`, for second layers, or for a whole consistent set if anyone on the team can borrow a tabla. Budget: one hour.

1. Room: a quiet, soft-furnished room; fans and AC off. Record 10 s of silence first to check the noise floor is below -60 dBFS.
2. Recorder: a phone voice-memo app set to WAV (or any recorder at 48 kHz, 24-bit if offered), automatic gain off. Microphone 30-40 cm in front of the drum being played, at the height of the drum heads.
3. Play each bol 8 times soft and 8 times loud, 2 s apart, saying the bol name before each group so the file can be cut later. Order: `na tin ta ge ke dha`.
4. Pick the cleanest soft take as `_v1` and the cleanest loud take as `_v2` for each bol; reject takes with a buzz, a double hit or a finger noise.
5. Run section 2. Log in `LICENSES.md`: "self-recorded by <name>, <date>, released CC0".

## 4. drumkit (24 files)

Files: `crash hat_open hat_closed snare kick tom_high tom_mid tom_floor` × `_v1 _v2 _v3` (INSTRUMENTS §4.2).

| Source | Licence | Contains | URL |
|---|---|---|---|
| FreePats "Acoustic Drum Kit" = MuldjordKit, stereo version (Lars Muldjord, 2010) | CC BY 4.0 | 2 kick drums, 3 hanging toms, 1 floor tom, 1 snare, 1 hi-hat, 2 crash, 2 ride, 1 china; velocity layers; SFZ+WAV archive 233,554,549 bytes | [page](https://freepats.zenvoid.org/Percussion/acoustic-drum-kit.html), [SFZ+WAV download](https://github.com/freepats/muldjordkit/releases/download/2020-10-18/MuldjordKit-SFZ+WAV-20201018.7z) |

Mapping (the SFZ file inside the archive says which WAVs belong to which drum; the WAV names are **UNVERIFIED**):

| Pad | Kit piece |
|---|---|
| `crash` | crash cymbal 1 |
| `hat_open` | hi-hat, open strike |
| `hat_closed` | hi-hat, closed strike |
| `snare` | snare, centre hit |
| `kick` | kick drum 1 |
| `tom_high` | highest hanging tom |
| `tom_mid` | lowest hanging tom |
| `tom_floor` | floor tom |

Layers: of the hits the SFZ assigns to each piece, take the ones near the 25th, 60th and 95th percentile of peak level as `_v1`, `_v2`, `_v3`. No repitching (TASKS L2.4: exact note per pad).

Alternatives if the archive disappoints, all CC0 or public domain per [SFZ Instruments: Drums](https://sfzinstruments.github.io/drums/): Gogodze Phu Vol II (Karoryfer, CC0, 133 MB, [page](https://shop.karoryfer.com/pages/free-gogodze-phu-vol-ii)), Big Rusty Drums (Karoryfer, CC0, 2.3 GB, [page](https://karoryfer-samples.myshopify.com/pages/free-big-rusty-drums)), SM Drums (public domain, 2.2+ GB, [site](https://smmdrums.wordpress.com/)). The CC0 [VCSL](https://github.com/sgossner/VCSL) has a hi-hat, snares and toms, but its bass drums are orchestral, so it is not a kit.

## 5. keys (34 files)

Files: `048 051 ... 096` × `_v1 _v2` (INSTRUMENTS §4.3).

| Source | Licence | Contains | URL |
|---|---|---|---|
| Salamander Grand Piano V3 (Alexander Holm) | CC BY 3.0 Unported (LICENSE file in the SFZ port) | Yamaha C5, 48 kHz 24-bit, 16 velocity layers, sampled in minor thirds from A0: files `A0v1.flac` ... `C8v16.flac` (notes A, C, D#, F# in every octave); archive 1,257,837,016 bytes | [FreePats page](https://freepats.zenvoid.org/Piano/acoustic-grand-piano.html), [48 kHz download](https://freepats.zenvoid.org/Piano/SalamanderGrandPiano/SalamanderGrandPianoV3+20161209_48khz24bit.tar.xz), [SFZ port with per-file FLACs](https://github.com/sfzinstruments/SalamanderGrandPiano) |

The sampled notes land exactly on the INSTRUMENTS grid, so no repitching: the SFZ port maps `C4$VEL` to `pitch_keycenter=60`, which is INSTRUMENTS' C4 = 60. `048` ← `C3`, `051` ← `D#3`, `054` ← `F#3`, `057` ← `A3`, `060` ← `C4`, and so on up to `096` ← `C7`. Starting layers: `_v1` ← `v6`, `_v2` ← `v13`; L2 adjusts by ear and records the choice in `LICENSES.md`. The source is already 48 kHz, so step 2 only reduces to mono 16-bit.

CC0 alternative: Upright Piano KW (FreePats, Kawai upright, stereo, 2 velocity layers, [download](https://freepats.zenvoid.org/Piano/UprightPianoKW/UprightPianoKW-SFZ-20220221.7z), 72,182,294 bytes). Its note grid is **UNVERIFIED**; notes off the grid are repitched (section 2, step 6).

## 6. guitar (13 files)

Files: `040 043 ... 076` × `_v1` (INSTRUMENTS §4.4).

| Source | Licence | Contains | URL |
|---|---|---|---|
| FreePats "Spanish classical guitar" (2008, AKG Perception 120, filtered for noise) | CC0 1.0 | nylon-string guitar notes; SFZ+WAV archive 7,262,494 bytes; note range **UNVERIFIED** | [page](https://freepats.zenvoid.org/Guitar/acoustic-guitar.html), [download](https://freepats.zenvoid.org/Guitar/SpanishClassicalGuitar/SpanishClassicalGuitar-SFZ-20190618.7z) |
| quartertone, "ClassicalGuitar-multisampled", pack 11573 | CC BY 4.0 (sound 183078) | finger-plucked notes from several fret positions, 5 velocity layers each, names carry the MIDI note: `GtrClass-02f,3s(57)~v01.wav` | [pack](https://freesound.org/people/quartertone/packs/11573/) |

Use FreePats first (CC0, small). For each target note take the recording with that MIDI number; if none exists, the nearest within ±2 semitones, repitched (section 2, step 6). From quartertone use layer `v03` as the single layer. Other CC0 guitars listed by [SFZ Instruments: Guitars](https://sfzinstruments.github.io/guitars/) (Karoryfer Emilyguitar, Shinyguitar) are possible but their contents were not checked.

## 7. sitar (13 files)

Files: `048 051 ... 084` × `_v1` (INSTRUMENTS §4.5).

**No free multi-pitch sitar sample set was found** (searched: Freesound, SFZ Instruments' folk list, VCSL). What exists:

| Source | Licence | Contains | URL |
|---|---|---|---|
| jonsept, "Raw Sitar Hits.WAV" | CC0 1.0 | one 8 min 7 s recording of sitar hits, 48 kHz 24-bit stereo, 133.9 MB; pitches **UNVERIFIED** | [sound](https://freesound.org/people/jonsept/sounds/418063/) |
| chinpen, "SitarCStrokes.wav" | CC BY 3.0 | one note (C) struck several times, Zoom H4, unprocessed | [sound](https://freesound.org/people/chinpen/sounds/42268/) |

Rejected: Jaturo's [Sitarseite.wav](https://freesound.org/people/Jaturo/sounds/165830/) (CC BY 3.0, but reverb and compression were added, which smears the attack the bench measures), and bosone's [pack 4212](https://freesound.org/people/bosone/packs/4212/), which holds sympathetic-string chords, not plucked notes.

Primary plan: self-record (section 7.1). Fallback for day 16: cut single notes from jonsept's recording, measure each note's pitch with pitchy, and for each of the 13 targets repitch the nearest clean note (section 2, step 6), logging the shift. If the recording covers too few pitches, chinpen's C is the last resort; shifts beyond ±6 semitones sound unnatural.

### 7.1 Self-recording procedure (sitar)

1. Player: anyone who can fret and pluck the main playing string cleanly; tune Sa to C so the targets are easy to find.
2. Recorder and room as in section 3.1; microphone 40-50 cm from the joint of neck and body, sympathetic strings left free to ring (they are part of the sound).
3. For each target (`048` C3, `051` D#3, `054` F#3, `057` A3, ... `084` C6), pluck 3 times with a mizrab, letting each note ring 4 s; say the note name first.
4. Keep the cleanest take per note, with no meend and no fret buzz; run section 2; log as in 3.1.

If no sitar can be borrowed, the fallback set ships and the report says the sitar samples are derived from one CC0 recording.

## 8. theremin

No samples: a Tone Synth with portamento and vibrato (INSTRUMENTS §4.6).

## 9. `public/samples/LICENSES.md` format (L2)

One row per shipped file, so an examiner can trace every sound:

| File | Source | Author | Licence | URL | Changes |
|---|---|---|---|---|---|
| `keys/060_v1.wav` | Salamander Grand Piano V3, `C4v6.flac` | Alexander Holm | CC BY 3.0 | `<URL from section 5>` | mono, 16-bit, attack trim, 2.4 s cap, gain -x dB |

CC BY requires attribution where the work is used, so L6's credits view links to `/samples/LICENSES.md`, which Vite serves from `public/`.

## 10. UNVERIFIED in this file

- Which take is softer for every source; archive contents and WAV names inside MuldjordKit, Spanish classical guitar and Upright Piano KW.
- Licences of tabla sounds 171902-171910, 171912-171913, the other `Da_Test` sounds and mmiron's `ke`/`na` takes whose pages were not opened.
- Pitch coverage of jonsept's sitar recording; note range of both guitar sources.
