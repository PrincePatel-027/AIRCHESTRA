# Airchestra

**A gesture-controlled virtual music studio.**

Airchestra is a planned desktop-browser studio where webcam-tracked hands play virtual instruments, microphone input can become notes or vocal takes, and recordings can be layered into loops. Its engineering contribution is predictive timing for discrete gestures, evaluated against independently recorded reference events rather than assumed latency gains.

**Maintainer:** Prince Patel • **State:** pre-L0 specification package, not a runnable application.  
**Latest handoff:** [STATUS](docs/STATUS.md) · [HANDOFF](docs/HANDOFF.md) · [CHANGELOG](CHANGELOG.md)

## Explore the design

Open [the silent studio design mockup](docs/design/mockup-studio.html) from the extracted archive in a desktop browser. Keep [tokens.css](docs/design/tokens.css) beside it. The mockup is an interactive visual review artifact: no camera, microphone, audio playback, storage, network or real exports. It is not the production UI and it does not demonstrate working gesture recognition.

[Design specification](docs/design/DESIGN.md) · [Product requirements](docs/PRD.md) · [Project plan](docs/PLAN.md)

## What we are building

- Six virtual instruments: tabla, drumkit, keys, guitar, sitar and theremin. Staged integration is not a scope reduction.
- Camera-based gestures with keyboard/mouse fallback; prediction for discrete strikes, strums and plucks, continuous theremin control.
- A loop studio with transport, tracks, quantization, voice capture and local project storage.
- WAV export and camera-dependent WebM export; optional lyrics service with explicit user action and no key required for the core studio.

[PLAN](docs/PLAN.md) is the source of truth for scope, order, milestones and approved cuts. [PRIVACY](docs/PRIVACY.md) defines the exact first-run copy and the optional content-transfer exception to local processing.

## Agent onboarding — do this before writing code

1. Read [AGENTS.md](AGENTS.md), [AIRCHESTRA_CONTEXT.txt](AIRCHESTRA_CONTEXT.txt), [STATUS](docs/STATUS.md) and [HANDOFF](docs/HANDOFF.md).
2. Read [PLAN](docs/PLAN.md), [CONTRACTS](docs/CONTRACTS.md), [INSTRUMENTS](docs/INSTRUMENTS.md), [TASKS](docs/TASKS.md) and [DECISIONS](docs/DECISIONS.md). Prince reviews the candidate Rounds 1–2, Priority 2 and two-person execution decisions before freezing L0; later dated decisions supersede historical wording.
3. Read [TEAM](docs/execution/TEAM.md) and check your named daily target in [SPRINT_30D](docs/execution/SPRINT_30D.md); use the [copy-paste session prompt](docs/execution/AGENT_PLAYBOOK.md). Open your assigned lane brief below, relevant TECH_SPEC sections and actual issue/PR. Verify branch, base SHA and your permitted paths. Work only on the explicit work item; ask Prince if the assignment, prerequisites or worktree are unclear.
4. Keep numerical parameters and geometry in the authoritative contracts/spec. Never invent APIs, expand scope, edit another lane's files or change a frozen contract. Request a change through the issue/PR and continue only independent work.
5. Select applicable [test cases](docs/quality/TEST_MATRIX.md) and map to [PRD outcomes](docs/quality/TRACEABILITY.md); use [test plan evidence rules](docs/quality/TEST_PLAN.md), not new PR gates. Run the existing acceptance checks and hand off using the [PR template](.github/PULL_REQUEST_TEMPLATE.md) and [HANDOFF](docs/HANDOFF.md). Never describe a stub, mock or unrun command as passing evidence.

| Lane | Branch | Responsible role | Brief |
|---|---|---|---|
| L0 Foundation | `l0-foundation` | Prince | [L0](docs/lanes/L0.md) |
| L1 Vision + prediction | `l1-vision` | Prince | [L1](docs/lanes/L1.md) |
| L2 Sound | `l2-sound` | Vraj | [L2](docs/lanes/L2.md) |
| L3 Studio + export | `l3-studio` | Prince | [L3](docs/lanes/L3.md) |
| L4 Voice | `l4-voice` | Prince | [L4](docs/lanes/L4.md) |
| L5 Lyrics server (optional) | `l5-server` | Prince | [L5](docs/lanes/L5.md) |
| L6 UI | `l6-ui` | Vraj | [L6](docs/lanes/L6.md) |
| L7 Bench + report | `l7-bench` | Vraj; Prince backup | [L7](docs/lanes/L7.md) |

Ownership, dependencies and gates: [TASKS](docs/TASKS.md). A brief is a navigation and execution aid, not an independent specification or new acceptance gate.

## Technical orientation

Browser client (Vite + strict TypeScript) → MediaPipe landmarks → typed gesture/prediction events → shared AudioContext sound rack → studio transport, recording, local IndexedDB and exports. Voice processing uses the mic stream on the same app context and produces loop-time notes/clips. The optional Worker receives selected audio/transcript only on the Lyrics help action; the content-free health probe may run when configured. The UI consumes typed contracts; the bench observes events and external evidence.

