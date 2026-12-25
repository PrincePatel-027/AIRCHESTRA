# Airchestra — Security, privacy and threat review

**Candidate security plan, 2026-12-24.** Prince coordinates, reviews and decides; each implementing lane owns its code. This is a bounded security design and verification plan, not a penetration-test report, legal compliance certification, or promise of complete security. No runtime, live account, credentials, actual incident, deployed policy, or test result supplied. Controls are planned/UNVERIFIED. [PRIVACY](../PRIVACY.md) owns user-facing promises and exact copy; [PLAN](../PLAN.md), [CONTRACTS](../CONTRACTS.md) and [TECH_SPEC](../TECH_SPEC.md) own architecture, behavior and values. New hardening proposals require R3-02 review in [DECISIONS](../DECISIONS.md#priority-2-quality-security-and-release-planning-2026-12-24); no frozen contract or lane PR gate changes here.

## 1. Security objectives and scope

- **Confidentiality:** camera pixels, landmarks, microphone captures, vocal clips, project metadata/creative text and secrets stay within defined boundaries; only explicitly selected vocal audio and transcript may be transferred on optional Lyrics help. Configured health probe sends no media/text but ordinary network metadata reaches host/Worker. Protect test artifacts and sensitive environment metadata.
- **Integrity:** typed contracts, validated content, no unauthorized code/state changes; corrupted save must not erase prior persisted record, verify asset provenance; no fake output or misleading status.
- **Availability:** no-key core usable when optional services/device capabilities unavailable; sample failure/retry and memory fallback must not destroy independent features. Availability bounded by hardware, browser, storage, network and provider.
- **Accountability:** Prince controls frozen contracts, approvals, deployment and closure; actual issue/PR/tested SHA and sanitized evidence. No accounts, cloud project backup, analytics, sharing or public uploads beyond specified optional routes; introducing these is a separate scope decision.

### Data inventory and trust boundaries

| Asset/data | Location/trust boundary | Exposure / retention as specified | Owner |
|---|---|---|---|
| Camera and mirrored overlay | Device → browser capture/vision/UI canvas | Local; only deliberate WebM download includes camera picture; no frame upload | L0/L1/L6/L3 |
| Hand landmarks and timing | Browser/bus, authorized JSON/CSV download | No pixels; coordinates and device metadata may be sensitive; reviewed fixture policy for repository | L1/L7 |
| Mic samples/hum/beatbox/vocal | Device → browser worklet/voice, in-memory clips | Local by default, raw/corrected vocal clips stored in IndexedDB and included in local export; selected take only on deliberate lyrics action | L0/L4/L3 |
| Project metadata and notes | Browser IndexedDB, same origin/profile | No app encryption claimed; potential eviction, no cloud backup; deletion named project only | L3/L6 |
| Optional lyrics health | Browser → configured Worker | Content-free; metadata/IP may reach provider | L4/L5 |
| Active Lyrics help | Browser → Worker → Groq in live mode | Selected audio then transcript/language; demo Worker may receive request but no upstream; third-party retention/training UNVERIFIED | L4/L5/L6 |
| Sample/model assets | Approved files → repository/Pages | Static delivery, verify licence/source/attribution | L0/L2 |
| Keys, repository and release artifacts | Prince-controlled GitHub/Worker/account secrets | Never secret in browser/bundle/repo/log; only authorized service permissions | L0/L5/Prince |
| Test fixtures/raw reference media | Approved lane-owned fixtures; private raw reference | FIXTURES/SAMPLES policies, reviewed authorized CC0 team fixtures only; no unreviewed participant or room footage | L1/L4/L7/Prince |

```text
USER DEVICE / BROWSER TRUST BOUNDARY
camera → vision/overlay → local canvas → user-chosen WebM download
microphone → voice processing → project/IndexedDB → local WAV/WebM
typed events → sound rack + studio + UI
   |
   +-- configured health GET (no audio/text) --> optional Worker
   +-- deliberate Lyrics help:
       selected take --> Worker --> configured Groq transcription (live only)
       transcript + language --> Worker --> configured Groq suggestions (live only)
   <-- text + demo flag; treat results as untrusted
NETWORK / HOST TRUST BOUNDARY
Pages → pinned app assets; Worker secrets stay server-side
```

Threat model assumes browser/OS and authenticated deployment accounts are meaningful boundaries. Malicious extensions, compromised OS/profile or an already-compromised origin can access local data. Airchestra cannot guarantee confidentiality on an untrusted device or after a user shares a downloaded file.

## 2. Threat register

Concern ratings are initial judgments, not measured likelihood/exploitability. Existing = documented already, not implemented. Proposed = extra hardening awaiting review. Use STATUS severity/priority and real issues for actual findings; no parallel threat-ticket system.

| Threat | Initial concern | Planned controls / authority | Owner and evidence |
|---|---|---|---|
| Unrequested camera/mic or implicit transfer | High: exposure | Existing StartMode, independent requests, no auto-reprompt, local capture, exact PRIVACY copy, content-free health and explicit selection | L0/L4/L6; T-L0-03/04, T-L4-06, T-SEC-01 |
| Extra fields/content sent, demo accidentally upstream, response leak | High | Existing bounded routes, selected content only, demo flag/no content logs; proposed response/shape validation and generic errors | L4/L5/L6; T-L5-01/02, T-L6-04, T-SEC-01/03 |
| Cross-origin misuse, cost abuse, oversized/malformed request | High if live | Exact-origin CORS and rate/size limits §9.7, server key; proposed pre-upstream rejection and cost control; no client secret/auth claim | L5/Prince; T-L5-02, T-SEC-03 |
| Untrusted names/suggestions interpreted as HTML/code or download path | High: origin compromise | Proposed text-only rendering, schema/limit validation, safe filenames; no executable markup from user/network | L3/L4/L6; T-SEC-02/06 |
| Corrupted IDB or migration/quota, accidental deletion | High: loss | Existing transactional save, restore/fallback, non-destructive migration/export; proposed malformed record validation and deliberate deletion | L3/L6; T-L3-03/04/05, T-L6-06/07, T-SEC-06 |
| Asset fetch failure, tampered dependency/model/sample or missing licence | High for code integrity, medium availability | Existing exact pins, manifests, self-hosted assets, source/licence check and independent retry; proposed provenance hashes/advisory review | L0/L2; T-L0-05, T-L2-01/05, T-SEC-05 |
| Exposed key, overpowered CI, untrusted PR deploy | High | Main-only deploy after integrated smoke, server secrets, no keys in client; proposed least-privilege/secret review and rotation | Prince/L0/L5; T-ALL-02, T-SEC-05 |
| Script/frame abuse, unsafe policy or mixed origins | High | Existing secure site and static response headers; proposed CSP test + frame embedding restriction where compatible | L0/L6; T-SEC-04 |
| WebM contains private room/face; raw evidence shared | High | Explicit WebM notice/local download, fixture consent, redaction; proposed minimize artifacts | L3/L6/L7; T-L3-09, T-SEC-01/05 |
| Client/Worker mismatch or rollback after schema change | High: loss/broken flow | Existing smoke gate, server/README route contract; proposed deployment identity/compatibility and rollback | Prince/L0/L3/L5/L6; T-ALL-02, T-SEC-07 |
| Unreliable timing, resource exhaustion or wedged input | Medium | Existing bounded module settings, one clock, fallbacks and runtime diagnostics; test controlled workloads/hardware | L0–L4/L6/L7; T-INT-04, T-DIAG-01–04 |

## 3. Control implementation review

### Browser and local data (L0/L3/L4/L6)

Existing: secure context, StartMode independent requests, refusal no auto-reprompt; no-device path and camera-dependent video visibility. Keep capture authorized/local, do not transfer device labels beyond approved fixture metadata. Review device/environment metadata before committing fixtures; raw committed takes never silently rewritten. Storage persistence is not guaranteed; preserve active project and prior record on quota/migration errors, keep export available. No destructive reset or real user data in QA.

Candidate R3-02:
- Validate record shape and contract ranges; treat unrecognized schema as unsafe, preserve original and request approved migration. Render track/project names and transcript/suggestions as text (e.g. textContent), not interpreted HTML or code; use safe local filenames. Never execute network text. Revoke temporary object URLs and release temporary capture/workers on completion/disposal under agreed lifecycle, without stopping an active authorized session.
- Test deliberate deletion of only intended local record, no unrelated deletion, correct recovery/warning. Review device revocation/session disposal and browser lifecycle (including hot reload). Any exact new behavior not covered by existing contract is a proposal.

### Optional Worker (L5 with L4/L6)

TECH_SPEC §9.7 draft governs L5's future server/README route shapes. L4 uses agreed route; keep GROQ_API_KEY only in Worker secret store, never in client/bundle. No-key demo stays supported. VITE_LYRICS_API_URL is public build-time config. No URL means no request; health probe content-free; explicit action controls content.

- Existing UPLOAD_MAX_MB, LYRICS_TEXT_MAX_CHARS, LYRICS_RATE_LIMIT from spec (no new values). Test 413/429 and exact-origin CORS, configured preflight. Key by provider metadata as specified; per-location limiter is approximate. Do not log content/IP in public evidence.
- **CORS is browser origin control, not authentication/anti-abuse guarantee.** Other clients can make requests. Proposed: reject missing/unapproved origin on content routes before upstream (including demo), verify actual intended origins, keep health content-free; accept only documented methods/fields and validate body bounds before expensive parsing/forwarding (not Content-Length alone). Return generic non-sensitive errors, never stack/secret/audio/transcript; any new rejection policy beyond spec requires L5 contract review.
- Candidate validation: actual WAV structure/length not just MIME, JSON body/field types, allowed language and bounded response shape, resource use and output encoding. Do not persist request media. Test with dummy input and mock upstream, not live load stress or private lines.
- **Live enablement precaution (candidate):** Prince first verifies provider retention/training terms, supported model/endpoint, cost/limit and intended origins; review residual cost/abuse risk, conservative provider quota if available, keep live disabled when not reviewable. No app authentication in scope; adding it needs separate decision. Demo/no-key service still receives user-intended content, not automatic or privacy-free. Do not claim live policy/service readiness without evidence.

### Dependency, repository, headers and deployment (L0/L2/L5/Prince)

Existing: exact pins and lockfile / npm ci, self-host assets and attribution, no secrets in repo, Prince review, main smoke before uploading same dist, separate Worker. Use actual TECH_SPEC §16–17 workflow/header spec.

Candidate:
- Inspect actual graph/lock and advisory report (npm audit or approved equivalent after scaffold), asset origin/licence and local hash; no automatic major update/forced audit fix, request approved compatibility changes. Review action dependencies and immutable pin proposal after provider verification. Minimum platform permissions, separate deployment and Worker secrets; no PR secrets. Inspect built bundle for leaked credentials without printing values. Remove/rotate/revoke if found; deleting current commit text is not revocation.
- Verify HTTPS and returned Pages static headers (nosniff, referrer, camera/mic policy, cache rules from §17). Verify actual audience/target, not assuming provider "preview" means private. Pages headers do not configure separate Worker.
- CSP is **not defined or verified** in current spec. Stage a narrow candidate in local/staging report-only diagnostics (no external reporting collector/telemetry). Verify self-hosted script/assets, worker-src and WASM/AudioWorklet loading, TF.js model fetch, optional exact Worker connect-src, downloads and canvas. Assess frame-ancestors restriction; test Chrome/Brave. Never paste an untested enforcement policy or broad wildcard/unsafe-eval to force compatibility. Document narrowly justified exceptions. Prince approves actual directive set and updates affected source after tests. CSP alone cannot prove privacy.
- Check repository visibility/permissions before committing; authorized private access for raw sensitive evidence. Never public traces with auth headers/keys/private media. No automated scanning of external/live systems without permission. Advisory and licence review not proof of zero vulnerabilities.

## 4. Security verification and residual risk

[T-SEC cases](TEST_MATRIX.md#security-review-and-proposed-hardening) connect planned controls with verification. T-SEC-01/05 supplement existing privacy/assets/no-secrets rules; T-SEC-02/03/04/06/07 are proposals awaiting approval. Existing tests T-L0-03/04, T-L4-06, T-L5-01/02 and L3/L6 recovery source checks retain their authority. Safe local/staging and isolated profile, benign inputs, mock provider; no keys/user content in CI. These tests cannot prove security against every threat.

Record actual residual findings, impact/severity, affected local/preview/live mode, mitigation, real issue, owner/review timing, status, approved decision and evidence. Material unauthorized exposure or data-loss risk blocks affected release/feature; "demo" cannot waive privacy. Prince may postpone optional features only with documented PLAN scope decisions. New hardening cases are not silently new lane gates; unresolved material risks require release decision/blocker. No compliance, encryption-at-rest or penetration-test claim. [RELEASE](RELEASE.md) and [ACCEPTANCE](ACCEPTANCE.md) coordinate.

## Incident and vulnerability response

1. **Report privately:** halt affected work, contact Prince via authorized private channel/restricted issue; minimal reproduction, revision, scope/possible exposure and mitigation, no raw user media or secret in tracker. Sanitized issue/severity via STATUS when appropriate.
2. **Contain:** Prince assesses and pauses affected deployment/service. Suspected credential exposure: revoke/rotate through authorized owner, disable optional live Worker or remove client URL via approved tested build as appropriate. No reuse of leaked keys; preserve authorized evidence/data. Avoid uncontrolled probing.
3. **Investigate:** determine actual revision/build/deployment and known/unknown exposure, cause and affected lanes; time-stamped restricted evidence. If personal-data incident suspected seek appropriate institutional/legal guidance and required communication (no unverified legal deadline).
4. **Remediate:** authorized lane fixes regression, approved contract changes if needed. Compatible rollback or forward fix, never erase IndexedDB to downgrade. Check actual deployment/credential status.
5. **Verify and close:** Prince verifies actual relevant revision with safe evidence, communicates affected limitations as appropriate, links verified issue and sanitized lessons. T-SEC-07 is tabletop only; no actual incident claimed.

## 5. Reference guidance (consulted 2026-12-24)

Guidance, not proof about implementation:

- [OWASP Input Validation](https://cheatsheetseries.owasp.org/cheatsheets/Input_Validation_Cheat_Sheet.html) and [File Upload](https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html) — validate inputs/contents/size and safely handle output.
- [MDN CORS](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CORS) — browser origin enforcement.
- [Cloudflare rate limiting](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/) — per-location approximate thresholds; [Wrangler configuration](https://developers.cloudflare.com/workers/wrangler/configuration/) — secret bindings.
- [Cloudflare Pages headers](https://developers.cloudflare.com/pages/configuration/headers/) — inspect served static headers.
- [MDN CSP report-only](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy-Report-Only), [connect-src](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/connect-src), [worker-src](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/worker-src), [camera policy](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Permissions-Policy/camera) — evaluate policy and compatibility.

Unverified toolchain, model licences, browser capabilities and Groq terms in TECH_SPEC §18/related work retain their status. This round does not independently verify those historical facts or live infrastructure.
