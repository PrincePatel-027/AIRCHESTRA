# Airchestra — Development status

**Maintainer:** Prince (L0 / technical lead)  
**Snapshot:** 2026-12-26 23:34 IST — L0 merged via [PR #1](https://github.com/PrincePatel-027/AIRCHESTRA/pull/1); merge commit `4a7f6ef` is the contract freeze

**Day 1:** 2026-12-25 — Prince and Vraj

**Source baseline:** repository `main` at `4a7f6ef` (L0 merge commit, contract freeze). Vraj's [Day 2 review](https://github.com/PrincePatel-027/AIRCHESTRA/pull/1#issuecomment-8095526531) records `verdict: pass` at `eb444af`; the S1–S4 findings from that review were fixed in `ecbe667`. Prince's [T-L0-04 Brave check](https://github.com/PrincePatel-027/AIRCHESTRA/pull/1#issuecomment-8073634879) passed at `eb444af`; Chrome and the second-prompt refusal check remain open.

**Branch protection:** `main` is protected — changes land only through a pull request with the required status check passing. Open lane PRs now target `main`: [#2](https://github.com/PrincePatel-027/AIRCHESTRA/pull/2) (L1), [#3](https://github.com/PrincePatel-027/AIRCHESTRA/pull/3) (L2), [#4](https://github.com/PrincePatel-027/AIRCHESTRA/pull/4) (L7).

This page answers "where are we now?" It is a navigation snapshot, not a second backlog or a new release gate. The maintainer updates it after each accepted handoff or integration checkpoint. Agents report changes through their issue and PR; they do not independently edit this shared page.

## Authority and workflow

| Question | Authoritative location |
|---|---|
| What is in scope, what is the cut order, when are checkpoints? | [PLAN.md](PLAN.md) |
| Who owns a path; what constitutes a completed lane? | [TASKS.md](TASKS.md) |
| How should modules communicate? | [CONTRACTS.md](CONTRACTS.md), [INSTRUMENTS.md](INSTRUMENTS.md) |
| What is specified or measured? | [TECH_SPEC.md](TECH_SPEC.md), especially §12 and §18 |
| What did we decide, and why? | [DECISIONS.md](DECISIONS.md) |
| What work or bug is currently open? | GitHub Issues once initialized; real issue numbers, comments and linked PRs |
| What does the next agent need? | [README](../README.md), assigned lane brief, [HANDOFF.md](HANDOFF.md), linked issue/PR |
| What does the UI look and behave like? | [DESIGN](design/DESIGN.md), [tokens.css](design/tokens.css), [silent mockup](design/mockup-studio.html); contract/PRD authority unchanged |
| What actually happened and who contributed? | [devlog.md](report/devlog.md), Git and PR evidence |
| What changed for a release? | [CHANGELOG.md](../CHANGELOG.md) |
| Which requirements and case evidence? | [TRACEABILITY](quality/TRACEABILITY.md), [TEST_MATRIX](quality/TEST_MATRIX.md), [TEST_PLAN](quality/TEST_PLAN.md); TASKS remains gate authority |
| Who works today and how? | [TEAM](execution/TEAM.md), [SPRINT_30D](execution/SPRINT_30D.md), [AGENT_PLAYBOOK](execution/AGENT_PLAYBOOK.md); target schedule, no live progress |
| Security and release review? | [SECURITY](quality/SECURITY.md), [RELEASE](quality/RELEASE.md), [ACCEPTANCE](quality/ACCEPTANCE.md); candidate procedures awaiting review |

No instructions, values, scope or acceptance criteria are redefined in this file.

## Current lane state

"Not started" means no implementation evidence is present in this package. It does not assert that no work exists outside the package. Replace these states after checking the actual repository.

| Lane | Existing branch name | State | Next action / dependency |
|---|---|---|---|
| L0 | `l0-foundation` | Merged via [PR #1](https://github.com/PrincePatel-027/AIRCHESTRA/pull/1) on 2026-12-26 23:34 IST; merge commit `4a7f6ef` = contract freeze. Vraj Day 2 verdict pass at `eb444af`; S1–S4 fixed in `ecbe667`; Brave T-L0-04 passed at `eb444af` | Contracts frozen: changes only via the contract-change procedure. Chrome and second-prompt refusal evidence still open |
| L1 | `l1-vision` | PR open: [#2](https://github.com/PrincePatel-027/AIRCHESTRA/pull/2) → `main` | Review and merge; day-4 spike |
| L2 | `l2-sound` | PR open: [#3](https://github.com/PrincePatel-027/AIRCHESTRA/pull/3) → `main` | Review and merge; follow SAMPLES and INSTRUMENTS |
| L3 | `l3-studio` | Waiting | L0 frozen; implement against rack/typed contracts |
| L4 | `l4-voice` | Waiting | L0 frozen; day-4 voice fixtures collected by Prince |
| L5 | `l5-server` | Waiting / optional | L0 frozen; optional work follows PLAN cut order |
| L6 | `l6-ui` | Waiting | L0 frozen; design documents approved before visual implementation |
| L7 | `l7-bench` | PR open: [#4](https://github.com/PrincePatel-027/AIRCHESTRA/pull/4) → `main` | Review and merge; no L7 work is on the L1–L6 critical path |

Next integration milestone: merge of the open lane PRs #2, #3 and #4 into frozen `main`. Prince owns L0/L1/L3/L4/L5; Vraj owns L2/L6/L7 with Prince backup on L7. Day 1 began on 2026-12-25 with Prince and Vraj under the 30-day schedule, one hour/day each. Follow the authoritative checkpoint table in [TASKS.md](TASKS.md#integration-checkpoints-prince), not relative deadlines entered here.

## Issue and PR operating procedure

The issue is the record of the problem or requested work. A PR is a proposed change. A commit is evidence of a change, not evidence that a requirement passed.

### Identifiers and labels

- Matrix case IDs are references for evidence, not issue identifiers. Use the repository's real issue number, `#123` (example only), as the work-item identifier. Prefix titles with `[L1]` when known. For tasks refer to the existing task coordinate, e.g. `L1.4`; for requirements use original PRD identifiers such as `US-2`; for changes cite the actual decision heading (e.g. CR1). Do not renumber or mint parallel BUG/FEAT identifiers.
- Maintainer creates these labels once in GitHub: `type:bug`, `type:feature`, `type:task`, `type:contract-change`, `type:docs`, `type:security`; `lane:L0` through `lane:L7`, `lane:cross-lane`; `priority:P0` through `priority:P3`; `severity:S1` through `severity:S4`; `status:reported`, `status:triaged`, `status:in-progress`, `status:blocked`, `status:review`, `status:verified`. Create labels first or apply manually; forms only request initial type/status labels.
- Assign one accountable lane and one human or verified collaborator where possible. Prince owns triage and cross-lane coordination. Do not invent agent GitHub identities or assign outside collaborators without permission.
- Priority is scheduling urgency: P0 blocks a critical checkpoint or requires immediate maintainer action; P1 required in the active milestone; P2 planned but not blocking; P3 backlog. This taxonomy is distinct from the documentation upgrade's "Priority 1."
- Severity is impact: S1 critical (data loss, unauthorized exposure, studio unusable); S2 major (required feature fails, no practical fallback); S3 moderate (limited impact or workaround); S4 minor (visual/copy/usability defect). Feature requests do not need severity. The maintainer confirms both classifications.

### Lifecycle

| State | Entry and exit rules | Actor |
|---|---|---|
| Reported | File a minimal reproducible bug or structured request; deduplicate | Reporter / agent |
| Triaged | Identify requirement/task, severity/priority, lane, reproducibility, and next step | Prince |
| In progress | Work on existing lane branch and link the issue; keep progress in one issue thread | Lane assignee |
| Blocked | Name blocker, owning lane, dependent issue and requested action; no unauthorized workaround | Lane assignee, Prince coordinates |
| Review | PR available; include changed files, task gates, tests and limitations | Lane assignee |
| Verified | Evidence from the merged/integrated revision, or clearly named verification plan accepted and executed; check regression and expected behaviour | Prince / designated reviewer |
| Closed | Close only after verification and link evidence. A duplicate, declined or invalid request may instead close with an explicit reason and reference, never as "fixed." | Prince |

Use `Refs #<actual-number>` in PRs and commits until verification. Do not use GitHub auto-closing keywords if the issue still needs post-merge verification. Reopen a verified/closed bug if it recurs, with the new revision and evidence. Keep exactly one current status label on open issues.

For a bug outside your lane: file or comment on an issue with reproduction, evidence and owning lane; notify Prince; continue only independent work. Never alter another lane's files to hide the failure. If an issue involves a frozen contract or capability change, request a decision per [AGENTS.md](../AGENTS.md); Prince records it in DECISIONS before the owner makes the change.

### First GitHub setup (Prince)

- [ ] Confirm repository and base branch `main`; create lane branches as stated in TASKS L0.7.
- [ ] Confirm GitHub owner and collaborator permissions; verify [CODEOWNERS](../.github/CODEOWNERS) resolves to the correct review account. It uses the known Prince account provisionally; do not add unverified agent accounts.
- [ ] Make the issue forms and PR template available on the default branch; check the issue chooser and open a draft PR to inspect the template.
- [ ] Create the labels above; if issue forms do not enforce required fields (including on private repositories), enforce them at manual triage.
- [ ] Configure repository rules requiring the approved review/CI workflow where available. CODEOWNERS requests review; it does not grant access or by itself prohibit edits. Configure an appropriate maintainer review path for Prince-authored changes: Vraj independently reviews with the opposite model; actual permissions/repository rules must be verified. Prince reviews and merges Vraj-authored PRs; never assume a self-approval is possible.
- [ ] Create initial issues for approved L0 tasks, blockers and subsequently each lane's approved work; record real links below.
- [ ] Establish the first verified repository revision, branch permissions and local build/test evidence. Do not label a lane complete merely because its documentation is finished.

Reference: [GitHub issue forms](https://docs.github.com/en/communities/using-templates-to-encourage-useful-issues-and-pull-requests/syntax-for-issue-forms) and [GitHub code owners](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/about-code-owners).

## Open work / blocker index

No live GitHub issues or PRs were created during this documentation upgrade. The following are **pre-repository audit findings**, not confirmed runtime defects and not assigned issue IDs. When the repo exists, create issues for the applicable findings and replace this list with links and current blocker summaries. The details remain in the linked specification; Proposed Round 1 fixes are written into this candidate baseline; Prince reviews/adopts them before freeze. SPECIFIED means a documentation contradiction is addressed, not that a runtime bug is fixed. See [Round 1 review](review/priority0-round1-review.md) and [DECISIONS](DECISIONS.md#priority-0-round-1-consistency-decisions-2026-12-24).

| Audit reference | Finding | Owner to consult | State / next decision |
|---|---|---|---|
| DOC-A | README, individual lane briefs, design spec/tokens/mockup | Prince + L6 | PROVIDED / Round 2 candidate; review mockup/design and pending R2-01 before relevant L3/L6 work |
| DOC-B | US-18 heading/traceability; sample and storage fallback | Prince + L2/L3/L6 | SPECIFIED / recovery contracts, PRD and TASKS gates; implementation and verification pending |
| DOC-C | Explicit keyboard-only startup and independent device requests | Prince + L0/L6 | SPECIFIED / StartMode; real and mocked browser checks pending |
| DOC-D | Scope of optional vocal-audio and transcript transfer | Prince + L4/L5/L6 | SPECIFIED / align copy, demo metadata and consent; endpoint/network tests pending |
| DOC-E | Mandatory six instruments vs staged enablement and release readiness | Prince + L1/L2/L6 | SPECIFIED / PLAN staging and final gate clarified; readiness evidence pending |
| DOC-F | Preview CI deployment depends on integrated smoke test | Prince + L0/L6 | SPECIFIED / embedded workflow and gate; live GitHub/Cloudflare validation pending |
| DOC-G | Early/late onset pairing, independent prediction conditions and continuous control | Prince + L1/L7 | SPECIFIED / method in TECH_SPEC and FIXTURES; formal L7 method and real recordings pending |
| DOC-H | Unsupported universal latency/novelty claims; unverified assumptions and literature | Prince + L1/L7 | QUALIFIED / broad claim removed; verify TECH_SPEC §18 and research before report |
| DOC-I | Formal traceability, test matrix, security, release and acceptance docs | Prince | PROVIDED / Priority 2 candidate; execution, review and all application evidence pending |
| DOC-J | Historically delegated review findings | Prince | MAPPED / disposition in Round 1 DECISIONS; design, report, implementation and validation remain open where indicated |

The contract-change procedure conflict noted in the audit is resolved at the documentation level: only Prince edits frozen contracts after approving a request; see AGENTS and CONTRACTS. Round 1 changes specifications and gates only; no application implementation or test results are claimed. DOC-A artifacts are now provided in Round 2; [Round 2 review](review/priority0-round2-review.md) records checks and limitations. Prince reviews both candidate rounds before L0 freeze; R2-01 project rename requires a decision before affected work. DOC-I artifacts are supplied in [Priority 2 review](review/priority2-review.md); R3-01 partial traces, R3-02 security proposals, and R3-03 release/sign-off process await Prince review. Next step: approve candidate baseline/resolve relevant blockers, verify actual repo then initialize and test L0. Formal latency-method/report and measurements remain L7 work (Vraj; Prince backup). Two-person assignments and the 30-day target are provided in [TEAM](execution/TEAM.md). R4-01 is a proposed execution baseline; no live branch or task has advanced. No code or application test result is claimed.

## Checkpoint update template (maintainer)

- Snapshot date/time and base SHA: 
- Last accepted PR / checkpoint: 
- Active lanes and real issue links: 
- Blocking issues and next owner: 
- Verified gates (command, outcome, evidence and tested SHA): 
- Unverified/stubbed items: 
- Next action / due milestone (link PLAN): 

Do not report tests as passed without evidence. When a claim is not checked, mark it UNVERIFIED; when no code exists, mark it NOT RUN.
