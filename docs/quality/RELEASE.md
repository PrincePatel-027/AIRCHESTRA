# Airchestra — Release and rollback management

**Candidate release operating procedure, 2026-12-24.** Prince is decision owner, affected lane owners provide evidence. No Git repository, build, deployment ID, actual release/version, keys, smoke run or credentials supplied. Future procedure only, not permission to publish/deploy now.

[PLAN](../PLAN.md) §5 owns scope/cuts and checkpoints; [TASKS](../TASKS.md) owns lane gates; [TECH_SPEC](../TECH_SPEC.md) §16–17 owns CI/deploy wiring; [STATUS](../STATUS.md) owns actual issue status. [ACCEPTANCE](ACCEPTANCE.md) records sign-off, [SECURITY](SECURITY.md) covers hardening and incidents, [TEST_PLAN](TEST_PLAN.md) defines evidence. Candidate R3-03 does not rewrite these sources or change lane PR gates.

## 1. Release states and decisions

| State | Meaning | Decision/evidence |
|---|---|---|
| Pre-L0 documentation | Candidate spec only | Prince reviews decisions/repository; nothing runnable claimed |
| Lane revision | One lane task tested on branch | AGENTS/TASKS gates; Prince reviews/merges verifies actual issue |
| Integrated main | Main build/unit and integration checks | Green check is not smoke or release signoff |
| Development preview | Same main revision/config passed actual integrated smoke step and CI uploaded tested dist | TECH_SPEC §16; verify deployment/audience; label partial/incomplete if required scope outstanding |
| Release candidate | Specific main SHA + tested artifact/config/deployment for final acceptance | Prince assembles full required/retained scope evidence |
| Accepted final | Prince signed acceptance for exact revision and verified artifact/deployment | ACCEPTANCE; actual version/tag after approval, honest results |
| Blocked/withdrawn/rollback | Candidate failed, missing evidence, incident, previous incompatibility | Document reason, issue, mitigation and verified restored revision; no false release |

Automatic main preview is not final sign-off. Provider may treat branch/deployment as production despite product-level "preview" terminology. Verify intended audience, actual site access/branch/environment before activating deployment; do not assume private or publish to new audience. If target not approved, leave deployment inactive and record blocker. Missing optional Worker does not block core functionality.

## 2. Versioning and reproducibility

Use a release identifier only for an actual release. Candidate convention R3-03: semantic-style MAJOR.MINOR.PATCH for released software (breaking contract/schema/public behavior, compatible features, fixes respectively). No app version established; Prince may select documented alternative before first tag. Pre-release evidence uses real Git SHA and CI run. Documentation ZIP date is not software version. Never fabricate tags.

Manifest records exact commit/branch/tag if any, lock digest, runtime/build versions, public build config (no secrets), enabled instruments, scope decisions and current storage schema, fixture/sample licence manifest, CI run and smoke artifacts, digest of tested deploy output (sorted path/SHA-256 or verified archive digest), Pages project/deployment and actual audience/URL, optional Worker revision/config/demo-live status, actual browser/device/measurement conditions and evidence/limitations. Keep manifest private where needed. Do not pass changed configuration or untested rebuild off as tested artifact. If candidate/config changes, test affected cases on new version and record fresh decision.

Keep [CHANGELOG](../../CHANGELOG.md) Unreleased until accepted real release. Prince adds scope, fixes, approved cuts, known issues/dates; L7/Prince record actual contributions in [devlog](../report/devlog.md). Don't label proposed code shipped.

## 3. Before first authorized preview

1. Prince reviews R1/R2/R3 candidate decisions, actual intended repo, main/lane branches, owner permissions, labels/templates/review flow per STATUS. Resolve relevant uncertainties before freeze and retain explicit unresolved items.
2. Use TECH_SPEC §2 pinned toolchain/lock and assets. Configure CI per §16, confirm required checks/events and scoped deployment credentials, no secrets in PRs. Verify actual Pages project, branch and audience. CLI flags/environment details remain UNVERIFIED until authorized real run.
3. Suite present and actual passing integrated main smoke: pre-L6 main can pass build/unit without deploying; L6 missing suite fails PR; failed check/smoke or a PR never deploys. CI webServer builds the candidate dist with its public VITE_LYRICS_API_URL. Upload *that same* dist, no independent rebuild. Lint/format remain nonblocking as specified; record warnings.
4. Optional Worker separately. No-key core must operate; configure approved origin/route/demo mode; no real key/content in CI. Check mocked route in smoke and authorized real route separately if claiming deployed live/demo behavior. Worker failures do not destroy local project. Live readiness needs SECURITY review.
5. After actual upload success, record run/deployment ID and config. Inspect authorized URL/audience, safe static/keyboard-only smoke in an isolated profile as appropriate, served headers/asset paths, no credential leaks. Actual real-device/audio timing evidence separately; CI fake devices not proof.

## 4. Release candidate assembly and approval

