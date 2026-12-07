# AFTER-1477 verification

The local candidate was checked on 2026-12-07 KST with Node 24.21.0. Source and configuration live in the dedicated project folder. This record is for local execution.

## Executed checks

- `npm ci --ignore-scripts --no-audit --no-fund` installed from the lockfile.
- `npm run ci:local` passed type checking, ESLint, the import rule, tests, TypeScript build, wiki check and a redacted Gitleaks tree scan. The test runner reported 20 passed, 0 failed, 0 skipped. Gitleaks reported no findings in its configured source scope.
- The unpublished authored LangGraph fixture was executed by the worker suite. The approved trace was `setup → before → before → after → export`. The rejected trace ended at `after`.
- A browser smoke run used a loopback instance with a disposable SQLite database and export directory. Two distinct wrong answers reached prediction, the trace stayed hidden until prediction, the transfer answer was marked correct, and approval displayed a saved card. With a 967 px viewport, the primary actions in quiz and prediction ended at 657 px and 573 px. Both views showed one primary action, a 44 px hit area, an 8 px label/input gap and a common region for action and input. The measured contrast was 16.24:1 for text on the lesson panel and 11.79:1 for the primary button. Tab focus produced a visible 3 px outline on the first select. Quiz and prediction measurements were taken before the access-boundary repair. The repaired build was checked in a fresh browser with a pending export.
- The domain suite fault-injected a post-write acknowledgement failure and checked recovery after reopening SQLite. The same approval left exactly one artifact. Other tests cover a correct answer racing a pending draft, two SQLite connections handling the same episode, and rejected writes.
- Repair checks confirmed that a public GET and a local read-only credential cannot obtain a write session. An authorized browser with a new tab recovered an already-approved export after the server stopped and started again. The original tab and its command ID were unavailable. The temporary export directory had exactly one artifact.

## Five local execution outcomes

| Scenario | Observed result |
| --- | --- |
| First mistake and exact duplicate | The same `ATTEMPT_RECORDED` result, with no card. |
| Second distinct exercise | One `COACHING_READY` card with the bundled source and revision. |
| Read-only MCP | The official stdio client saw one status tool and the same public prediction payload as CLI. |
| Prediction and transfer | No trace in the initial payload. The submitted prediction exposed the authored trace. The transfer result was recorded. |
| Restart and rejection | The same approval after restarting reused one Markdown file. An action-style rehearsal reached rejection and wrote no additional card. |

## Evidence boundaries

Draft generation is deterministic and uses bundled synthetic content. The executable LangGraph fixture is a separate learning sample. The application stores its own session state in SQLite. A process stopped after reserving draft work can leave `COACHING_PENDING`; automated redelivery of uncertain draft work is outside the tested path. Deep Agents provider integration, external embeddings, hosted CI, live personal vaults and submission are unverified. The GitHub Actions template specifies history scanning for a future repository. The local checkout had no Git history or remote for that job.

## COACH-GATE-1542 · Protected reads and the current web client

- The project’s HTTP suite covered ordinary public assets, default authentication for new routes, denied anonymous practice status and preserved authorized projections. The added default-authentication test failed before the patch and passed after it.
- Integrated local CI passed type checking, ESLint, module boundaries, 21 tests with zero skips, TypeScript build, wiki validation and a redacted Gitleaks scan without findings. Compiled CLI and official stdio MCP smoke checks also passed.
- Local Chrome with the compiled candidate and a real loopback backend, disposable SQLite and a disposable export directory. The app viewport measured 390 × 844 CSS px. Step indicators were hidden before connecting. The quiz displayed seven radio choices, steps 1–5 and one primary button. The button ended at 834 px, had a 56 px target and a 6.37:1 contrast ratio. Keyboard focus showed a 3 px outline. The prediction had one question, an 8 px field gap and a primary button ending at 527 px. Opening and closing the evidence disclosure preserved the typed prediction. Prediction details were withheld until submission. Save and reject had the same fill and an area ratio of 1.00. Feedback was inside the lesson region. The correct transfer answer and approval produced one Markdown file. In a separate restart rehearsal a fresh browser rejected the read-only key for login and an authorized session recovered an existing approval. SQLite showed the exported phase and the temporary directory contained one Markdown file. Both browser tabs were closed and temporary servers and directories stopped or removed.
