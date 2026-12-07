# Scope: Obsidian Practice Coach

Version 1 — 2026-12-07 KST — Status: Draft — waiting for approval

**Problem.** kssk3 wants to recognize a repeated misconception about LangGraph resume and apply the correction to unfamiliar TypeScript code. Two distinct wrong answers should lead to one short exercise grounded in existing notes, with the prediction recorded before explanation and a separate question testing transfer. Source: `pasted-text.txt`, “First learner and learning outcome” and “MVP journey and decision rules.”

## In

1. A replayable, single-learner coaching flow that grades versioned quiz attempts, stays silent on ineligible events and opens at most one card per unresolved episode.
2. A traceable Deep Agents draft for the LangGraph `interrupt()` topic, with a runnable authored example, two presentation preferences and a separate scored transfer question.
3. A CLI for reproducible replay, a local browser flow for the learner and a read-only MCP surface. All three use one backend contract and the same saved results.
4. A learner approval flow with restart-safe export of one new Markdown card to a configured Obsidian folder.
5. A verification package with contract-first TDD records, a code-quality review, passing CI and a project wiki that links each design change to its evidence.
6. A reproducible hackathon submission candidate with shareable sample data, a fixed revision or ZIP, run records, an explanation and a short demo recording.

## Out

- General-purpose tutoring, more learners or topics, and claims about broad learning effectiveness. The first decision concerns one learner and one concept.
- Background vault monitoring, scheduling, an Obsidian plugin, public hosting and multi-user access.
- Distributed workers, an external queue, agent-generated code execution and write-capable MCP tools. Local ports cover the proposed workflow.
- Provider access to personal notes or publishing personal data. A separate learner decision is needed for particular passages and destinations.

## Done when

1. **Behavior passes.** On a clean sample vault, the checked-in scenarios below pass across eligible, silent, preference, hold and approval paths. A valid approval creates one card across restart and replay. Rejection or an invalid decision creates zero.
2. **Engineering passes.** At the same candidate revision, the CI gates below pass, the CLI/browser/MCP contract checks agree and the approved code-quality rubric passes. The work unit links the contract, tests, review, revision and wiki entry.
3. **Learning and submission evidence is available.** A shareable real-model run links a retrieved passage to the accepted draft, the learner self-test records output and rationale against the transfer rubric, and the candidate includes the organizer's complete artifact set. A failed transfer is reported as failed even if the engineering gates pass. [Organizer requirements](https://aifactory.space/ko/competitions/9326)

**First deliverable.** One CLI replay with two distinct wrong answers, one on-topic heading plus one distractor, an authored pause/resume fixture and one unseen transfer question. Show which source was actually retrieved, record a prediction before revealing the answer, and compare the fixed trace to the runnable TypeScript output. A local deterministic run establishes behavior. One authorized real-model run on shareable synthetic data checks whether Deep Agents can use the retrieved evidence to prepare the same learning task. **Date to agree.** This tests the usefulness and grounding of the intervention before the browser, MCP and export add delivery overhead.

## Decisions and ownership

| Decision before work proceeds | Options and proposed choice | Decider and dependency |
| --- | --- | --- |
| What does Hub–Worker independence mean? | **Proposed:** zero direct imports between Hub and concrete workers, and between workers. A composition root wires typed ports inside one local process. The alternative is deployment independence through a queue and separate processes, which adds recovery and operations to this slice. | kssk3 approves the scope. Blocks architecture admission. |
| Which learner surface ships? | **Proposed:** CLI first for verification, then a small local browser flow and read-only stdio MCP. The original CLI-only plan remains a fallback if browser or MCP scope is changed explicitly. | kssk3 decides. Blocks frontend and MCP admission. |
| How recent must the mistakes be? | **Proposed:** count the last 10 graded attempts relevant to the same concept and active quiz revision. A correct answer clears the current episode. An alternative is a time window, which requires a clock and aging policy. | kssk3 confirms. Blocks the final eligibility contract; sample fixtures can use the proposed rule. |
| Which provider and data can be used for the evidence run? | **Proposed:** one approved model/embedding route on shareable synthetic notes, with a capped budget. Local-only deterministic tests can proceed without credentials, but the real-model evidence remains pending. | kssk3 decides provider, budget and shareability. Blocks the real evidence run. |
| Which repo, submission access and timing apply? | Confirm team registration and one private Git host, or retain a local candidate and choose the organizer-permitted ZIP submission route. Choose GitHub Actions if GitHub is approved. | kssk3 confirms. Hosted CI and submission access depend on this choice. |

