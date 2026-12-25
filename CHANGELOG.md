# Changelog

Significant documentation and software changes to Airchestra; candidate entries under Unreleased require maintainer review. Maintainer: Prince (L0). This is a concise release-facing history, not a bug tracker, a task list, or the granular development journal. See [STATUS](docs/STATUS.md) for active work and [devlog](docs/report/devlog.md) for individual merged changes.

## Unreleased

### Documentation / project operations — 2026-12-24

- Existing context package rebranded to Airchestra; the current package retains that baseline and technical specifications.
- Added the status and issue lifecycle convention, session handoff, troubleshooting guide and development contribution log.
- Added GitHub issue forms for bug reports and feature requests, a PR template and provisional code-owner routing.
- Linked the operating procedure to AGENTS, TASKS, context and the technical specification. Clarified that agents request changes to frozen contracts, and Prince is their editing/approval owner.
- Repaired an inherited broken relative link and reconciled report-method authorship/devlog wording; recorded open documentation blockers, review scope and validation limitations: see [Priority 1 review](docs/review/priority1-review.md).

### Documentation / Priority 0 Round 1 — 2026-12-24 (candidate)

- Reconciled explicit no-device startup, independent device permissions, optional lyrics transfer/demo labels, project-storage status and sample retry behaviour.
- Clarified required final six-instrument scope versus provisional enablement. Gated main preview deployment on successful integrated smoke of the deployed build.
- Added acceptance criteria for sample failure, storage and actual persistence, startup and privacy-related fallback, and clarified external latency measurements (independently observed on/off, signed and absolute errors, continuous-control distinction).
- Qualified unverified claims; reconciled the decision/supporting documents and added [Round 1 review](docs/review/priority0-round1-review.md). Prince reviews candidate specification changes before freezing contracts.

### Documentation / Priority 0 Round 2 — 2026-12-24 (candidate)

- Added root README and eight role-specific lane execution briefs with authoritative references, boundaries, first tasks and launch prompts.
- Added studio design specification, semantic dark/light CSS tokens and a silent, interactive mockup with representative layouts and states. These are not production source or application tests.
- Recorded R2-01: existing-project rename inventory entry lacks an API; decision pending before affected L3/L6 work. No frozen interface, instrument definition, PR gate or assigned scope changed.
- Updated onboarding, status, handoff and evidence history; see [Round 2 review](docs/review/priority0-round2-review.md).

### Documentation / Priority 2 — 2026-12-24 (candidate)

- Added traceability for all 18 user stories and 33 PRD bullets (31 outcome bullets, research/reference bullets separately), edge cases and named success metrics.
- Added planned test strategy and matrix (69 case groups), evidence statuses and regression workflow; partial gate coverage and supplemental tests identified without modifying existing gates.
- Added architecture-specific security threat/data review, proposed hardening/incident procedure, release/rollback plan and blank acceptance record; no security implementation, test pass, live deployment or actual approval claimed.
- Updated onboarding/status/handoff/PR template and evidence history; R3-01–R3-03 candidate review and [Priority 2 review](docs/review/priority2-review.md).

### Documentation / Two-person execution plan — 2026-12-24 (candidate)

- Replaced anonymous lane roles with Prince and Vraj, model routing and independent counterpart review; preserved paths, technical gates and scope.
- Added [TEAM](docs/execution/TEAM.md), [SPRINT_30D](docs/execution/SPRINT_30D.md), [AGENT_PLAYBOOK](docs/execution/AGENT_PLAYBOOK.md); 60 human-hour target with verified dependent slices, staged integration and spillover/optional cut policy.
- Updated role/entry pointers and task handoff; [static team execution review](docs/review/team-execution-review.md). No actual repository, test or release evidence.

**Release state:** no application version, repository commit, deployment, bug fix, performance result or passed application test is represented by this archive.

## Maintenance convention

- Maintain an Unreleased section until a real software release is cut. Prince adds a dated version heading after confirming the actual tag/commit and release checks in the approved release workflow. Do not create a software version merely for a documentation archive.
- Entries should state the meaningful effect and link actual issue/PR IDs where they exist. Group into Added, Changed, Fixed, Removed, Security or Documentation only when useful.
- Do not copy every commit, open bug, requirement, numeric budget or raw test log here. Never claim a feature shipped unless the release actually contains it.
- Agents suggest changelog entries in PRs; Prince consolidates them, preventing multiple lane edits to this shared root file.
