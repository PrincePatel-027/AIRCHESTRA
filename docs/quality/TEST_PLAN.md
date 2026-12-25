# Airchestra — Verification and test plan

**Candidate QA plan, 2026-12-24.** Prince owns shared QA governance, review and final sign-off. Lane owners from [TASKS](../TASKS.md) implement and run applicable tests in their allowed paths. No application source, environment, committed fixtures, test execution or release exists in this archive. All planned application checks are **NOT RUN**.

## 1. Authority and scope

The purpose is reproducible verification, not a new backlog. [PLAN](../PLAN.md) owns scope, cut order and checkpoints; [PRD](../PRD.md) owns user outcomes; [CONTRACTS](../CONTRACTS.md) and [INSTRUMENTS](../INSTRUMENTS.md) own APIs, timing domains, note mappings and geometry; [TECH_SPEC](../TECH_SPEC.md) owns parameter values, environment, CI and test methods. Existing TASKS done-when clauses and AGENTS rule 7 are the only lane PR gates. [TRACEABILITY](TRACEABILITY.md) maps criteria to verification. [TEST_MATRIX](TEST_MATRIX.md) enumerates planned cases. New proposals are marked **P** and require Prince approval and, when needed, a recorded contract/gate change. [SECURITY](SECURITY.md) addresses threat controls; [RELEASE](RELEASE.md) and [ACCEPTANCE](ACCEPTANCE.md) guide sign-off without changing the lane gates.

- **G:** existing gate/checkpoint evidence, not a newly invented check. Timing/acceptance authority always remains source.
- **S:** already listed technical test/specification in TECH_SPEC or TASKS implementation detail; useful evidence, not an independent additional PR gate.
- **E:** proposed supporting verification of an existing user outcome that the current gate only partially demonstrates. Evidence recommended for final acceptance; if formal lane gate is needed, submit a request. 
- **D:** diagnostic/reporting or ungated edge case; record measurements, uncertainty and failures; not an invented performance threshold.
- **P:** proposed new hardening/procedure for review. Do not treat it as approved or as an extra PR gate.
- Optional feature cases remain conditional. Never mark an optional case N/A merely to hide a failure: cite an approved PLAN cut or explicitly unclaimed live service. Core no-key operation is required.

No synthetic fixture, stub, DOM mockup, timer estimate, or CI fake camera can prove audible timing, real device permission prompts or live acoustic quality. Separate tests (software correctness), integrations (interfaces), manual/capability evidence, direct benchmark (research), and UAT (human sign-off). The design preview has no audio/media, storage or backend and is expressly excluded from application QA.

## 2. Environments and test data

| Environment | Purpose | Record in evidence |
|---|---|---|
| Lane unit run | Vitest with lane-local mocks and pure logic; asset/format checks where specified | SHA, branch, OS, Node and package lock, exact command, test names, failures/skips |
| Browser automation | Playwright Chromium config and webServer from TECH_SPEC §14.5, L6 PR and integrated main smoke only | browser/runtime version, granted/fake/stubbed media, URL/build config, report path |
| Physical desktop | Prince's actual laptop; Chrome and Brave; real webcam/mic if available, wired output for timing, no devices for fallback | OS/hardware, browser and Shields state, camera actual rate/time source, mic/output, device outcomes, lighting, key/scale, instrument, model delegate, exact SHA |
| Optional Worker local | L5 `wrangler dev`, mock upstream for deterministic negative/size/rate tests; demo without key | Worker revision, config mode, sanitized route status, no secrets/content |
| Configured live Worker | Only with Prince's authorization, approved non-private input and provider review; no keys in browser/client | Worker revision, live/demo status, controlled origin, sanitized response/status; see SECURITY |
| Main preview | The successful integrated smoke build uploaded by CI | main SHA, run and smoke step, deployment ID/URL, tested build identity, configuration, post-deploy check |
| Benchmark | External recording and matched runs as TECH_SPEC §14.4/FIXTURES §6 instruct | run/mode/reference metadata, raw hash in authorized storage, pairing results and exclusions, conditions and analysis revision |

Data policy: [FIXTURES](../FIXTURES.md) and [SAMPLES](../SAMPLES.md) own recording, names, formats, labels, limits and licences. L1 and L4 use their own committed approved fixtures; other lanes use their own deterministic generated test inputs/stubs rather than importing other lanes' fixtures. L7 external recordings need consent and metadata; benchmark timing rows only in shared report, raw media authorized and private. Use approved self-recorded or licensed samples; no protected tracks fetched for tests. Do not invent fixtures, expected labels, timing values, generated software results or use private user content for automated testing. No participant/media, project names, transcript, tokens or headers with secrets in public PR artifacts/logs. Test local storage with a blank browser profile dedicated to QA; do not clear actual user projects.

## 3. Execution workflow

