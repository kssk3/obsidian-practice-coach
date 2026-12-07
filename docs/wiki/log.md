# Decisions and evidence

## INS-001 · Count distinct questions

- Work ID: AFTER-1477
- Status: verified
- Before: The draft referred to a rolling set of recent incorrect attempts.
- After: Count distinct exercises for the same misconception since the last correct result for that concept. Exact duplicate attempts reuse the recorded decision.
- Evidence: [Local execution records](../project/VERIFICATION.md), source PLAN. A first attempt and exact replay stayed quiet. A second distinct qualifying exercise produced one card.
- Limit: Candidate tests and actual learner outcomes are separate evidence.

## INS-002 · Retry an approved write

- Work ID: AFTER-1477
- Status: verified
- Before: The plan relied on a stable export filename.
- After: Persist an approval intent and freeze the Markdown. A retry accepts a matching existing file and holds a conflicting file.
- Evidence: [SQLite recovery and replay](../project/VERIFICATION.md), source PLAN. The post-write acknowledgement failure was injected in the test. CLI replay and a fresh authenticated browser also recovered the stored approval in separate restart checks.
- Limit: A local filesystem and disposable fixture vault are the first supported environment.

## INS-003 · Authorize browser sessions

- Work ID: AFTER-1477
- Status: verified
- Before: The initial local candidate issued a browser write session when anyone opened the static page.
- After: A same-origin session request requires the write credential. The MCP read credential cannot open a browser write session or retry an export.
- Evidence: [Authorization and new-tab recovery checks](../project/VERIFICATION.md), source PLAN. The read-only key was rejected and the authorized second session recovered exactly one file.
- Limit: Verified on the single-user loopback app. Hosted authentication is a separate design.

## INS-004 · Apply the web UI rules

- Work ID: AFTER-1477
- Status: verified
- Before: The web screen was built inside the backend slice without a UI reference. Save and reject had unequal weight, answers hid in dropdowns, status sat outside the card, and no step numbers were shown.
- After: Every `apps/web` change starts from the web UI rules. The save decision is an equal-weight pair, answers are radio choices, the question labels its answer box, status sits under its action, and steps 1–5 are numbered.
- Evidence: [Web UI rules and measured result](../project/UI-RULES.md), source PLAN. 19 failing rule × scene pairs became 0 across 7 mocked scenes.
- Limit: Measured with a mocked API in local Chrome. The measuring script is outside CI, and learner outcomes are not measured.

## INS-005 · Keep the learner's work while waiting or failing

- Work ID: AFTER-1477
- Status: verified
- Before: The page opened on the connect form until the first answer arrived, every request showed one generic 「불러오는 중입니다.」, and a failed send left no way to retry the same request.
- After: The first load shows a skeleton, the clicked button names its action with a spinner, a failure keeps the typed answer and turns the same button into a retry, and the retry reuses the request id so the server replays it once.
- Evidence: [Waiting, failure and retry rules](../project/UI-RULES.md), source PLAN. 8 of 8 state checks and 0 failing gestalt rule × scene pairs with a mocked API.
- Limit: Checked with a mocked API in local Chrome, not against the running backend. Screen-reader announcements were not tested.

## INS-006 · Attach public access to the selected route

- Work ID: COACH-GATE-1542
- Status: verified
- Before: The HTTP hook classified a GET as public using the raw request target.
- After: The route registered for each static asset explicitly opts into anonymous GET access. GET handlers without this flag require authentication.
- Evidence: [Protected reads and integrated browser checks](../project/VERIFICATION.md), source PLAN. The default authentication test failed before the change and passed after it. The normal browser, CLI and read-only MCP paths passed.
- Limit: The application is single-user and loopback only. Hosted CI, commit history scan, and real vault and model use remain outside this verification.

## INS-007 · Align transfer input and publish inspectable evidence

- Work ID: COACH-TRANSFER
- Status: proposed
- Before: A free-text transfer form submits to a token-based grader. The learner can see the evidence heading and revision but cannot inspect the passage.
- After: Offer Korean choices for the bundled fixed-answer exercise and submit the stable answer ID. Following a prediction, show a short, approved synthetic excerpt tied to the cited revision.
- Evidence: [Integrated QA and change review](raw/practice/qa-2026-12-07.md), source PRACTICE-QA.
- Limit: Target behavior awaits code, test, and review evidence. Current policy remains documented in the knowledge page.

### Pre-implementation impact

- Current behavior and why it needs review: [practice policy](knowledge/practice.md), [code baseline](raw/practice/baseline-2026-12-07.md), and [integrated QA](raw/practice/qa-2026-12-07.md). The web accepts free text, but grading compares a normalized string with the authored token.
- Producers and consumers: the [web form](../../apps/web/src/main.ts) and [CLI](../../apps/cli/src/main.ts) submit to `POST /api/commands`. The [HTTP adapter](../../apps/backend/src/http.ts) validates the request, the [Hub](../../packages/hub/src/index.ts) advances the card and records the result, and the [grader](../../packages/practice/src/index.ts) compares the answer with the draft. Preserve the current `answer` input for existing CLI callers. Check drafts loaded by the [SQLite store](../../apps/backend/src/sqlite.ts) because they may lack new fields.
- Disclosure: `GET /api/practice` and command results use the HTTP card projection. The [read-only MCP client](../../apps/mcp-server/src/main.ts) also returns the status response. Check both HTTP paths and the MCP consumer before exposing any excerpt, and keep the answer key private.
- After implementation and review, append a raw record with the candidate identity, actual behavior changes, and verification evidence. Then update [the practice policy](knowledge/practice.md) to match only those verified changes.

### Acceptance to verify before promotion

- Choosing the labels for `after-approval` and `before-interrupt` submits the corresponding IDs and yields the expected correct and incorrect results. Check compatibility for already stored drafts and active clients before changing the answer contract.
- The prediction payload contains citation metadata with no excerpt, transfer question, or answer key. After prediction, the explanation can show the approved excerpt for the cited revision. A missing or mismatched revision leaves the excerpt unavailable.
- For the affected web views, measure the applicable UI rows during implementation: purpose and focus (one visible primary action), proximity and common region (question, choices, and submission grouped), continuity (step indicator), and accessibility (keyboard, focus, contrast, and touch targets). Follow the [web UI rules](../project/UI-RULES.md).

## INS-008 · Separate source evidence and current policy

- Work ID: COACH-WIKI
- Status: verified
- Before: The wiki listed decisions and sources, while current behavior had to be reconstructed from code, UI notes, and verification reports.
- After: The practice slice has a source baseline and a QA observation under `raw`, plus a current policy page under `knowledge`. A proposed product change remains in the log until its evidence supports promotion.
- Evidence: [Current practice policy](knowledge/practice.md) and its linked [source baseline](raw/practice/baseline-2026-12-07.md), source LINE-WIKI.
- Limit: Local Markdown and manual review cover the practice slice. Source PR ingestion, semantic lint, and an HTML or search build have not been set up.
