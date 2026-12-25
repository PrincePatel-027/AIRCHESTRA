# Airchestra — Copy-paste prompts for Prince and Vraj

Use one prompt per session in Kiro; choose the model specified in the [daily schedule](SPRINT_30D.md). A session is a task execution/review, not authorization to rewrite the product. No need to attach the ZIP on each turn once the actual repository contains the documentation. Make sure the tool has the repo open, correct access and approved branch. These prompts do not depend on Kiro auto-loading any special file, or on a specific AI agent feature. If using Codex or direct Claude Code, still verify the project instructions are loaded.

## Vraj — start of daily session

Copy exactly; replace only DAY with today's intended schedule number (e.g. 03). Choose the model from the Vraj column. If yesterday isn't verified, tell the tool the prior slice is still open; the agent decides no new scope.

```text
I am Vraj, working on Airchestra. Run my Day DAY session using docs/execution/SPRINT_30D.md and docs/execution/TEAM.md. I have only 60 minutes including testing and handoff. Read AGENTS.md, AIRCHESTRA_CONTEXT.txt, README.md, STATUS, HANDOFF, the assigned lane brief, TASKS, CONTRACTS, INSTRUMENTS, relevant TECH_SPEC and applicable quality test cases. Read the actual prior issue/PR/evidence and inspect the branch, base SHA and worktree. Do not ask me to reinvent the specification; explain in plain language what I am checking. If the previous dependent slice is not verified, continue its verification or fix; if blocked, identify the exact blocker and ask Prince, then suggest only independent assigned work. Do not edit anything if scope/paths/dependencies are unclear.

State the single next atomic slice, allowed files, expected results, case IDs and how I can verify them. Wait for my confirmation before editing. Implement only that slice within the assigned lane. Do not touch contracts, other modules or shared docs. Use approved samples/fixtures and no secrets. Test with actual commands, report PASS/FAIL/NOT RUN/SKIP/N/A with reason and exact tested revision; do not claim stubbed or mocked evidence is real-device evidence. Explain changes and any errors in simple words. Stop at the session boundary or if a gate fails. Do not automatically push, merge, deploy, close issues, make scope changes, or approve your own work. Prepare the HANDOFF.md message to send to Prince and the exact next review action. If there is no real repo, stop and report NOT AVAILABLE; do not create or invent one.
```

## Prince — start of daily session

```text
I am Prince, Airchestra maintainer. Run my Day DAY session from docs/execution/SPRINT_30D.md and docs/execution/TEAM.md within 60 minutes inclusive of review/testing. Start with AGENTS.md, AIRCHESTRA_CONTEXT.txt, README, STATUS, HANDOFF, DECISIONS, assigned lane brief, PLAN, TASKS, CONTRACTS, INSTRUMENTS, relevant TECH_SPEC and quality cases. Check actual branch, base SHA, worktree and prior evidence, including Vraj's counterpart handoff where relevant. Confirm the approved baseline, predecessor and permitted paths. If prior dependent work is unverified, work on that gate or an authorized independent slice; never relax constraints. State exact next slice and expected evidence; wait for my approval to edit. Implement narrowly, preserve frozen contract and ownership, run actual targeted checks and required gates at the applicable PR boundary. Record case IDs, observed results and exact revision. Any cross-lane change, scope cut or flag enablement requires my explicit decision and evidence; do not infer it. Prepare handoff and opposite-family review request. No invented measurements, approvals, pushes, automatic merges or deploys.
```

## Independent reviewer (both humans)

Use the opposite named model of the author, and open the actual diff in a read-only checkout or supply the exact diff/results and SHA in chat. Replace AUTHOR and actual reference. If the author's model changed, prefer the other provider. Review only, do not write to the submitted branch.

```text
Act as the independent Airchestra reviewer for AUTHOR's actual slice [issue/PR/branch/SHA]. Read AGENTS.md, docs/execution/TEAM.md, docs/TASKS.md for the lane, CONTRACTS, INSTRUMENTS, relevant TECH_SPEC, TRACEABILITY and TEST_MATRIX. Inspect the actual diff, tests, allowed paths, predecessor evidence and handoff. Check correctness, missing cases, integration risks, boundary/clock/privacy violations and whether tests genuinely prove the required outcome. Review only: do not edit, commit, merge or approve. Use actual command results only; if no local execution or hardware, label it NOT RUN. Return (1) BLOCK / READY FOR HUMAN REVIEW / NEEDS EVIDENCE, (2) prioritized findings with file/line or actual source, expected vs actual and suggested regression case IDs, (3) commands/evidence observed and limitations, (4) exact next step. Do not equate AI recommendation with human sign-off. Do not invent issues, measurements or results. If actual diff or tested SHA is missing, request it and return NEEDS EVIDENCE.
```

## Bug or blocked task

```text
Stop feature implementation. Read docs/TROUBLESHOOTING.md and docs/STATUS.md. Reproduce the observed issue safely on the actual revision. Check the specified behavior and identify owning lane without editing another one. Search existing relevant issues first. Prepare one sanitized issue report: actual revision/environment, reproducible steps, expected versus observed, evidence, PRD/task/case IDs, severity/priority recommendation, owning lane, dependent work and a regression test plan. If evidence is unavailable say so. Report privately to Prince if sensitive. Do not weaken tests, rewrite contracts, silently bypass bugs or mark fixed. Wait for the respective owner and re-verify before dependent work resumes.
```

## Checkpoint / final acceptance (Prince leads; Vraj assists)

```text
Review the actual checkpoint from PLAN §5 and TASKS integration checkpoint, with current SHA and real PR/issue evidence. Use docs/quality/TEST_PLAN.md, TEST_MATRIX.md, TRACEABILITY.md, SECURITY.md, RELEASE.md and ACCEPTANCE.md. Inspect required gates, staged instrument flags and approved optional scope. Separate real device/audio/browser evidence from tests/stubs, and planning from results. At Day 4 verify real calibration and fixtures; Day 10 test all three strike instruments; Day 16 individually verify guitar, sitar and theremin before enabling, then regression the initial three; Day 22 test complete retained flow and actual failures; Days 23–26 record independent matched conditions under verified method; Day 30 sign off only if required criteria pass. Never manufacture evidence, skip required features, disclose private content or deploy to unapproved audience. Return checkpoint ready/blocked with exact evidence, remaining issues, accountable owner and revised forecast; Prince and actual independent human reviewer make the decision.
```

## Handoff (both)

Use the existing [HANDOFF](../HANDOFF.md) template, with actual model, human contribution, current slice, predecessor evidence, next independent/dependent task and review recommendation. Send the same structured report in the actual issue/PR or to Prince if no tracker. The daily schedule is not live status and must not be checked off by the agent on its own. A prompt is not permission to bypass TASKS or AGENTS.
