# Web UI rules

Read this before any change under `apps/web`. Pick the rows that apply in the plan, then measure after the change. Sources: [NN/g proximity](https://www.nngroup.com/articles/gestalt-proximity/), [NN/g common region](https://www.nngroup.com/articles/common-region/), [WCAG 2.2](https://www.w3.org/TR/WCAG22/) 1.4.1 and 1.4.3, and the FTC report on dark patterns (2022) for false hierarchy.

| Principle | Rule for this app | How to measure |
| --- | --- | --- |
| Purpose | One task and one primary action per state. The primary action is visible in the first screen (1280×900 desktop, 390×844 mobile). | Bottom of the primary action ≤ viewport height |
| Similarity | At most one filled button at a time. | Count of filled buttons per state ≤ 1 |
| No false hierarchy | A decision the learner owns (save the card or not) uses an equal-weight pair, each with its consequence in text. Never a filled "yes" next to a weaker "no". | Same fill, area ratio within 0.9–1.1 |
| Proximity | 8px inside a group (label, field, its choices), 24px between groups. The question labels its own answer box. | Question → answer box ≤ 48px |
| Common region | Question, answer, action and the status message share one box. Status sits right under the action that caused it. | Status inside `.lesson`, ≤ 16px under the action group |
| Continuity | Numbered steps 1–5 (문항 풀기, 예측, 전이 문제, 저장 결정, 완료) with `aria-current="step"`. The connect screen comes before step 1 and shows no steps. | Step list and current step present |
| Figure and ground | One question is the figure. Earlier questions, explanations and traces sit in the quiet `.recap` box below it. | One `.question` per state |
| Visible choices | Answer options a learner compares are radio choices, not a `<select>`. | Options hidden in selects = 0 |
| Accessibility | Text contrast 4.5:1 (3:1 for large text), targets ≥ 44px, a visible focus outline, state in text or symbol as well as colour (✓/✗, "오류:"). | Contrast, height and Tab-order checks |

## Visual direction

The rules above fix structure, not look. The look follows Korean product UI such as Toss (grey page, one white sheet, large question type, rounded grey choice rows, one full-width filled button) and one-question-per-screen learning flows.

- One accent: Obsidian violet `#5b45d9` for the current step, the chosen answer and the single primary button.
- Type: the question is the largest text on the screen (about 1.6rem, bold). The step label above it is small violet text. `word-break: keep-all` keeps Korean words whole.
- Signature: the execution order is drawn as a node track. Pause, resume and re-run nodes carry ⏸ ▶ ↻ as well as a tint, because re-execution after resume is what every exercise teaches.
- The save decision uses two identical outlined buttons, never the accent fill.

## Waiting, failure and retry

References: Refero (the Slack search screen keeps the current channel visible while you search) and Uiverse loading patterns (skeleton for a first load whose layout is known, a spinner and a named action for one action of unknown length).

| State | Rule | Check (mocked API) |
| --- | --- | --- |
| First load | Skeleton shaped like the lesson sheet, `aria-busy="true"`, no step bar and no connect form until the first answer arrives | Skeleton shown, connect form absent |
| Evidence | Evidence notes open in place (`details`). The question, the step and the typed answer stay | Answer unchanged after opening |
| Sending | Only the clicked button shows a spinner and what it does (「예측을 보내는 중…」, 「카드 저장 중…」). The status line repeats it for screen readers | Spinner and text on that button only |
| Failure | The typed answer and the quiz picks stay. The same button reads 「다시 시도 · …」 and the status says the input is kept | Answer kept, retry label on the failed button only |
| Retry | The same request content reuses the same `attemptId` or `commandId` until it succeeds, so the server replays it instead of writing twice | Same id on the first try and the retry |

## Measured result

The check ran on 2026-12-07 with a mocked API (no backend and no model), 7 scenes: quiz, prediction, transfer, approval, exported, connect, and mobile quiz.

| Rule | Before | After |
| --- | --- | --- |
| Equal-weight save decision | Filled 「카드 저장 승인」 next to outlined 「저장 거절」, 1.34× area | Same outline, area ratio 1.00, consequence under each |
| Status in the task box | Outside the card in all 7 scenes, 43px from the button | Inside, 12px under the action group |
| Numbered steps | None | 5 steps with the current one marked |
| Choices hidden in dropdowns | 7 options in 3 selects | 0 (7 radio choices) |
| Question → answer box | 125px (prediction), 250px with two questions on screen (transfer) | 8px, one question per state |
| Contrast failures, targets under 44px, filled buttons over 1 | 0, 0, 0 | 0, 0, 0 |
| Failing rule × scene | 19 | 0 |

The waiting, failure and retry checks passed 8 of 8 on 2026-12-07 with the same mocked API. The measuring scripts are not part of CI yet because it needs `playwright-core` and a local Chrome. Learner outcomes (time, error rate) are not measured.

## Real backend run

On 2026-12-07 the built web UI ran against the local backend (temporary data folder, synthetic fixtures, no model): connect with the write key, two different exercises answered with the same misconception, prediction, transfer, save. One Markdown card was written and the save and skip buttons had the same look. Findings from real data: the trace has no pause or resume words, so a step that runs again is now marked ↻ as a re-run; the fixture text is English inside a Korean UI; the transfer question expects the exact words `before-interrupt` or `after-approval` in a free-text box, so a correct explanation in Korean is graded wrong. The last two are content and contract issues, not styling.