See [TECH_SPEC](docs/TECH_SPEC.md) for the actual pinned toolchain, assets, algorithms, tests and proposed CI workflow. There is no OpenCV/Python backend in this baseline; computer vision is browser-based. Do not introduce a second architecture.

### Run locally (after L0 exists)

This ZIP does **not** include `package.json`, application code, model or sample binaries, or installed dependencies. Do not run the following in the documentation archive. Prince first performs TASKS L0 using the pinned versions in TECH_SPEC §2 and records its tested revision. In a real checked-out, scaffolded repository with a committed lockfile:

```sh
npm ci
npm run dev
```

Open the localhost URL printed by Vite in desktop Chrome or Brave; choose Start playing or Use the keyboard instead. See [TECH_SPEC §11](docs/TECH_SPEC.md#11-browsers-autoplay-and-permissions) for platform checks. Use no secrets for the core studio. Commands only after scaffolding:

```sh
npm run build
npm test
# L6 branch / integrated smoke prerequisite only:
npm run test:e2e
```

Use the pinned Node runtime and setup from TECH_SPEC, not arbitrary latest package versions. Actual install/build and device compatibility remain unverified; L0 records discrepancies and requests corrections before freezing.

## Documentation directory

| Need | Authority |
|---|---|
| Scope and milestones | [PLAN](docs/PLAN.md) |
| Two-person implementation | [TEAM](docs/execution/TEAM.md) · [SPRINT_30D](docs/execution/SPRINT_30D.md) · [AGENT_PLAYBOOK](docs/execution/AGENT_PLAYBOOK.md) |
| User outcomes | [PRD](docs/PRD.md) |
| Types, timing, entry points, events | [CONTRACTS](docs/CONTRACTS.md) |
| Musical layout, notes and samples | [INSTRUMENTS](docs/INSTRUMENTS.md) |
| Implementation work and PR completion | [TASKS](docs/TASKS.md) |
| Algorithms, parameters, versions and tests | [TECH_SPEC](docs/TECH_SPEC.md) |
| Design, component behaviours and CSS | [DESIGN](docs/design/DESIGN.md) · [tokens.css](docs/design/tokens.css) |
| Recording and asset provenance | [FIXTURES](docs/FIXTURES.md) · [SAMPLES](docs/SAMPLES.md) |
| Privacy and recovery | [PRIVACY](docs/PRIVACY.md) · [TROUBLESHOOTING](docs/TROUBLESHOOTING.md) |
| Requirements and test evidence | [TRACEABILITY](docs/quality/TRACEABILITY.md) · [TEST_PLAN](docs/quality/TEST_PLAN.md) · [TEST_MATRIX](docs/quality/TEST_MATRIX.md) |
| Security, release and sign-off | [SECURITY](docs/quality/SECURITY.md) · [RELEASE](docs/quality/RELEASE.md) · [ACCEPTANCE](docs/quality/ACCEPTANCE.md) |
| Decision requests and changes | [DECISIONS](docs/DECISIONS.md) · [CHANGELOG](CHANGELOG.md) |
| Current blockers and handoff | [STATUS](docs/STATUS.md) · [HANDOFF](docs/HANDOFF.md) |
| Research, contribution evidence | [Related work](docs/report/related-work.md) · [Devlog](docs/report/devlog.md) |
| Review history | [Plan](docs/review/plan-review.md) · [Priority 1](docs/review/priority1-review.md) · [Round 1](docs/review/priority0-round1-review.md) · [Round 2](docs/review/priority0-round2-review.md) · [Priority 2](docs/review/priority2-review.md) · [Team execution review](docs/review/team-execution-review.md) |

## Collaboration, verification and credits

Use real GitHub issues and PRs once initialized. The templates in `.github/` are not active until Prince configures the repository. The [STATUS workflow](docs/STATUS.md) defines triage, priority/severity, review and evidence. Prince reviews/merges after independent counterpart review; never self-approve or mark a bug fixed without an actual verified revision. Report no-code or missing-environment checks as NOT RUN. Case IDs are verification references, not issues. Report sensitive potential vulnerabilities privately to Prince per SECURITY; no secrets or raw participant data. Priority 2 plans all application cases, but none has been executed. Final sign-off is a blank evidence record until real implementation and review.

The [sample sourcing plan](docs/SAMPLES.md) and [fixture policy](docs/FIXTURES.md) govern assets; do not ship unlicensed sounds or private recordings. The intended credits panel lists sample/model attribution; the software's own licence has not been selected in this archive. Do not infer an open-source licence from dependency licences.

**Academic integrity:** distinguish planned, implemented and measured; record real test conditions, unsuccessful experiments, AI-assisted contributions and human contribution in [devlog](docs/report/devlog.md). No working software, actual benchmark result, deployment or Git history is claimed here.
