# Airchestra — Two-person engineering team

**Proposed operating baseline — 2026-12-24.** Prince and Vraj each work one hour per day for 30 development days, starting on a date they agree (Day 1 is the first real session, not this document's date). Capacity = 30 hours each, 60 human-hours total, including review, setup, meetings, fixture recording, testing and submission. AI run time, model limits and tools can vary; do not count unattended work as guaranteed or as extra human capacity. All eight original lanes, original integration checkpoints and final six-instrument requirement remain. [PLAN](../PLAN.md) owns scope/schedule; [TASKS](../TASKS.md) owns paths, technical work and existing gates. No application, issues or approvals are fabricated.

## Team ownership and models

| Lane | Human accountable | First-choice implementation model | Independent review model / human | Path authority |
|---|---|---|---|---|
| L0 Foundation | Prince | GPT-6.2 Sol (Kiro) | Claude Opus 5.5 / Vraj | TASKS L0 |
| L1 Vision & prediction | Prince | GPT-6.2 Sol (Kiro) | Claude Opus 5.5 / Vraj | TASKS L1 |
| L2 Sound & licensed samples | Vraj | Claude Opus 5.5 (Kiro) | GPT-6.2 Sol / Prince | TASKS L2 |
| L3 Studio, persistence & export | Prince | Claude Opus 5.5 (Kiro) | GPT-6.2 Sol / Vraj | TASKS L3 |
| L4 Voice | Prince | GPT-6.2 Sol (Kiro) | Claude Opus 5.5 / Vraj | TASKS L4 |
| L5 Optional lyrics server | Prince | Claude Opus 5.5 (Kiro) | GPT-6.2 Sol / Vraj | TASKS L5 |
| L6 UI | Vraj | Claude Opus 5.5 (Kiro) | GPT-6.2 Sol / Prince | TASKS L6 |
| L7 Bench & report | Vraj; Prince backup | GPT-6.2 Sol (Kiro) | Claude Opus 5.5 / Prince | TASKS L7 |

Model labels reflect the two models the team said are available in Kiro; no model access, quotas, settings or external account privileges were independently checked. The preference is a starting hypothesis, not proof of superiority. Prince may use ChatGPT Plus for architecture/research, difficult debugging, independent review or document synthesis, using the strongest available suitable reasoning model. It only reviews code if supplied exact diff/test evidence or connected repository access; never claim ChatGPT ran local tests just from chat. Either model can substitute when the assigned one is unavailable; record actual model, retain opposite-family review where feasible, and distinguish AI assistance from human review. Do not buy/add credits or switch providers automatically.

**Prince:** technical lead, contract and merge owner. The high-risk logic and integration lanes stay with the stronger coding teammate. He records the required fixtures and real calibration on his target hardware, controls flags, resolves scope and blockers, checks all PRs, and does final acceptance. 
**Vraj:** module engineer and benchmark/documentation owner. Sound uses exact instrument/rack/sample contracts; UI uses DESIGN and mapped cases; bench follows the method and does not block product development. He uses the [session prompts](AGENT_PLAYBOOK.md) rather than designing prompts. He independently reviews Prince's work with the opposite model, verifies evidence, reports defects and asks Prince when unclear. Both humans must be able to explain what the agent changed before declaring a result verified. For Vraj, the minimum human check is to identify files changed, run/supervise the stated verification and explain observed vs expected behavior; ask Prince for help if unclear. Do not treat a green AI summary as proof.

## Work in parallel, release in sequence

- All implementation starts only after L0 passes and Prince freezes contracts. While waiting on Day 1–2, Vraj can prepare files/check equipment, learn the review workflow and inspect documentation, but cannot implement another lane. Prince may invite Vraj into the actual repository only after confirming account identity and permissions; do not invent a GitHub handle.
- Use the existing branches in TASKS. One active writer per lane branch; each human works in their own clone/worktree. Switch only after committed/safely preserved work, record exact branch and base SHA. Review another lane read-only via a separate checkout or diff. Never both agents edit the same files, even from separate machines. Cross-lane needs are issues, not edits; shared changes go through Prince.
- Modules can be built against L0 contracts/stubs independently. Dependency arrows: L0 → L1/L2/L3/L4/L5/L6/L7; L1 + L2 + L3 + L6 → Day 10 / Day 16 playable integration; L4 + L3 + L6 → voice workflows; optional L5 → L4 client / L6 lyrics; L7 can scaffold against stubs and actual measurements wait for integrated playable build.
- Verified slice → next **dependent** slice. A slice is the smallest specific implementation/test handoff, not a new PR gate. Never start a dependent slice while predecessor evidence is missing/failing. Independent slices in a different owned lane may proceed with explicit authorization and documented dependencies (for example UI shell against stubs). No fictitious "verified" state.
- For each slice, first check exact predecessor evidence and approved frozen revision. Author runs relevant targeted tests, checks manual behavior when applicable, then saves tested handoff. Opposite model independently examines the actual diff/tests and missing evidence; the other human checks the review, raises issues, requests changes or records verified readiness. The human reviewer may run targeted checks on an isolated checkout; do not claim a review ran commands it didn't run. On Prince-authored slices Vraj performs this independent check (Prince cannot self-approve); on Vraj-authored ones Prince does it. If a reviewer lacks expertise, bring the actual evidence to Prince/ChatGPT and leave unconfirmed work blocked.
- Only open a merge-ready PR when all applicable TASKS stage clauses and AGENTS rule 7 pass, including L6 E2E where applicable. Earlier slice handoffs/commits or draft PRs are not passing lane gates. Each instrument's L1/L2 staged PR stays separate as TASKS requires; merge only after the applicable checks for its stage; full L2/L6 completion requires actual all-instrument coverage. A staged integration is not a final lane or release claim. If a full L3/L6 lane gate is still open on Day 10/16, Prince may construct an isolated, non-deployable integration checkout from exact reviewed slice SHAs to reproduce/test interactions; do not merge an incomplete PR into main, count the test as a verified main checkpoint, or publish it. Record which SHAs were combined; repeat on actual integrated main before claiming the checkpoint. This is a proposed execution aid, not an exception to any existing gate.
- Prince alone performs merge after independent review. Inspect latest main and resolve safe same-lane conflicts; retest affected changes if base/artifact/config changed. For required gates on merged candidate use actual integration evidence. No automatic merge, deploy, push of credentials, self-approval, or auto-close before verified revision; preserve actual GitHub rules and approvals.

## Daily 60-minute session (each person)

| Minutes | Work |
|---|---|
| 00–05 | Read previous handoff, confirm scope/dependency, branch/SHA, choose one slice. |
| 05–35 | Agent implements only selected slice (or actual manual hardware task); human inspects changes; stop if blocked. |
| 35–55 | Targeted tests, independent review of counterpart's earlier slice, fix/review if time permits; budget includes handoff coordination. |
| 55–60 | Capture actual result, evidence, next task, blocker; update actual issue/PR, send structured handoff. |

On checkpoints use the entire implementation allocation for integration and real tests as needed. Review a counterpart's prior ready slice early enough to unblock it; review may consume the next day if necessary. For larger changes or long tests, continue that slice next day rather than extending the daily hour; reschedule by shifting remaining work, not by compressing checks. No extra meetings outside the budget assumed. Keep only one active atomic slice per person at a time; start another only if its predecessor has actually been independently verified and time remains. Continue an unfinished slice until verified; never assume multiple groups fit. 
No separate issue tracker: [STATUS](../STATUS.md), real GitHub issue/PR and [HANDOFF](../HANDOFF.md) capture live state.

## Capacity policy

The original target is aggressive at 60 person-hours. [SPRINT_30D](SPRINT_30D.md) is a day-by-day target, not an estimate of completion or an instruction to rush. Day 4 calibration/fixtures, day 10 playable three and day 16 six instruments are especially risky. Prince checks remaining required work vs remaining daily hours on Days 4, 10, 16 and 22; record revised forecast in STATUS and actual blocker issue. 
L5 is optional and is not given a guaranteed session; begin only when Prince judges required work safe and L4 interface requirements are documented. If full scope slips, use PLAN's exact cut order, only by Prince's recorded approval: lyrics → plain snap-to-note fallback instead of TD-PSOLA → beatbox → video. Until approved, optional work is pending, not silently removed; preserve existing conditional/fallback behavior and update affected specs/controls through existing change process. Prediction, all six instruments, core studio, hum/voice baseline, exports as required, recovery, test gates never cut to meet a date. If Day 30 is incomplete, give a verified partial demonstration, list blockers, and schedule further sessions rather than sign off.
