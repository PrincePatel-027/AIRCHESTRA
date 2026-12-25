# Related work

Answers DECISIONS findings 36 (no related work) and 45 (no accuracy ceiling stated), and carries the report-chapter notes for finding 46 (say who wrote the code). [PLAN.md §2](../PLAN.md#2-why-it-is-not-another-air-piano) records a limited market check; this separate literature review is bounded and does not prove novelty or universal competitor latency. §8 is context for interpreting measurements, not a guaranteed target or a user study.

Scope, cut order, schedule and risks stay [PLAN.md](../PLAN.md); every Airchestra number with a unit stays [TECH_SPEC.md §12](../TECH_SPEC.md#12-numbers-with-units). Numbers quoted in §8 are the cited papers' findings, not Airchestra budgets, and must never be copied into `constants.ts`.

## 1. How this list was made, and what "verified" means here

Searched on 2026-12-24 from this repository's environment, across air-instrument and gesture-music HCI, the timing of air gestures, anticipation and prediction for latency, input filtering, audio-to-note transcription, and latency perception in musical performance.

Two levels of checking are marked on every entry, because this environment could not open PDFs at all:

- **Verified** — the bibliographic record was opened and read: the publisher's own metadata through the [Crossref API](https://api.crossref.org) (authors, venue, pages, DOI, year), or a publisher page that loaded. Claims about findings are only as strong as the abstract that came with that record.
- **UNVERIFIED** — the entry comes from a search-index record or from a reference list inside a verified record. The citation is almost certainly right; the paper itself was not opened here, so no claim about its contents is made beyond its title and abstract snippet. Prince should open these before the report cites a finding from one.

No paper in this file was invented, and nothing is cited that was not returned by a search. Where a whole line of work seems to be missing from the literature, §9 says so as a gap rather than as a claim of novelty.

## 2. Air instruments and gesture-controlled music (HCI)

**Wanderley, M. M., and Depalle, P. (2004). "Gestural Control of Sound Synthesis." *Proceedings of the IEEE* 92(4), 632-644.** [doi:10.1109/JPROC.2004.825882](https://doi.org/10.1109/JPROC.2004.825882) — *UNVERIFIED* (publisher-asserted reference inside a verified record; not opened).
The standard framing of mapping gesture to synthesis parameters, which is the layer Airchestra's `layouts.ts` and `instruments.ts` implement. *How Airchestra differs:* Airchestra fixes the mapping in a frozen data contract shared by vision, sound and UI ([INSTRUMENTS.md](../INSTRUMENTS.md)) so three independently written lanes cannot disagree about it, rather than treating mapping as a design space to explore.

**Godøy, R. I., Haga, E., and Jensenius, A. R. (2006). "Playing 'Air Instruments': Mimicry of Sound-Producing Gestures by Novices and Experts." In *Gesture in Human-Computer Interaction and Simulation* (GW 2005), LNCS/LNAI 3881, 256-267. Springer.** [doi:10.1007/11678816_29](https://doi.org/10.1007/11678816_29) — *UNVERIFIED* (publisher-asserted reference inside a verified record; not opened).
Studies how people imitate sound-producing movements without an instrument, which is the behaviour Airchestra's whole interface depends on existing. *How Airchestra differs:* Airchestra is not a study of mimicry but a working instrument built on the assumption, and it supplies the sound the mimicked gesture is missing.

**Mäki-Patola, T., Laitinen, J., Kanerva, A., and Takala, T. (2005). "Experiments with Virtual Reality Instruments." *Proceedings of NIME 2005*, Vancouver, 11-16.** [NIME archive](https://www.nime.org/archives/) — *UNVERIFIED* (search-index record and a citing paper's reference; not opened).
Several camera- and VR-tracked instruments built and tried with users; its abstract names latency, resolution and the absence of tactile feedback as the features that shaped the result. *How Airchestra differs:* Airchestra runs in a browser on a plain webcam with no VR hardware, and it attacks the latency item directly instead of reporting it as a limitation.

**Mäki-Patola, T. (2005). "User Interface Comparison for Virtual Drums." *Proceedings of NIME 2005*, Vancouver, 144-147.** [NIME archive](https://www.nime.org/archives/) — *UNVERIFIED* (reference list of the verified Dahl 2016 chapter; not opened).
Sixteen participants played a virtual drum on five interfaces against a metronome, which makes it the closest existing comparison to Airchestra's strike instruments. *How Airchestra differs:* Airchestra compares two scheduling strategies on one interface with an external acoustic reference, instead of comparing interfaces by participant judgement.

**Havel, C., and Desainte-Catherine, M. (2004). "Modeling an Air Percussion for Composition and Performance." *Proceedings of NIME 2004*, 31-34.** [NIME archive](https://www.nime.org/archives/) — *UNVERIFIED* (reference list of the verified Dahl 2016 chapter; not opened).
An early model of air percussion as a composable instrument. *How Airchestra differs:* Airchestra's percussion is a layer in a loop studio with export and storage, not a performance instrument alone.

**Collicutt, M., Casciato, C., and Wanderley, M. M. (2009). "From Real to Virtual: A Comparison of Input Devices for Percussion Tasks." *Proceedings of NIME 2009*, 4-6.** [NIME archive](https://www.nime.org/archives/) — *UNVERIFIED* (reference list of the verified Dahl 2016 chapter; not opened).
Compares physical and virtual percussion controllers on percussion tasks. *How Airchestra differs:* Airchestra's controller is the bare hand with no device at all, which removes the contact surface that every device in such comparisons still provides.

**Kapur, A., Essl, G., Davidson, P., and Cook, P. R. (2002). "The Electronic Tabla Controller." *Proceedings of NIME 2002*; [PDF at Princeton](http://www.cs.princeton.edu/sound/publications/2002_nime_etabla.pdf)** — *UNVERIFIED* (search-index record; PDF not opened).
A sensor-instrumented tabla that captures traditional strokes and drives sound and graphics, with pedagogical feedback as a stated goal. *How Airchestra differs:* Airchestra needs no instrumented drum, which is the whole point for a student with no set, and it pays for that with no tactile feedback at all; the ETabla's own write-up notes that early synthesis delays were too large for fast Indian rhythms, which is the same problem Airchestra's prediction attacks from the vision side.

## 3. The timing of air gestures: the closest prior work to Airchestra's claim

**Dahl, L. (2015). "Studying the Timing of Discrete Musical Air Gestures." *Computer Music Journal* 39(2), 47-66.** [doi:10.1162/comj_a_00298](https://doi.org/10.1162/comj_a_00298) — **Verified** (Crossref record opened: author, journal, volume, pages, year).
Asks when, inside an air-drumming movement, the player believes the sound should happen, and what movement feature marks that instant. This is the single most relevant paper to Airchestra's contribution: the predictor's target time is exactly this question. *How Airchestra differs:* Dahl measures where the perceptual onset sits inside a gesture using motion capture; Airchestra takes a position and schedules audio ahead of the crossing from a webcam in a browser, and measures the resulting onset error acoustically.

**Dahl, L. (2016). "Comparing the Timing of Movement Events for Air-Drumming Gestures." In *Music, Mind, and Embodiment* (CMMR 2015, Plymouth), LNCS, 3-21. Springer.** [doi:10.1007/978-3-319-46282-0_1](https://doi.org/10.1007/978-3-319-46282-0_1) — **Verified** (Crossref record opened in full, reference list included).
Eight candidate movement events from hand, wrist and elbow are compared against the audio onset the player was matching; its abstract reports that sharp acceleration peaks happen before the audio onset while the end of the strike happens after it, and that the end-of-strike timing varies with tempo. *How Airchestra differs:* that result is Airchestra's justification for predicting from the motion fit rather than from the detected crossing, and Airchestra's own labelled crossings ([FIXTURES.md](../FIXTURES.md)) are the equivalent ground truth for landmark data.

**Dahl, L. (2014). "Triggering Sounds From Discrete Air Gestures: What Movement Feature Has the Best Timing?" *Proceedings of NIME 2014*; [PDF at CCRMA](https://ccrma.stanford.edu/~lukedahl/pdfs/Dahl-TriggeringSoundsDiscreteAirGestures-Nime2014.pdf)** — *UNVERIFIED* (search-index record; PDF not opened; the 2015 and 2016 papers above cover the same programme and are verified).
The NIME-length version of the same question, naming a direction-change detector for the end of a strike. *How Airchestra differs:* Airchestra's detector is a line crossing in the image plane with a speed floor ([INSTRUMENTS.md §1](../INSTRUMENTS.md#1-coordinates-and-shared-rules)), chosen because it is testable against recorded takes, and the interesting time is predicted rather than detected.

## 4. Anticipation and prediction to remove interaction latency

**Salvato, M., Heravi, N., Okamura, A. M., and Bohg, J. (2022). "Predicting Hand-Object Interaction for Improved Haptic Feedback in Mixed Reality." *IEEE Robotics and Automation Letters* 7(2), 3851-3857.** [doi:10.1109/lra.2022.3148458](https://doi.org/10.1109/lra.2022.3148458) — **Verified** (Crossref record opened).
Predicts from the approaching hand pose when contact with a virtual object will begin, so that feedback can be issued early enough to feel immediate; its abstract states the goal as reducing or removing feedback latency. This is the same manoeuvre as Airchestra's, in haptics rather than audio. *How Airchestra differs:* Airchestra predicts a crossing of a virtual surface from 2D webcam landmarks in a browser and schedules an audio event on the AudioContext clock, and it reports the cost of predicting wrongly (`GHOST_RATE`) as well as the benefit.

**Tavares, T. F., and Bertoloto, L. (2023). "Air Drums, and Bass: Anticipating Musical Gestures in Accelerometer Signals with a Lightweight CNN." *2023 IEEE 33rd International Workshop on Machine Learning for Signal Processing (MLSP)*, 1-5.** [doi:10.1109/mlsp55844.2023.10285920](https://doi.org/10.1109/mlsp55844.2023.10285920) — **Verified** (Crossref record opened).
Anticipates drum hits and note onsets from accelerometer signals with a small neural network, for exactly the reason Airchestra predicts: the cue has to be issued before the movement finishes. *How Airchestra differs:* the sensor is a webcam instead of an accelerometer, so the signal is slower and noisier and there is no device on the hand; and the model is a closed-form constant-acceleration fit rather than a learned one, chosen because it has no training data requirement and its output is checkable in a unit test ([TECH_SPEC.md §6.3](../TECH_SPEC.md#63-hit-prediction-predictorts)).

**Marchand, S., et al. (2005). "Data Anticipation for Gesture Recognition in the Air Percussion." *Proceedings of ICMC 2005*; [PDF at Université de La Rochelle](https://b3p.univ-lr.fr/sylvain.marchand/Publications/icmc05-1.pdf)** — *UNVERIFIED* (search-index record; PDF not opened, author list beyond the first name not confirmed).
Uses linear prediction on gesture-sensor data both to clean it and to anticipate the percussionist's movement. The closest prior statement of Airchestra's idea that this search found. *How Airchestra differs:* webcam landmarks instead of gesture sensors, a measured horizon taken from the pipeline's own p95 latency rather than a chosen one, and an acoustic rather than self-reported evaluation.

**Smith, et al. (2026). "Shifting Time Scales: Supporting Live Gesture-Controlled Interactive Generative Music with Speculative Execution." [Preprint PDF, Interactive Audio Lab](https://interactiveaudiolab.github.io/assets/papers/smith2026shifting.pdf)** — *UNVERIFIED* (search-index record only; PDF not opened; venue, full author list and date not confirmed; do not cite in the report without opening it).
Generates audio before a gesture has finished so that the perceived latency of a generative system drops. *How Airchestra differs:* Airchestra predicts one scalar, the crossing time of a sampled note, and cancels audibly when it is wrong; a generative system can blend, a drum attack cannot.

## 5. Filtering noisy input

**Casiez, G., Roussel, N., and Vogel, D. (2012). "1 € Filter: A Simple Speed-Based Low-Pass Filter for Noisy Input in Interactive Systems." *Proceedings of CHI 2012*, Austin, 2527-2530. ACM.** [doi:10.1145/2207676.2208639](https://doi.org/10.1145/2207676.2208639) — **Verified** (Crossref record opened: authors, venue, pages, DOI). Reference implementation: [casiez/OneEuroFilter](https://github.com/casiez/OneEuroFilter).
A first-order low-pass filter whose cutoff rises with speed, so slow movement is stabilised against jitter and fast movement is not lagged. Airchestra filters every tracked landmark with it ([TECH_SPEC.md §6.1](../TECH_SPEC.md#61-one-euro-smoothing-smoothingts)). *How Airchestra differs:* Airchestra does not modify the filter; it adds a measured lag budget on top of it (`SMOOTH_LAG_MAX_MS` against the labelled crossings, with `JITTER_MAX` on a still hand), because in a predictive instrument the filter's residual lag is subtracted from the thing being predicted. The paper's own framing is precision against responsiveness, which is the same trade-off, stated for pointing rather than for striking.

## 6. Audio to notes

**Bittner, R. M., Bosch, J. J., Rubinstein, D., Meseguer-Brocal, G., and Ewert, S. (2022). "A Lightweight Instrument-Agnostic Model for Polyphonic Note Transcription and Multipitch Estimation." *ICASSP 2022*, Singapore, 781-785. IEEE.** [doi:10.1109/ICASSP43922.2022.9746549](https://doi.org/10.1109/ICASSP43922.2022.9746549), [arXiv:2203.09893](https://arxiv.org/abs/2203.09893) — **Verified** (Crossref record opened: all five authors, venue, pages, DOI).
The model behind [Basic Pitch](https://github.com/spotify/basic-pitch), which Airchestra uses for hum-to-notes: a small convolutional network predicting onsets, multipitch and note activations jointly, small enough to run client-side. *How Airchestra differs:* Airchestra is a consumer of this model, not a contribution to transcription. It runs it in the browser on a resampled take ([TECH_SPEC.md §8.3](../TECH_SPEC.md#83-hum-to-notes-humts-hum-pitchyts)), keeps a `pitchy` fallback for when it cannot load, and then snaps the result to the project key and scale, which the model knows nothing about.

## 7. Pitch shifting

**Moulines, E., and Charpentier, F. (1990). "Pitch-synchronous waveform processing techniques for text-to-speech synthesis using diphones." *Speech Communication* 9(5-6), 453-467.** — *UNVERIFIED* (cited from [TECH_SPEC.md §8.4](../TECH_SPEC.md#84-pitch-correction-pitch-trackts-psolats-snap-resamplets), which names the method as TD-PSOLA; this citation was not searched or opened for this file, and the page range above should be checked before the report prints it).
The time-domain pitch-synchronous overlap-add method Airchestra's vocal correction implements in a worker. *How Airchestra differs:* Airchestra applies it to one short loop-length take at a user-set strength and keeps the uncorrected take, rather than to continuous synthesis.

## 8. How accurate does it have to be? (answers finding 45)

This section exists so the results chapter can never write "25 ms, which is on time" with nothing to compare against. Every number below belongs to the paper it sits under.

**Wessel, D., and Wright, M. (2002). "Problems and Prospects for Intimate Musical Control of Computers." *Computer Music Journal* 26(3), 11-22.** [Publication record](https://opensoundcontrol-test.stanford.edu/publications/2002-Problems-and-Prospects-for-Intimate-Musical-Control-of-Computers.html), [PDF at CCRMA](https://ccrma.stanford.edu/groups/osc/files/p1-wessel_0.pdf) — **Verified** (the publication page was opened: journal, volume, pages, abstract).
The paper whose design criteria put low and low-variance latency at the centre of computer instrument design; it is the usual source for the rule of thumb that around 10 ms of latency with about 1 ms of variation is what an instrument should aim for. *Reading for Airchestra:* this is the ceiling Airchestra cannot reach — a camera pipeline is an order of magnitude slower — so the report's claim must be framed as reducing a large latency, not as achieving an intimate one. Jitter matters as much as the mean, which is why `ONSET_ERR` is reported as p95 and not only as a mean.

**Jack, R. H., Stockman, T., and McPherson, A. (2016). "Effect of latency on performer interaction and subjective quality assessment of a digital musical instrument." *Proceedings of Audio Mostly 2016*, 116-123. ACM.** [doi:10.1145/2986416.2986428](https://doi.org/10.1145/2986416.2986428), [PDF](https://andrewmcpherson.org/instrumentslab-data/data/andrew/jack_am2016.pdf) — **Verified** (Crossref record opened: authors, venue, pages, DOI; findings below are from the abstract only).
Musicians played a percussive digital instrument with latency varied across a 0-20 ms range. The abstract reports that 20 ms, and 10 ms with jitter, worsened players' judgement of the instrument while their measured timing accuracy did not significantly change. *Reading for Airchestra:* players notice before their playing gets worse, so Airchestra cannot defend a latency by showing that people still played in time; and because jitter is what did the damage at 10 ms, Airchestra's spread matters more than its mean.

**Jack, R. H., Mehrabi, A., Stockman, T., and McPherson, A. (2018). "Action-sound Latency and the Perceived Quality of Digital Musical Instruments: Comparing Professional Percussionists and Amateur Musicians." *Music Perception* 36(1), 109-128.** [doi:10.1525/mp.2018.36.1.109](https://doi.org/10.1525/mp.2018.36.1.109) — **Verified** (Crossref record opened: authors, journal, volume, pages, DOI; findings from the abstract only).
The same group's longer study, comparing professionals with amateurs on action-sound asynchrony. *Reading for Airchestra:* the audience decides the threshold. Meera, a tabla learner, is closer to the percussionist end of this comparison than Aarav is, so the report should report who could tell, not only how many milliseconds.

**Mäki-Patola, T., and Hämäläinen, P. (2004). "Latency Tolerance for Gesture Controlled Continuous Sound Instrument Without Tactile Feedback." *Proceedings of ICMC 2004*, Miami.** [Aalto research portal record](https://research.aalto.fi/en/publications/latency-tolerance-for-gesture-controlled-continuous-sound-instrum/), [PDF at Aalto](https://users.aalto.fi/~hamalap5/publications/icmcarticlefinal10.pdf) — *UNVERIFIED* (the portal page returned 403 and the PDF could not be opened; the abstract snippet returned by search reports a just-noticeable difference between roughly 20 and 30 ms against a zero-latency reference, with detection rising after that and depending strongly on playing style).
The one cited study whose setup matches Airchestra's most closely: a gesture-controlled instrument with no tactile feedback, which is what an air instrument is. *Reading for Airchestra:* the absence of touch raises the tolerance, so Airchestra's target band is tens of milliseconds rather than Wessel and Wright's ten, and the theremin (continuous, no crossing, no prediction) sits exactly in this paper's case. **Open this paper before the report quotes the 20-30 ms figure.**

**Dahl, L. (2015), above.** *Reading for Airchestra:* this is the other half of the ceiling. If the moment a player believes the sound should happen is itself spread across tens of milliseconds within a gesture, then driving `ONSET_ERR` toward zero against a table tap is not the same as feeling right, and the report should say so rather than treating the acoustic tap as a perfect target.

**What the report must therefore state.** Report directly measured signed ONSET_ERR and primary p95 ABS_ONSET_ERR from both matched strike conditions, including reference proxy, unmatched counts and uncertainty. Interpret alongside verified literature, not as an automatic equivalence to a perceptual tolerance threshold. Do not quote the unverified touchless figure until source verification; continuous theremin is a distinct case. If results do not improve, report that honestly ([PLAN.md §6](../PLAN.md#6-risks)).

## 9. The gap Airchestra claims, stated carefully

What this search found: anticipation of musical gestures from accelerometers (Tavares and Bertoloto 2023; Marchand 2005), contact prediction from hand pose for haptics (Salvato et al. 2022), measurement of where the intended onset sits inside an air gesture (Dahl 2015, 2016), and latency perception for instruments with and without touch (§8). It also found many webcam instruments, in NIME-style work (§2) and in recent engineering papers, that detect a fingertip entering a zone and then play.

What it did not find, in several searches across HCI, music computing and vision venues: a webcam-and-landmark instrument that **schedules** the note for the predicted contact time and then **measures** the onset error acoustically against prediction-off. That is a negative search result, not proof of novelty: it is bounded by the databases the search tool reaches, by this environment's inability to open PDFs, and by the fact that no venue's proceedings were read end to end. The report should say it that way.

So Airchestra's claim, in the narrowest form the evidence supports: it applies the anticipation idea, already established with on-body sensors and in haptics, to plain webcam hand landmarks in a browser, and evaluates it with an external acoustic reference rather than the system's own logs.

## 10. Notes the report's method chapter must carry

**Finding 46, who wrote the code.** The updated two-person plan assigns Prince foundation, vision, studio, voice and optional server; Vraj sound, UI and bench/report (Prince backup), with Prince responsible for contract ownership, the latency spike, fixture collection and PR review/merges after independent review ([TASKS.md](../TASKS.md) lane table, [AGENTS.md](../../AGENTS.md) rules 1, 2 and 10). The actual human and AI contributions, what was implemented, which checks ran and what stayed stubbed or unverified must come from real PRs and evidence in [devlog.md](devlog.md). The method chapter must distinguish the planned division of labour from contributions that actually occurred; this documentation archive alone does not establish that code, tests or measurements were completed.

**Finding 37, the devlog.** The Priority 1 operations upgrade creates the L7-maintained development log (Prince backup). One dated entry per actual merged PR records branch, lane, authorship, verification evidence and unverified items. It currently records only the documentation milestone; actual code contributions and test/benchmark results remain pending. This literature review cannot stand in for the log.

**Finding 45 is answered by §8 above**, and the results chapter must cite §8 rather than restating its numbers.

## 11. UNVERIFIED in this file

Everything in this list is cited from a search-index record or from another paper's reference list, and was not opened here, because this environment cannot fetch PDFs and several publisher pages refused the request. None should be quoted for a finding until it is opened.

1. Mäki-Patola, Laitinen, Kanerva and Takala (2005), NIME — page range 11-16 from a citing paper.
2. Mäki-Patola (2005), "User interface comparison for virtual drums", NIME — pages 144-147 from Dahl (2016)'s reference list.
3. Mäki-Patola and Hämäläinen (2004), ICMC — and with it the 20-30 ms just-noticeable-difference figure quoted in §8, which came from an abstract snippet.
4. Havel and Desainte-Catherine (2004), NIME — pages 31-34 from Dahl (2016)'s reference list.
5. Collicutt, Casciato and Wanderley (2009), NIME — pages 4-6 from Dahl (2016)'s reference list.
6. Kapur, Essl, Davidson and Cook (2002), NIME — author order and the exact venue year (the same work also appears in later journal form).
7. Godøy, Haga and Jensenius (2006), GW 2005 — from a DOI-asserted reference.
8. Wanderley and Depalle (2004), Proc. IEEE — from a DOI-asserted reference.
9. Dahl (2014), NIME — superseded for citation purposes by the verified 2015 and 2016 entries.
10. Marchand et al. (2005), ICMC — full author list not confirmed.
11. Smith et al. (2026) speculative execution preprint — venue, authors and date all unconfirmed; the weakest entry here.
12. Moulines and Charpentier (1990) — carried over from TECH_SPEC without a search; volume and page range unchecked.
13. The claim in §9 that no webcam-landmark onset-scheduling work exists: a negative search result from one tool on one day.