Follow PLAN/TASKS: day 10 three candidate instruments, day 16 individually next three; days 17–22 full approved flow, days 23–26 bench, final report/demo. Failing candidate disabled only until verified, still blocker; no final declaration with fewer than six enabled and verified.

- Prince reviews linked issue list, unresolved S1/S2/regressions, required gate evidence and approval decisions. Unverified required outcome, failing mandatory gate, known unauthorized disclosure/data-loss risk, incompatible candidate stops final declaration. Report incomplete state if deadline expires. Optional cut only in PLAN order (lyrics; pitch-correct fallback; beatbox; video), recorded approval synchronized UI/tests/report. Never cut prediction or any instrument.
- Collate required case evidence and partial traces. E/P candidate checks need review, not new lane PR gate; do not mark known missing outcome verified because a thin test passed. Resolve pending product decisions such as R2-01 before affected feature is claimed complete.
- Confirm real build/unit and integrated smoke evidence on actual candidate, intended post-deploy config, target browser/device checks, privacy, asset provenance, export/reload/fallback, research data and honest report limitations. Unimproved prediction result is a valid research result, retain toggle and report; legitimate NOT MEASURED for unavailable guitar/sitar acoustic evidence or theremin distinct method per spec. Missing core evidence is not success.
- Record acceptance with Prince's actual approval, rejection or deferral. No final tag/promotion until authorized audience/permission and baseline confirmed; verify actual tag points to tested SHA, record file/build/deployment used. Changed artifact requires retest/decision.
- Release notes: works, scope retained/cut, supported/tested vs unverified environments, absent/demo/live state, local storage/export caveats, known limitations, measured vs unmeasured timing; no private recordings or unverified retention claims.

## 5. Rollback / release failure runbook

No actual rollback authorized; Prince approves exact target/action. Hosting rollback does not restore browser data or separate Worker.

1. **Stop further promotion:** record actual issue, affected SHA/deploy, symptom/severity, pause unsafe deployment. Contain leaked key/unsafe route per SECURITY; revoke/rotate by authorized owner. Restrict sensitive evidence.
2. **Identify known-good target:** recorded accepted revision and actual verified deployment; confirm provider project/audience and target exists. Cloudflare Pages production rollback targets valid earlier successful production deployments; a preview deployment is not a valid production target per vendor guidance. If no compatible target, hold affected feature and plan tested repair/redeploy; do not choose random deploy or claim success.
3. **Compatibility before action:** older code may not understand newer IndexedDB schema; review actual contract/schema change and safely test in isolated profile with approved representative fixture/copies. If unsafe, prefer forward repair or tested compatible revision; never clear user storage, force destructive downgrade or promise restoration. Offer approved export path where safe. Fixed-name assets and browser cache may mismatch; verify actual assets/model versions.
4. **Separate Worker:** check approved route/version and mode, disable unsafe optional live service through authorized settings or tested compatible Worker deploy if needed. Verify response/config/demo/allowed origins and cost/privacy. Reverting Pages does not change Worker revision or revoke secrets.
5. **Execute after Prince approves:** authorized provider rollback on correct production target or redeploy known tested output through established smoke/CI path. No guessed commands or untested rebuild. If asset unavailable, create fresh verified candidate from known-good revision, test before deploy. Do not rewrite/force-push Git history.
6. **Verify restoration:** actual active deployment ID/SHA/config/assets/audience, safe post-deploy smoke, no unintended transfer, device/keyboard fallback, storage compatibility and optional mode. Record actual statuses; if failing keep incident open. Audience/browser caches/local data distinct; can't promise every user restored.
7. **Document:** actual issue, observed impact and unknowns, cause once known, containment, rollback target/action/time, verified restored state, regression/follow-up and review. Prince verifies before closure; reopen recurrence.

Vendor reference consulted 2026-12-24: [Cloudflare Pages rollbacks](https://developers.cloudflare.com/pages/configuration/rollbacks/) (production target restriction); [custom headers](https://developers.cloudflare.com/pages/configuration/headers/) for served header inspection. Actual account/project/CLI behavior and Worker rollback/options/permissions remain UNVERIFIED.

## 6. Release evidence manifest (copy into actual sign-off)

```text
Candidate SHA / branch / actual tag (or NOT CREATED):
Target local / development preview / final; verified audience/URL:
Build/test and CI run + integrated smoke; tested artifact digest/public config:
Storage schema/compatibility, enabled instrument set, approved decisions:
Worker absent/demo/live + actual compatible revision, allowed origins (no secrets):
Asset provenance/licence and fixture references:
Required case results and unresolved/skipped/N/A reasons:
Post-deploy evidence, limitations:
Previous tested compatible target/deployment ID or NOT AVAILABLE:
Prince decision and time, actual reviewers/testers:
Issue/PR/changelog/devlog links, remaining owner:
```

Use evidence in actual issue/PR/release record, not invented here. ACCEPTANCE includes detailed human decision record.
