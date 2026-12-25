# Airchestra — Session handoff

**Maintainer:** Prince. Shared snapshot written from lane issue comments and PR descriptions; the live issues/PRs retain the detailed history.  
**Latest snapshot:** 2026-12-24; documentation-only, no branch, PR or implementation commit provided.

## Start here

1. Read [AGENTS.md](../AGENTS.md), [AIRCHESTRA_CONTEXT.txt](../AIRCHESTRA_CONTEXT.txt) and [STATUS.md](STATUS.md).
2. Open [README](../README.md), [TEAM](execution/TEAM.md), your row in [SPRINT_30D](execution/SPRINT_30D.md), [AGENT_PLAYBOOK](execution/AGENT_PLAYBOOK.md) and your linked lane brief; confirm your lane, task and allowed paths in [TASKS.md](TASKS.md). Read PLAN, CONTRACTS, INSTRUMENTS, the relevant TECH_SPEC sections and any actual issue/PR before touching code.
3. Inspect the real working tree and base SHA before writing. Verify any claim of completed work against code/tests/PR evidence. If your branch is stale, has uncommitted work you did not create, or cannot be updated safely, stop and ask Prince; never overwrite or force-push someone else's work.
4. Use the task's existing acceptance criteria; select applicable [case IDs](quality/TEST_MATRIX.md), trace [user outcomes](quality/TRACEABILITY.md) and report evidence per [TEST_PLAN](quality/TEST_PLAN.md). No additional PR gates; escalate sensitive findings privately per [SECURITY](quality/SECURITY.md). Report cross-lane or contract blockers via the STATUS issue procedure, not an unauthorized edit.

## Latest handover

| Field | State |
|---|---|
| Scope completed | Prior documentation retained; two-person execution plan, daily targets, copy-paste prompts and review added. No code implemented. |
| Source package | 45-file Priority 2 archive; all files retained, 4 new execution/review documents |
| Current repository / branch / SHA | UNVERIFIED / NOT AVAILABLE in supplied archive |
| Application modules implemented | No application code supplied; implementation state UNVERIFIED |
| Decisions | Candidate R1-01–R1-08, R2 design/onboarding, R3-01–R3-03 and R4-01 in DECISIONS; R2-01 project rename remains pending before affected L3/L6 work. Prince reviews before freeze. |
| Tests | Static [team execution review](review/team-execution-review.md); quality-plan review in [Priority 2 review](review/priority2-review.md), historical [Round 2 review](review/priority0-round2-review.md) and [Round 1 review](review/priority0-round1-review.md). All 69 application case groups NOT RUN; no app or live CI. Browser mockup rendering remains UNVERIFIED. |
| Remaining blockers | See [STATUS.md](STATUS.md#open-work--blocker-index); do not duplicate the list here |
| Next action | Prince and Vraj agree Day 1 date and review the candidate plan. Prince verifies repo/permissions and starts L0; Vraj reviews L0 independently and prepares equipment/access. No downstream implementation until L0 verified. R2-01 before affected work. |

All files from the Priority 2 ZIP are retained. Extract this upgraded archive as a distinct copy; when using an existing repo, review and merge its changes rather than overwriting working files.

## Required lane message at interruption or completion

The lane agent pastes a report into the relevant GitHub issue comment or PR body, using the template below. If GitHub is unavailable, deliver the same text to Prince; do not invent an issue, SHA, PR URL, evidence or owner. The maintainer consolidates it here if subsequent sessions need it. L7 appends merged-PR evidence to [devlog.md](report/devlog.md).

```md
## Handoff — <date/time + timezone>
- Human / actual model / Day / lane / task / prior verified predecessor:
- Issue or PR (actual URL or NOT CREATED):
- Branch / base SHA / head SHA (or NOT COMMITTED):
- Working tree: clean / modified / untracked (list paths, no secrets)
- Scope delivered; exact changed paths:
- Gate references (TASKS done-when, PRD US-ID):
- Verification: case IDs (if applicable) / command / result / environment / tested SHA / evidence
- NOT RUN / failures / skips / stubs / UNVERIFIED:
- Cross-lane dependencies or contract request:
- Decisions already approved (DECISIONS heading; no unapproved changes):
- Open issue links and blocker owner:
- Next atomic task, starting file and acceptance criterion:
- Human contribution / AI-assisted contribution:
```

### Handoff quality rule

A new agent must be able to resume without guessing the previous agent's intent. Report what changed, what was checked, and what remains. A handoff is not permission to broaden scope, alter a contract, or mark an issue closed. Keep recordings, tokens, API keys and private user data out of handoffs and logs; follow [PRIVACY.md](PRIVACY.md) and [FIXTURES.md](FIXTURES.md).
