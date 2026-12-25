<!-- One lane and one bounded purpose. Draft if incomplete. See AGENTS.md and docs/STATUS.md. -->

## Change summary

- Human author / actual model / schedule day / lane / branch:
- Related issue(s): Refs #<actual issue number> (or NOT CREATED with reason)
- TASKS coordinate and existing done-when clause(s):
- Related PRD story / technical spec / decision ID:
- Applicable planned case IDs (docs/quality/TEST_MATRIX.md), actual PRD trace and evidence; proposals are not new gates:
- Base revision / head revision:
- Prior dependent slice evidence (actual reference / verified revision, or N/A with reason):
- What changed and why:
- Scope exclusions / dependencies:

## Files and contracts

- Changed paths and their lane owner:
- Contract change: none / request pending / approved DECISIONS reference:
- Cross-lane dependency or blocker:
- Relevant documentation updated or requested from owner:

Do not touch another lane or `src/contracts/` / `docs/INSTRUMENTS.md` as a lane agent. If needed, record the exact proposed edit and reason, file a contract-change issue and wait for Prince. For a Prince-authored contract change, link the approved decision and identify affected lanes.

## Verification evidence

Record actual case instances, commands, result, tested SHA, environment and evidence. See docs/quality/TEST_PLAN.md for status rules; do not claim a plan or stub is passing evidence. Use PASS, FAIL, SKIP with reason, NOT RUN with reason, or N/A (if genuinely not applicable). Do not use an unchecked box as evidence, remove a failure, or change test assertions merely to pass.

| Check | Status / tested revision | Evidence or limitation |
|---|---|---|
| `npm run build` | | |
| `npm test` | | |
| `npm run test:e2e` (L6 lane PR; integrated main preview separately) | | |
| Lane TASKS done-when clause(s) | | |
| Relevant manual / integration / fixture check | | |
| Regression test (bug fix) | | |

- Test environment (OS/browser/version; real or simulated devices/fixtures):
- User-visible behaviour and before/after evidence:
- Stubbed, skipped, failing or UNVERIFIED items:
- Privacy/licence risks: evidence sanitized, approved assets only, no secrets; report sensitive security concern privately to Prince:
- Rollback or mitigation if needed (no new release policy implied):

## Handoff and contribution

- Issue updates and verification still needed after merge:
- Next lane action / blocker and owner:
- Human contribution (authored, reviewed, tested, or merged; distinguish them):
- AI assistance (known tool/agent, generated work and limitations):
- Proposed changelog line (only if significant):
- Suggested devlog evidence (L7/Prince appends after merge):

## Author checklist

- [ ] I worked within approved lane paths and scope, or Prince's recorded approval is linked.
- [ ] I checked the current contracts and identified affected lanes.
- [ ] I documented actual build/test results under AGENTS rule 7; I did not hide external failures or repeat runs blindly.
- [ ] I linked or reported any discovered bug/blocker and retained evidence.
- [ ] I reported all stubs, failures, skips and unverified claims; no confidential media or secrets added.
- [ ] I used references rather than automatic issue-closing keywords while verification is pending.

## Independent counterpart review and maintainer merge (Prince)

- Counterpart human reviewer / actual review model / reviewed SHA:
- Findings, actual commands or evidence and unresolved limitations:
- Human review decision / evidence link (no self-approval):

- [ ] Independent counterpart review recorded; Prince-authored work reviewed by Vraj, Vraj-authored work reviewed by Prince.
- [ ] Path ownership, scope and contract consistency reviewed.
- [ ] Existing acceptance criteria and required checks reviewed from actual evidence; unresolved failures block acceptance under the current policy.
- [ ] Cross-lane effects and integration verification identified.
- [ ] Issue(s) verified on the relevant revision and closed manually only once evidence exists, or explicitly left open.
- [ ] Status/handoff updated as needed; L7 or Prince records the merged PR in devlog and significant changes in changelog.

A PR template cannot enforce repository settings by itself. Do not fabricate a merge, reviewer approval, green CI or manual verification. Documentation-only PRs should say which checks are not executable and why; Prince decides how to handle the absence of application scaffolding without declaring tests passed.