1. Inspect actual issue, branch/base SHA, worktree and assigned lane. Read AGENTS, lane brief, relevant source, matrix and privacy rules. Before changing a test, determine intended outcome; never edit the contract/threshold to force a pass.
2. Select matrix cases by task coordinate and traceability rows. Select dependencies by typed contract boundary. For an outside-lane failure, record actual blocker in the owning GitHub issue per [STATUS](../STATUS.md); notify Prince; continue independent work only. Cases are stable *test reference IDs*, not GitHub tickets or additional backlog.
3. Implement tests next to lane logic per AGENTS. Use reproducible inputs, deterministic mocks and explicit assertions. For each negative scenario, assert unaffected independent feature and no unintended mutation/leak. Separate tests that fail preconditions from failures of the behavior under test.
4. Before a lane PR run `npm run build` and `npm test` once each as AGENTS rule 7 specifies; both must pass for ordinary implementation PR acceptance. L6 also runs its existing `npm run test:e2e`. Do not rerun a command blindly or hide failures external to the lane. If the environment/scaffold is absent, record NOT RUN and reason; do not claim acceptance. A later fix/revision gets a new evidence row. L5 server typecheck and runtime check are defined in TECH_SPEC/TASKS.
5. Run required manual and fixture checks at their respective checkpoint, with actual devices/configuration. The day-4 spike provides measured constants only via Prince. Do not run final checks against a stub or a candidate build with unknown enabled instruments and call it complete.
6. Record evidence in actual issue/PR template and handoff. Prince reviews scope and tests, merges according to current rules, and verifies relevant merged revision before closing the issue. L7/Prince maintain [devlog](../report/devlog.md) from real history.
7. Run integrated main smoke as defined in TECH_SPEC §16. Missing smoke suite before L6 permits build/unit checks but no preview; L6 PR must not pass a missing suite. On a successful main push only, deploy same smoke-tested dist; do not separately rebuild a different config. Final acceptance requires full required scope and evidence separately.
8. Measure research after integrated checks, before submission; no claim that predicted/log times are actual heard onsets. If improvement is not demonstrated, retain prediction and report the real result with limitations (PLAN §5).

## 4. Regression and defect loop

- Search existing issues; reference actual issue number, case ID, PRD story, TASKS coordinate, expected and actual, environment, exact revision, minimal reproducible instructions and sanitized evidence. Do not mint a parallel BUG/TASK ID. Use STATUS label scheme and severity/priority.
- For a fix, add or refine a reproducible regression test on the owning lane (or explain why manual reproduction is required). Show the pre-fix failure if available and post-fix checks on the relevant revision. Avoid weakening assertions, disabling features or cross-lane imports to bypass a failure.
- If dependency or contract revision changes, rerun affected cases on the new revision, including integration where necessary; record stale evidence rather than carrying a pass blindly. Work with Prince to schedule dependent lanes. Performance cases are comparable only with matched settings, fixtures and analysis.
- Date all records; preserve failure history and replacement evidence. Restrict screenshots/raw artifacts if they contain participant/device information. Follow [SECURITY](SECURITY.md#incident-and-vulnerability-response) for private reporting of security findings before sanitized public tracking.

## 5. Evidence statuses and reporting

| Status | Meaning |
|---|---|
| PASS | Executed with the stated preconditions and expected outcomes satisfied for a named revision/configuration. |
| FAIL | Executed and observed mismatch. Link actual issue and evidence; no closure before verification. |
| SKIP | A scheduled case was deliberately not executed; reason and scope/effect explicit. Required gate cannot be declared passed on a skipped case; existing fallback procedure in TECH_SPEC §14.2 applies only to its stated Basic Pitch case. |
| NOT RUN | No execution, e.g. code/scaffold/hardware or supported environment unavailable. |
| BLOCKED | Case cannot execute because an actual prerequisite or dependency is missing; if no execution, test result remains NOT RUN, work tracked as blocked in issue. |
| N/A | Case genuinely not applicable (approved cut/unsupported optional live mode with documented reason); not an excuse to ignore a required six-instrument result. |
| UNVERIFIED / NOT MEASURED | Claim or measurement lacks evidence; no numeric zero, fake result, or sign-off. Use NOT MEASURED for unavailable acoustic measurement (not a failed synthetic test). |

Run summary counts PASS/FAIL/SKIP/NOT RUN/N/A over the chosen case instances, with configurations defined; do not count a case more than once in the same configuration or mix runs of different SHAs. Show unresolved required gates separately; “100% of run tests passed” is not completion if required ones were not run. No target percentage of coverage has been established here. Report planned vs verified separately.

Copy this evidence fragment into the existing PR/issue/handoff; it is not a second tracker:

```text
Case ID / actual issue / PRD row / TASKS coordinate:
Revision (base/head or tested main SHA) / decision versions:
Scope (gate/spec/supporting/diagnostic/proposal; applicable condition):
Environment and inputs (browser/device/config; fixture/hash/provenance):
Steps or command / expected result / actual result:
Status PASS | FAIL | SKIP | NOT RUN | N/A; limitation or blocking issue:
Evidence path/run link (sanitized; private access if required):
Tester (human/AI role), time and reviewer (if actual):
Regression on integrated revision and next action:
```

## 6. Entry/exit by checkpoint

Use [TASKS integration checkpoints](../TASKS.md#integration-checkpoints-prince) and PLAN §5 for dates and scope. QA exit record is a synthesis of those gates, not a separate gate. L0 before lane work, L1 first tracker/fixture and measured spike, day-10 end-to-end three, day-16 independent candidate integration, days 17–22 required plus retained optional, day 23–26 direct benchmark, days 27–30 final report/demo/signoff. [ACCEPTANCE](ACCEPTANCE.md) carries the reusable evidence record and decision. If the deadline expires with a required item unverified, show incomplete state instead of declaring completion.