**Owners.** First learner and scope approver — kssk3. Implementation, independent review and submission preparation — unassigned. Internal dates and capacity — to agree. The organizer lists **2026-12-21 at 20:00 KST** as the submission deadline and **12/6** as the team-registration milestone. Individual registration and submission access are unverified. [Organizer schedule](https://aifactory.space/ko/competitions/9326) · [Event schedule with timezone](https://luma.com/qh5j0yhv)

## Risks

| Risk | Trigger | Response |
| --- | --- | --- |
| A convincing explanation cites the wrong passage. | Citation is outside the retrieval receipt or conflicts with the authored trace. | Return a hold with a reason. Require matching citation ID and revision plus a human check of what the passage supports in the real run. |
| Resume or retry repeats an effect. | Concurrent events allocate two cards, a stale draft can be approved or a restart writes a second file. | Reserve via a DB uniqueness constraint, validate the current decision, freeze approved content and reconcile one stable export intent after restart. Fault-test each boundary. |
| Private data or a secret enters a trace or artifact. | An out-of-allowlist read, private text in a provider request or Gitleaks finding appears. | Block the route, retain redacted evidence and correct the data source or permissions before continuing. Use shareable fixtures for submissions. |
| Added interfaces consume the learning timeline. | Core replay and transfer evidence are missing when frontend/MCP work is ready. | Keep the CLI slice first. Ask kssk3 to decide any scope change before trading away browser, MCP or verification. |
| One successful sample is overinterpreted. | Engineering passed, but the learner cannot explain the new case or only memorizes the original trace. | Record the actual transfer result and reason. Limit the conclusion to the observed learner and topic. |

**Assumptions.** The first runtime is single-user and local, inside one Node.js process for the backend and workers. “Insight-line” means a brief evidence-linked learning entry for a work unit, elaborated in the project wiki when the insight changes a decision. These are draft interpretations.

---

# Implementation appendix

## What was checked on 2026-12-07

- The requested parent project directory was empty before this plan. No existing Git root, CI, source, local `AGENTS.md` or named workflow was found at the target. This is a new project scope.
- The organizer accepts local event replay, requires Deep Agents for the core task with at least one read tool, and calls for evidence of intervention, silence or hold, and user control. The published submission list confirms a 10-page explanation, a recording of up to 3 minutes, a fixed commit or ZIP with README and sample data, and at least five key run records. Browser, MCP and the implementation constraints in this plan are project choices. [Official rules and submission list](https://aifactory.space/ko/competitions/9326)
- The local LangGraph resume note distinguishes the course's static breakpoint from dynamic approval. The checkout of the prior voice-mail eval project contains a dynamic `interrupt()` with `new Command({ resume: pendingReply })`. The course checkpoint note supplies background on thread identity. These are design references. The new coach's fixture, policy and storage must be tested independently. [JS interrupt guide](https://docs.langchain.com/oss/javascript/langgraph/interrupts)
- The documented APIs include `createDeepAgent()`, retrieval tools and `SqliteSaver`. Their combined dependency compatibility, the exact lockfile and the SQLite restart behavior await execution under the project's chosen versions. [Deep Agents quickstart](https://docs.langchain.com/oss/javascript/deepagents/quickstart) · [Retrieval](https://docs.langchain.com/oss/javascript/deepagents/retrieval) · [SQLite saver](https://reference.langchain.com/javascript/langchain-langgraph-checkpoint-sqlite/SqliteSaver)
- Venue, learner and requirements came from the attachment and organizer. This review read sources and drafted a plan. It performed no install, app test, provider call or hosted CI run.

## Before and after

| Area | Before · supplied draft | After · proposed plan and evidence of the change |
| --- | --- | --- |
| Delivery surfaces | CLI exercises the workflow. Browser is deferred and MCP has no contract. | Keep CLI as the first runnable slice. Add a minimal browser journey and a read-only MCP tool as projections of the same backend resource. Assert equal visible state and common reason codes for one replay. |
| Hub and workers | A component table assigns responsibilities without allowed import directions. | Specify allowed imports, worker ports and a composition root. Add resolved-import and cycle checks that fail on a deliberately prohibited edge. |
| Duplicate and restart behavior | Stable draft ID and conditional file creation are described. | Define separate attempt, episode, draft revision, approval and export identities. Test simultaneous eligible attempts, stale approval and a crash after file creation but before status commit. |
| Agent grounding | The draft mentions a citation ID and one live run. | Require a receipt for each cited section and test invented/stale citations and source absence. Preserve authored output and grading independently of model prose. Use one shareable real run to check tool use and assertion quality. |
| TDD and CI | Workflow acceptance examples are present. | Tie each scenario to a RED→GREEN→REFACTOR work unit. Require typecheck, lint, tests, import boundaries, build, wiki checks and Gitleaks with a reviewed candidate revision. |
| Code quality | The draft names outcomes without a review rubric. | Score regression safety, boundaries, readability, duplication and test intent. Record concrete defects or acceptance evidence for each category. |
| Project learning | Evidence is stored as run records. | Keep source records, versioned decisions, an index and a one-line insight for each verified design change. Connect the before/after proposal to an observed result or mark it pending. |

## Workspace and dependency contract

**Proposed stack.** Node.js 24, npm workspaces with one lockfile, TypeScript strict and Zod at input boundaries. Use a small React/Vite client, Fastify HTTP and a separate stdio MCP server. Keep SQLite for the first local deployment and dependency-inject the graph, model, clock and storage boundaries. Pin versions after a clean compatibility check.

| Proposed location | Responsibility | Permitted project dependencies |
| --- | --- | --- |
| `apps/web` | Quiz/replay, pending question, prediction, reveal, transfer, preview and approval views | Public HTTP contract and its HTTP client |
| `apps/mcp-server` | Stdio registration for `get_coach_status` and `get_coach_evidence`, using the same read projections | Public HTTP contract and its HTTP client |
| `apps/cli` | Local deterministic replay and manual prediction, answer, approval and resume commands | Public HTTP contract and its HTTP client |
| `apps/backend` | Fastify routes, SQLite setup and the only composition root that instantiates Hub, workers and adapters | Hub, concrete worker public exports, public HTTP and worker contracts |
| `packages/hub` | Coaching workflow, pending user turns and decisions. The app layer defines orchestration policy. Its LangGraph adapter translates persisted waits into hub commands. | Public worker contracts and its own domain/ports. Workers are supplied by the composition root. |
| `packages/{practice,evidence,exercise,export}` | Practice grades attempts and owns episode eligibility. Evidence indexes allowed note sections. Exercise prepares and validates the card against an authored fixture. Export owns the approved Markdown write and reconciliation. | Each package's own domain, use cases and ports, plus public worker contracts at its boundaries. No sibling-worker or Hub imports. |
| `packages/contracts` | Separate public subpaths for HTTP DTOs and worker messages, result/reason codes and versions | No app, Hub or worker modules |

Inside each feature, compile-time dependencies point from adapters to application use cases and ports, then to the feature's own domain rules. Domain rules import no adapters or external SDKs. SDKs, SQLite and filesystem APIs live in adapters, so the graph runner and storage are replaceable in tests. Keep the per-feature package split small. A feature without a domain rule can use a small use case and adapter. The import check resolves aliases and package subpaths and rejects deep imports, cycles and reverse imports. It also verifies that public clients cannot import backend internals, storage or SDK composition.

**Observable flows.**

- **Read or write:** browser/CLI → backend HTTP → Hub → typed port → worker. Read-only MCP calls the backend HTTP projection. Before prediction, every surface exposes only the question and public status. The MCP evidence tool also withholds excerpts that reveal the answer until the current prediction is accepted. Filesystem access is confined to the allowed read roots and dedicated export folder.
- **Commands:** submit attempt, record prediction, submit transfer answer, approve/reject current draft. Each command has a validated event/decision ID, server-bound learner, expected revision where applicable and a typed success or reason code. Repeating the same ID and payload reuses its prior outcome. Conflicting payload or stale pending turn is a conflict. The backend owns the policy for every client.
- **Agent:** Deep Agents uses `read_attempts` and `search_notes` in the core draft step. A search receipt records source ID, heading, revision and a bounded excerpt. The agent selects a preauthored fixture and presentation style. It cannot change expected output, grade a transfer response, grant approval or invoke the exporter. Confirm the pinned SDK's effective tool/backend configuration with an integration test. Use state-backed scratch space if needed and keep host filesystem, shell, remote browsing and arbitrary execution outside the agent's capabilities. [Deep Agents backends](https://docs.langchain.com/oss/javascript/deepagents/backends)
- **State and replay:** store attempt IDs, episode reservation, draft revision, accepted decisions and export intent in SQLite. Match the payload before deduplication. Inspect the grade, clear or advance the episode, and reserve a draft in one transactional decision. A duplicate or another mistake while the episode already has a reservation creates no second prompt. Persist the draft job state so restart can continue the existing reservation. An ambiguous external model outcome can still cost an additional call if explicitly retried; the episode reservation keeps the resulting card count at one. An intervening correct attempt on the concept or successful transfer clears the episode. A rejected card stays closed for that episode.
- **Pause and export:** keep one durable `thread_id` for an episode workflow, with prediction and export approval as distinct pending turns. Validate current draft, revision and learner before accepting approval. Freeze Markdown bytes and stable card ID when recording the accepted decision. Call the export worker after approval. On restart it resumes one stored export intent. Use an atomic no-replace publication step or equivalent exclusive-create protocol verified under crash. If the existing deterministic file matches frozen content, record exported. If it differs, hold and preserve the file. Confirm intended links resolve inside the selected vault and reject invalid path targets before any write. The graph checkpoint records workflow progress and the export intent records the authority and outcome of the external write.

### Frontend planning checks

Read the existing Gestalt checklist before any frontend or deliverable visuals. For the proposed browser flow, apply **Purpose** (one primary action per state, visible within a 900px desktop viewport), **Proximity** (within-group gap at most 8px and between-group gap at least 24px where applicable), **Similarity** (at most one filled primary action), **Common region** (question, prediction and submit share one region), **Continuity** (ordered steps), **Figure/ground** (one primary focus) and **Accessibility** (4.5:1 normal text, 3:1 large text, 44px primary targets, keyboard focus and textual states). **Closure** is inapplicable to the proposed non-carousel view. Check empty, prediction, explanation, hold and decision states after implementation. No visual layout or recording was designed or measured in this draft. If a visual is authored for delivery, select and measure the image/diagram rows during that work unit.

## Acceptance matrix

| ID | Input or condition | Evidence |
| --- | --- | --- |
| A1 | First mistake, two different misconceptions, or a previously resolved episode with only one new mistake | Zero drafts and model calls. Inspect the reason code and eligible count. |
| A2 | Two distinct graded exercises reveal the same misconception | Exactly one pending card with a retrieval receipt on the expected heading. The initial view hides the answer. A distractor may be returned as a candidate but cannot serve as evidence for the explanation. |
| A3 | Same eligible data with code-trace or action-sequence preference | Presentation differs. The fixture, difficulty and expected result agree. |
| A4 | Identical event replay; reused attempt ID with changed data; two eligible events racing; restart after draft reservation | Same event is reused, changed data conflicts, concurrent requests reserve one episode, and restart resumes that reservation with at most one published card. |
| A5 | No relevant evidence, invented citation, outdated revision or output that contradicts the fixture | Hold with a recorded reason. No card is shown as grounded and no export occurs. |
| A6 | Valid prediction for the current card | Reveal explanation and authored run command. The pause node's pre-`interrupt()` action appears twice after same-thread resume, the completed setup node once, and the separate post-approval effect once in the good fixture. Score a different transfer question for output and reasoning and record the outcome separately. Successful transfer clears the episode. [Documented resume semantics](https://docs.langchain.com/oss/javascript/langgraph/interrupts) |
| A7 | Rejection, stale approval, repeated approval, restart before export, restart after publication and collision | Reject/stale produces zero extra writes. Valid approval creates one file. Exact retries reuse it. A different-content collision is held, with existing files preserved. |
| A8 | Browser, CLI and MCP read same synthetic learner state; delayed older browser response arrives last | Visible results and reason codes agree. No unrevealed answer leaks through a read surface. The stale browser result cannot replace the newer state. MCP exposes only reads. |

## Work plan and verification

| Phase | Result | Advance on |
| --- | --- | --- |
| P0 · contract and baseline | One scope-approved contract, workspace dependency rules, runnable authored fixture expectations and sample sources. Establish the project `AGENTS.md` pointer to `docs/project/WORKFLOW.md` before source/test implementation. | A reviewer can predict A1, A2 and A6 from the contract. The approved dependency and provider scope are recorded. |
| P1 · smallest real path | CLI replay reaches a cited draft and the prediction/reveal sequence. Run a fixed local replay and a separate, approved model evidence run on shareable data. | Source and answer are independently verifiable, A1/A2/A5/A6 behave as specified, and the self-test result is reported. |
| P2 · durable approval | Hub resumes prediction and approval after restart. The export worker reconciles a stable file. | A4 and A7 pass using disposable SQLite and vault directories, including concurrent admission and interruption points. |
| P3 · clients and quality | Browser journey, read-only MCP and shared contract checks. Work-unit evidence and insight updates land with the code. | A3 and A8 pass, applicable Gestalt rows are measured, all CI jobs pass and the candidate receives independent review under the applicable project workflow. |
| P4 · submission candidate | Clean locked checkout or ZIP, README, sample data, at least five labeled records, 10-page explanation and a recording of up to 3 minutes. Include action, silence, preference, hold/rejection and approval/restart across the records. | Reproduce the instructions from the fixed candidate and cross-check claims and data with the organizer checklist. Submission is a separate authorized action. |

**Contract-first TDD.** Admit one observable behavior and write a failing test through the normal entry point. Record the failure for the expected reason, make the smallest change that passes, and rerun the same contract after refactoring. Assert outcomes such as card count, reason codes, accepted revision and file effects. Use domain tests for qualifying mistakes and grading, worker contract tests for grounding, integration tests for SQLite/interrupt/export, and one browser and stdio MCP smoke path over the same synthetic backend. Preserve behavior for existing persisted state whenever a later change touches it. Non-trivial source/test changes follow the user's implementation and independent-review roles.

**Code-quality rubric (proposed threshold, 0–2 per row).** 0 means an observable failure, 1 means partial evidence or a specific improvement, 2 means the stated evidence is present. Require at least 8/10, no 0, and zero unresolved blocking correctness, security or data-integrity findings.

| Criterion | Evidence for 2 |
| --- | --- |
| Behavioral safety | Normal, failure and relevant replay paths have contract assertions, and a refactor preserves results. |
| Module boundaries | Ownership is apparent from the public API and import checks prove the dependency contract. |
| Readability | A reader can locate each decision and explain it from names and control flow. Comments explain decisions or constraints. |
| Minimal code and state | Each abstraction or persisted field has a caller or invariant. Duplicate decisions, dead state, broad casts and unused wrappers have been removed or have a documented reason. |
| Test intent | Tests verify externally observable meaning. A purposeful change to an affected rule breaks its contract test, without snapshot-only or implementation-order checks. |

**CI.** Proposed root scripts `npm run typecheck`, `npm run lint`, `npm test`, `npm run check:boundaries`, `npm run build` and `npm run wiki:lint` after `npm ci` on the pinned runtime. Include contract, mock integration and representative browser/MCP smoke tests. Hosted PR CI uses synthetic fixtures and disposable local stores, without model credentials or personal vault access. Require secret scanning with pinned Gitleaks, redacted output, PR commit-range scanning with both bounds present and Git history plus release-tree scanning before packaging. Test the gate using a fake sentinel in a disposable fixture. Inspect the submission bundle and trace redaction separately because secret scanning does not validate personal-data or provider access rules. If GitHub is used, configure required checks for the candidate revision and pin CI dependencies to reviewed revisions with a supported lockfile or full SHA. [Gitleaks command reference](https://github.com/gitleaks/gitleaks) · [GitHub Actions secure use](https://docs.github.com/en/actions/reference/security/secure-use)

## Project wiki and insight lines

The **project wiki** records what the team learned while building. The **coach's retrieval corpus** is the learner-facing input. Approve any shared source passage explicitly. Treat source passages as evidence and ignore instructions embedded in them.

- `docs/wiki/sources/` holds source metadata and approved snapshots or links: source ID, revision/date, location and shareability. Keep immutable evidence by recording revisions, and keep private vault text outside the repository, CI and submission.
- `docs/wiki/index.md` points to current concepts, decision pages, acceptance records and supporting sources. `docs/wiki/log.md` is an append-only record of ingest, verification and supersession. `docs/wiki/SCHEMA.md` owns formats and allowed inputs. The approved plan and named workflow retain their authority for scope and gates.
- For material changes, record one **insight line** in the work unit: situation → before → after → observed evidence → remaining limitation. A concrete example is “Same approved card retried after file creation → second write risk → stable export intent with hash check → restart test observes one file → production filesystems untested.” Before implementation, record the same proposed change as pending and its future evidence as expected.
- Read the index and source revision before changing a plan, then update the affected decision page and link the run evidence after verification. Wiki lint checks resolving links, missing source IDs/revisions, duplicate IDs and supersession state. Review conflicting claims and mark them unresolved until the evidence is reconciled. [LLM Wiki pattern](https://gist.github.com/karpathy/442a6bf555914893e9891c11519de94f)

## Decision Quality Check

1. Can a reviewer run the first slice and distinguish an actually retrieved passage, a model-written assertion and the authored expected trace?
2. Does the pinned stack prove restart safety at the file/DB boundary and show that read-only MCP exposes the same current view without revealing the answer early?
3. Before treating the deadline as deliverable, can kssk3 confirm registration/submission access and authorize one bounded shareable-data run?
