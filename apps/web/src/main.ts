import type { Attempt, CardView, Command, Result } from "../../../packages/contracts/src/index.js";

const activity = document.getElementById("activity");
const status = document.getElementById("status");
const refreshButton = document.getElementById("refresh");
const stepList = document.getElementById("steps");
if (!(activity instanceof HTMLElement) || !(status instanceof HTMLElement)
  || !(refreshButton instanceof HTMLButtonElement) || !(stepList instanceof HTMLOListElement)) {
  throw new Error("Coach screen is incomplete");
}

const refresh = refreshButton;
const steps = stepList;
const feedback = status;

const messages: Record<string, string> = {
  "NO_PRACTICE": "아직 제안된 연습이 없습니다.",
  "ATTEMPT_RECORDED": "답변을 기록했습니다.",
  "COACHING_READY": "새 연습을 준비했습니다.",
  "COACHING_PENDING": "연습 문제가 준비 중입니다.",
  "COACHING_CANCELLED": "연습 대상이 변경되었습니다.",
  "COACHING_INTERRUPTED": "연습 문제 준비가 중단되었습니다.",
  "EVIDENCE_UNAVAILABLE": "연습을 제안할 학습 근거가 부족합니다.",
  "PREDICTION_RECORDED": "예측을 기록했습니다. 해설을 확인하세요.",
  "TRANSFER_RECORDED": "전이 문제 답변을 기록했습니다.",
  "EXPORTED": "카드를 저장했습니다.",
  "REJECTED": "카드 저장을 거절했습니다.",
  "EXPORT_PENDING": "카드 저장을 다시 시도할 수 있습니다.",
  "EXPORT_CONFLICT": "같은 이름의 다른 카드가 있습니다. 기존 파일을 확인하세요.",
  "STALE_COMMAND": "실습 단계가 바뀌었습니다.",
  "ATTEMPT_CONFLICT": "이미 기록된 답변과 내용이 다릅니다.",
  "COMMAND_CONFLICT": "이미 기록된 요청과 내용이 다릅니다.",
  "OK": "실습 상태를 불러왔습니다.",
  "forbidden": "로컬 쓰기 키를 입력해 연결하세요.",
  "invalid_request": "입력 형식을 확인하세요.",
};
/** One numbered step per phase so the learner sees where the current screen sits in the flow. */
const STEP_NAMES = ["문항 풀기", "예측", "전이 문제", "저장 결정", "완료"] as const;
const STEP_OF_PHASE: Record<CardView["phase"], number> = {
  prediction: 1, transfer: 2, approval: 3, export_pending: 3, exported: 4, rejected: 4,
};
const HEADING_OF_PHASE: Record<CardView["phase"], string> = {
  prediction: "실행 순서 예측", transfer: "전이 문제", approval: "카드 저장 결정",
  export_pending: "카드 저장 재시도", exported: "카드 저장 완료", rejected: "저장하지 않고 마침",
};

let card: CardView | undefined;
let sequence = 0;
let busy = false;
let needsSession = true;
let loaded = false;
/** Key of the action whose request failed; its button offers the retry in the same place. */
let retryKey: string | undefined;
/** Typed answers and quiz picks survive re-renders and failed requests. */
const drafts = new Map<string, string>();

/**
 * Small per-tab memory for the learning flow: the typed prediction, whether its feedback was seen, and the chosen
 * transfer option. It survives a reload in this tab only; without storage the flow still works, just without memory.
 */
const memo = {
  save(kind: "prediction" | "reviewed" | "pick", draftId: string, value: string) {
    try { sessionStorage.setItem(`coach-${kind}:${draftId}`, value); } catch { /* optional */ }
  },
  load(kind: "prediction" | "reviewed" | "pick", draftId: string) {
    try { return sessionStorage.getItem(`coach-${kind}:${draftId}`) ?? undefined; } catch { return undefined; }
  },
};

/** After a prediction the next screen is its feedback (Brilliant, Duolingo), until the learner moves on. */
function showsPredictionFeedback(current: CardView) {
  return current.phase === "transfer" && memo.load("reviewed", current.draftId) !== "yes" && drafts.get(`${current.draftId}:reviewed`) !== "yes";
}
const quizPicks = new Map<string, string>();
/** The same request content keeps the same id until it succeeds, so a retry is a replay, not a second write. */
const pendingIds = new Map<string, string>();

function stableId(key: string) {
  let id = pendingIds.get(key);
  if (id === undefined) {
    id = crypto.randomUUID();
    pendingIds.set(key, id);
  }
  return id;
}

/** What the clicked button says while its request runs, and the key that marks it for retry. */
interface Trigger { button: HTMLButtonElement; key: string; pending: string }

function element<K extends keyof HTMLElementTagNameMap>(tag: K, value?: string, className?: string) {
  const node = document.createElement(tag);
  if (value !== undefined) node.textContent = value;
  if (className !== undefined) node.className = className;
  return node;
}

function button(label: string, style: "primary" | "secondary" | "neutral", type: "submit" | "button" = "button", key?: string) {
  const node = element("button", key !== undefined && key === retryKey ? `다시 시도 · ${label}` : label, style);
  if (key !== undefined) node.dataset.key = key;
  node.type = type;
  node.disabled = busy;
  return node;
}

function actionRow(...buttons: HTMLButtonElement[]) {
  const row = element("div", undefined, "actions");
  row.append(...buttons);
  return row;
}

function field(label: string, input: HTMLTextAreaElement | HTMLInputElement, className?: string) {
  const group = element("div", undefined, "input-group");
  const text = element("label", label, className);
  text.htmlFor = input.id;
  group.append(text, input);
  return group;
}

/** Visible radio choices: answer options a learner compares must not hide inside a dropdown. */
function choices(name: string, legend: string, pairs: readonly (readonly [string, string])[], inline = false, preset: string | null = pairs[0]?.[0] ?? null) {
  const group = element("fieldset");
  group.append(element("legend", legend));
  const list = inline ? element("div", undefined, "inline") : group;
  pairs.forEach(([value, label]) => {
    const choice = element("label", undefined, "choice");
    const input = element("input");
    input.type = "radio";
    input.name = name;
    input.value = value;
    input.checked = value === preset;
    choice.append(input, element("span", label));
    list.append(choice);
  });
  if (inline) group.append(list);
  return group;
}

function chosen(form: HTMLFormElement, name: string) {
  const value = new FormData(form).get(name);
  return typeof value === "string" ? value : "";
}

function heading(title: string, question?: string) {
  const head = element("div", undefined, "head");
  head.append(element("h2", title));
  if (question !== undefined) head.append(element("p", question, "question"));
  return head;
}

/** Errors carry the word "오류" as well as the colour. */
function notify(message: string, error = false) {
  feedback.textContent = error && message ? `오류: ${message}` : message;
  if (error) feedback.dataset.tone = "error";
  else delete feedback.dataset.tone;
}

/** Done steps show ✓, the current one a filled mark and aria-current: never colour alone. */
function renderSteps(current: number | undefined) {
  steps.replaceChildren();
  steps.hidden = current === undefined;
  if (current === undefined) return;
  steps.style.setProperty("--progress", String(current / (STEP_NAMES.length - 1)));
  STEP_NAMES.forEach((name, index) => {
    const item = element("li");
    const done = index < current;
    item.dataset.state = done ? "done" : index === current ? "current" : "todo";
    if (index === current) item.setAttribute("aria-current", "step");
    item.append(element("span", done ? "✓" : String(index + 1), "mark"), element("span", name));
    if (done) item.append(element("span", " (완료)", "sr-only"));
    steps.append(item);
  });
}

function showPending(trigger: Trigger) {
  const spinner = element("span", undefined, "spinner");
  spinner.setAttribute("aria-hidden", "true");
  trigger.button.replaceChildren(spinner, document.createTextNode(trigger.pending));
  trigger.button.dataset.loading = "true";
}

async function request(
  path: string, payload?: Attempt | Command | Pick<Command, "draftId" | "revision">, writeKey?: string, trigger?: Trigger,
) {
  const current = ++sequence;
  busy = true;
  refresh.disabled = true;
  for (const node of activity?.querySelectorAll("button") ?? []) node.disabled = true;
  if (trigger) showPending(trigger);
  notify(trigger?.pending ?? "불러오는 중입니다.");
  try {
    const init: RequestInit = { redirect: "error" };
    if (writeKey !== undefined) {
      init.method = "POST";
      init.headers = { authorization: `Bearer ${writeKey}` };
    } else if (payload !== undefined) {
      init.method = "POST";
      init.headers = { "content-type": "application/json" };
      init.body = JSON.stringify(payload);
    }
    const response = await fetch(path, init);
    if (current !== sequence) return;
    if (writeKey !== undefined && response.ok) {
      await request("/api/practice");
      return;
    }
    if (response.status === 403) {
      needsSession = true;
      card = undefined;
    } else if (response.ok) {
      needsSession = false;
    }
    const result = await response.json() as Result;
    if (current !== sequence) return;
    if (result.card) card = result.card;
    else if (response.ok && payload === undefined) card = undefined;
    const serverFailed = response.status >= 500;
    if (trigger && response.ok) pendingIds.clear();
    retryKey = trigger && serverFailed ? trigger.key : undefined;
    const message = messages[result.code] ?? (response.ok ? "요청을 처리했습니다." : "요청을 처리하지 못했습니다.");
    notify(serverFailed && trigger ? `${message} 입력은 그대로 있어요. 같은 버튼으로 다시 시도하세요.` : message, !response.ok);
  } catch {
    if (current === sequence) {
      retryKey = trigger?.key;
      notify(trigger ? "로컬 서버에 연결할 수 없습니다. 입력은 그대로 있어요. 같은 버튼으로 다시 시도하세요."
        : "로컬 서버에 연결할 수 없습니다.", true);
    }
  } finally {
    if (current === sequence) {
      loaded = true;
      busy = false;
      refresh.disabled = false;
      render();
    }
  }
}

function login(container: HTMLElement) {
  container.append(heading("로컬 코치 연결", "서버를 시작할 때 지정한 로컬 쓰기 키를 입력하세요."));
  const form = element("form");
  const key = element("input");
  key.id = "write-key";
  key.type = "password";
  key.autocomplete = "off";
  key.required = true;
  key.maxLength = 1024;
  form.append(field("로컬 쓰기 키", key), actionRow(button("연결", "primary", "submit")));
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    if (busy) return;
    const value = key.value;
    key.value = "";
    if (value) void request("/api/session", undefined, value);
  });
  container.append(form);
}

function quiz(container: HTMLElement) {
  container.append(heading("1단계 · 문항 풀기", "문항을 고르고, 재개했을 때 무엇이 다시 실행되는지 답하세요."));
  const form = element("form");
  form.append(
    choices("exercise", "풀 문항", [["q-before", "1. 중단 직전 로그가 재개될 때"], ["q-resume", "2. 이전 노드와 중단 노드의 재실행"]]),
    // No preset: a preselected answer would hand the learner the correct option.
    choices("answer", "내 답변", [
      ["correct", "중단한 노드의 시작부터 다시 실행한다"],
      ["wrong", "중단 직전까지 실행한 줄은 다시 실행하지 않는다"],
      ["other", "완료된 노드를 포함해 그래프 전체가 다시 실행한다"],
    ], false, null),
    choices("preference", "해설 보기 방식", [["trace", "실행 로그 먼저"], ["actions", "동작 흐름 먼저"]], true),
    actionRow(button("답변 기록 제출", "primary", "submit", "attempt")),
  );
  for (const [name, value] of quizPicks) {
    const input = form.querySelector<HTMLInputElement>(`input[name="${name}"][value="${value}"]`);
    if (input) input.checked = true;
  }
  // Same pattern as the transfer question: submit waits for an answer, and says so.
  const answerPrompt = "내 답변을 고르면 제출할 수 있어요.";
  const submitButton = form.querySelector<HTMLButtonElement>("button[type=submit]");
  const ready = () => { if (submitButton) submitButton.disabled = busy || !chosen(form, "answer"); };
  ready();
  if (submitButton?.disabled && !busy && feedback.dataset.tone !== "error") notify(answerPrompt);
  form.addEventListener("change", (event) => {
    const pick = event.target;
    if (!(pick instanceof HTMLInputElement)) return;
    quizPicks.set(pick.name, pick.value);
    if (pick.name === "exercise") {
      quizPicks.delete("answer");
      const answer = form.querySelector<HTMLInputElement>("input[name=answer]:checked");
      if (answer) answer.checked = false;
      if (!busy) notify(answerPrompt);
    }
    ready();
    if (chosen(form, "answer") && /고르면 제출할 수 있어요|고르세요/.test(feedback.textContent ?? "")) notify("");
  });
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    if (busy) return;
    const exerciseId = chosen(form, "exercise");
    const answerOption = chosen(form, "answer");
    if (!answerOption) {
      notify("내 답변을 하나 고르세요.", true);
      form.querySelector<HTMLInputElement>("input[name=answer]")?.focus();
      return;
    }
    const preference = chosen(form, "preference") === "actions" ? "actions" : "trace";
    const submit = form.querySelector<HTMLButtonElement>("button[type=submit]");
    void request("/api/attempts", {
      attemptId: stableId(`attempt:${exerciseId}:${answerOption}:${preference}`), exerciseId, quizRevision: "v1", answerOption, preference,
    }, undefined, submit ? { button: submit, key: "attempt", pending: "답변을 기록하는 중…" } : undefined);
  });
  container.append(form, element("p", "서로 다른 문항에서 같은 오개념이 반복되면 예측 문제를 한 건 제안합니다.", "evidence"));
}

/** My prediction and the real log in the same frame, side by side: the comparison the exercise is about. */
function comparison(current: CardView, replayable = false) {
  const compare = element("div", undefined, "compare");
  const mine = (drafts.get(`${current.draftId}:prediction`) ?? memo.load("prediction", current.draftId))?.trim();
  if (mine) {
    const own = element("div", undefined, "mine");
    own.append(element("h4", "내 예측"), element("p", mine, "typed"));
    compare.append(own);
  }
  if (replayable && isRecordedRun(current.expectedTrace)) compare.append(replay());
  else if (current.expectedTrace?.length) {
    const real = element("div", undefined, "actual");
    real.append(element("h4", "실제 로그 순서"), trace(current.expectedTrace));
    compare.append(real);
  }
  return compare;
}

/**
 * The approval-path run recorded by fixtures/interrupt-trace.mjs (LangGraph 1.7.7): the approval node logs `before`,
 * pauses in interrupt("approve"), and on resume starts again from its first line. Only a card whose log is exactly this
 * run is replayed; for any other log the pause and resume lines are unknown, so the plain log stays.
 */
const RECORDED_RUN = ["setup", "before", "before", "after", "export"] as const;
const APPROVAL_NODE = ['log("before")', 'interrupt("approve")', 'log("after")'] as const;
const REPLAY = [
  { line: 1, marker: "멈춘 줄", count: 2, message: "승인 응답을 기다리는 중입니다.", action: "재개 후 첫 줄 보기" },
  { line: 0, marker: "재개된 줄", count: 3, message: "승인 노드가 첫 줄부터 다시 실행되어 `before`가 한 번 더 찍혔습니다.", action: "승인 이후 로그 보기" },
  { line: 2, marker: "실행된 줄", count: 4, message: "`interrupt()`가 받은 승인값을 돌려주고 `after`가 찍혔습니다.", action: "내보내기 로그 보기" },
  { line: -1, marker: "", count: 5, message: "승인 경로가 별도 내보내기 노드까지 실행됐습니다.", action: "처음부터 다시 보기" },
] as const;

function isRecordedRun(nodes: readonly string[] | undefined) {
  return nodes?.length === RECORDED_RUN.length && nodes.every((node, index) => node === RECORDED_RUN[index]);
}

/** Step through the recorded run in place: code line, its marker and the log so far change together; focus stays. */
function replay() {
  const box = element("section", undefined, "replay");
  box.setAttribute("aria-labelledby", "replay-title");
  // As in the approved demo: a recorded synthetic run, not a live approval waiting for the learner.
  const title = element("h4", "합성 기록 재생 · 승인 노드");
  title.id = "replay-title";
  const message = element("p", undefined, "explanation");
  message.setAttribute("role", "status");
  const code = element("ol", undefined, "code");
  code.setAttribute("aria-label", "승인 노드 코드");
  const lines = APPROVAL_NODE.map((text, index) => {
    const line = element("li");
    line.append(element("code", `${index + 1}  ${text}`), element("span", undefined, "marker"));
    code.append(line);
    return line;
  });
  const logTitle = element("h4", "실제 로그");
  const log = element("div");
  const step = button("", "secondary");
  step.classList.add("replay-step");
  let index = 0;
  const show = () => {
    const state = REPLAY[index] ?? REPLAY[0];
    lines.forEach((line, at) => {
      const active = at === state.line;
      line.toggleAttribute("aria-current", active);
      if (active) line.setAttribute("aria-current", "true");
      const marker = line.querySelector(".marker");
      if (marker) marker.textContent = active ? state.marker : "";
    });
    const track = trace(RECORDED_RUN.slice(0, state.count));
    for (const rerun of track.querySelectorAll(".sr-only")) {
      rerun.textContent = " (재실행)";
      rerun.className = "rerun-label";
    }
    log.replaceChildren(track);
    message.textContent = state.message;
    inlineCode(box);
    step.textContent = state.action;
  };
  step.addEventListener("click", () => { index = (index + 1) % REPLAY.length; show(); });
  box.append(title, message, code, logTitle, log, step);
  show();
  return box;
}

/** On later steps the earlier explanation stays one click away instead of competing with the current question. */
function recap(current: CardView) {
  const box = element("details", undefined, "recap");
  const body = element("div", undefined, "recap-body");
  body.append(element("p", current.question, "asked"), comparison(current));
  if (current.explanation) body.append(element("p", current.explanation, "why"));
  box.append(element("summary", "앞 해설 다시 보기"), body);
  return box;
}

/** The verdict sits above the next decision, with the answer the learner chose (Brilliant's result bar). */
function resultBand(current: CardView) {
  if (current.transferCorrect === undefined) return undefined;
  const band = element("div", undefined, "result-band");
  band.dataset.correct = String(current.transferCorrect);
  band.setAttribute("role", "group");
  band.setAttribute("aria-label", "전이 문제 결과");
  band.append(element("p", current.transferCorrect ? "✓ 전이 문제 정답이에요" : "✗ 전이 문제 오답이에요", "verdict"));
  const pick = drafts.get(`${current.draftId}:transfer`) ?? memo.load("pick", current.draftId);
  const label = current.transferOptions?.find(({ id }) => id === pick)?.label;
  if (label) band.append(element("p", `내가 고른 답: ${label}`, "picked"));
  if (!current.transferCorrect) band.append(element("p", "아래 「앞 해설 다시 보기」에서 재개 때 다시 실행되는 구간을 확인해 보세요.", "hint"));
  return band;
}

/** The execution order as a track of nodes; pause, resume and re-run carry a symbol as well as a tint. */
function trace(nodes: readonly string[]) {
  const list = element("ol", undefined, "trace");
  list.setAttribute("aria-label", "실행 순서");
  const seen = new Set<string>();
  for (const node of nodes) {
    // A step that already ran and runs again is the re-execution every exercise is about.
    const kind = /interrupt|중단/iu.test(node) ? "pause" : /재개|resume/iu.test(node) ? "resume"
      : seen.has(node) || /처음부터|다시/u.test(node) ? "rerun" : "run";
    seen.add(node);
    const symbol = { pause: "⏸ ", resume: "▶ ", rerun: "↻ ", run: "" }[kind];
    const item = element("li", `${symbol}${node}`);
    item.dataset.kind = kind;
    if (kind === "rerun") item.append(element("span", " (다시 실행)", "sr-only"));
    list.append(item);
  }
  return list;
}

/** Evidence opens in place, so the question, the step and the typed answer stay where they are. */
function evidence(current: CardView) {
  if (current.evidence.length === 0) return undefined;
  const box = element("details", undefined, "evidence");
  const list = element("ul");
  // The excerpt would give the answer away, so it is never drawn before the prediction is in.
  const reveal = current.phase !== "prediction";
  let excerpts = 0;
  for (const source of current.evidence) {
    const item = element("li");
    item.append(element("span", source.heading, "source"), element("span", ` · 리비전 ${source.revision.slice(0, 8)}`, "rev"));
    if (reveal && source.excerpt) {
      item.append(element("blockquote", source.excerpt, "excerpt"));
      excerpts += 1;
    }
    list.append(item);
  }
  const label = excerpts > 0 ? `근거 발췌 ${excerpts}개 보기` : `이 문제의 근거 노트 ${current.evidence.length}개`;
  box.append(element("summary", label), list);
  return box;
}

/** Transfer choices: the question names the radio group; nothing is preselected so the screen hints at no answer. */
function transferForm(question: string, options: NonNullable<CardView["transferOptions"]>, draftKey: string,
  send: (answer: string, submit: HTMLButtonElement) => void) {
  const form = element("form");
  const group = choices("transfer", question, options.map(({ id, label }) => [id, label] as const), false, drafts.get(draftKey) ?? null);
  group.querySelector("legend")?.classList.add("question");
  const submit = button("답변 제출", "primary", "submit", "transfer");
  // Like Brilliant's Check: nothing to submit until a choice is made, and the reason is written next to it.
  const ready = () => { submit.disabled = busy || !chosen(form, "transfer"); };
  form.append(group, actionRow(submit));
  ready();
  // A disabled button always says why, right under it; only an error message takes precedence.
  if (submit.disabled && !busy && feedback.dataset.tone !== "error") notify("선택지를 고르면 답변을 제출할 수 있어요.");
  form.addEventListener("change", () => {
    const pick = chosen(form, "transfer");
    drafts.set(draftKey, pick);
    memo.save("pick", draftKey.slice(0, draftKey.lastIndexOf(":")), pick);
    ready();
    notify("");
  });
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const answer = chosen(form, "transfer");
    if (!answer) {
      // The status line sits right under the button, so the request appears where the learner is looking.
      notify("선택지 하나를 고르세요.", true);
      group.querySelector("input")?.focus();
      return;
    }
    send(answer, submit);
  });
  return form;
}

/** The question itself labels the answer box, so question and answer sit 8px apart. */
function answerForm(question: string, prediction: boolean, draftKey: string, send: (answer: string, submit: HTMLButtonElement) => void) {
  const form = element("form");
  const input = element("textarea");
  input.id = "response";
  input.required = true;
  input.maxLength = 2000;
  input.value = drafts.get(draftKey) ?? "";
  if (prediction) input.placeholder = "로그 이름을 찍히는 순서대로 → 로 이어 적으세요.";
  input.addEventListener("input", () => {
    drafts.set(draftKey, input.value);
    if (prediction) memo.save("prediction", draftKey.slice(0, draftKey.lastIndexOf(":")), input.value);
  });
  const submit = button(prediction ? "예측 제출" : "답변 제출", "primary", "submit", prediction ? "predict" : "transfer");
  form.append(field(question, input, "question"), actionRow(submit));
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const answer = input.value.trim();
    if (!answer) {
      input.setCustomValidity("답변을 입력하세요.");
      input.reportValidity();
      return;
    }
    send(answer, submit);
  });
  input.addEventListener("input", () => input.setCustomValidity(""));
  return form;
}

/** Save or skip: an equal-weight pair, each with its consequence, so neither answer is nudged. */
function decision(command: (action: "approve" | "reject", choice: HTMLButtonElement) => void) {
  const group = element("div", undefined, "decision");
  group.setAttribute("role", "group");
  group.setAttribute("aria-label", "카드 저장 결정");
  const option = (action: "approve" | "reject", label: string, hint: string) => {
    const box = element("div", undefined, "option");
    const choice = button(label, "neutral", "button", action);
    choice.dataset.decision = action;
    choice.addEventListener("click", () => command(action, choice));
    box.append(choice, element("p", hint, "hint"));
    return box;
  };
  group.append(
    option("approve", "카드 저장", "볼트에 Markdown 카드 1개를 만듭니다."),
    option("reject", "저장하지 않기", "카드를 만들지 않고 이번 연습을 마칩니다."),
  );
  return group;
}

function practice(container: HTMLElement, current: CardView) {
  const pendingText: Record<Command["action"], string> = {
    predict: "예측을 보내는 중…", transfer: "답변을 보내는 중…", approve: "카드 저장 중…", reject: "마무리하는 중…",
  };
  const command = (action: Command["action"], source: HTMLButtonElement, answer?: string) => {
    if (busy) return;
    const next: Command = {
      commandId: stableId(`${current.draftId}:${current.revision}:${action}:${answer ?? ""}`),
      draftId: current.draftId, revision: current.revision, action,
      ...(answer === undefined ? {} : { answer }),
    };
    void request("/api/commands", next, undefined, { button: source, key: action, pending: pendingText[action] });
  };
  const draftKey = `${current.draftId}:${current.phase}`;
  const title = `${STEP_OF_PHASE[current.phase] + 1}단계 · ${HEADING_OF_PHASE[current.phase]}`;

  if (current.phase === "prediction") {
    container.append(heading(title), answerForm(current.question, true, draftKey, (answer, submit) => command("predict", submit, answer)));
    const sources = evidence(current);
    if (sources) container.append(sources);
    return;
  }
  if (showsPredictionFeedback(current)) {
    const next = button("전이 문제 풀기", "primary", "button", "review");
    next.addEventListener("click", () => {
      drafts.set(`${current.draftId}:reviewed`, "yes");
      memo.save("reviewed", current.draftId, "yes");
      notify("");
      render();
      activity?.querySelector<HTMLElement>("input, textarea")?.focus();
    });
    container.append(heading("2단계 · 예측 결과", "내 예측과 실제 로그를 비교해 보세요."), comparison(current, true));
    // With the replay, its step messages explain the run first, so the full explanation follows the next action
    // and the action stays on the first screen; without it the explanation still leads.
    const replayed = isRecordedRun(current.expectedTrace);
    const why = current.explanation ? element("p", current.explanation, replayed ? "why after" : "why lead") : undefined;
    if (why && !replayed) container.append(why);
    const row = actionRow(next);
    row.classList.add("block");
    container.append(row);
    if (why && replayed) container.append(why);
    const sources = evidence(current);
    if (sources) container.append(sources);
    return;
  }
  if (current.phase === "transfer") {
    const question = current.transferQuestion ?? "앞 해설을 다른 상황에 적용해 답하세요.";
    const send = (answer: string, submit: HTMLButtonElement) => command("transfer", submit, answer);
    // Older drafts have no options and keep the free-text answer.
    const options = current.transferOptions ?? [];
    container.append(
      heading(title),
      options.length >= 2 ? transferForm(question, options, draftKey, send) : answerForm(question, false, draftKey, send),
      recap(current),
    );
    const sources = evidence(current);
    if (sources) container.append(sources);
    return;
  }
  if (current.phase === "approval") {
    const band = resultBand(current);
    if (band) container.append(band);
    container.append(heading(title, "이 연습을 Markdown 카드로 저장할까요?"), decision((action, choice) => command(action, choice)), recap(current));
    const sources = evidence(current);
    if (sources) container.append(sources);
    return;
  }

  const outcome = current.phase === "exported" ? `카드가 저장되었습니다 · ${current.filename ?? "Markdown"}`
    : current.phase === "rejected" ? "카드를 저장하지 않았습니다." : "카드 저장이 아직 완료되지 않았습니다.";
  container.append(heading(title, outcome));
  const next = current.phase === "export_pending"
    ? button("같은 승인으로 다시 저장", "primary", "button", "retry-export") : button("다른 문항 풀기", "primary");
  next.addEventListener("click", () => {
    if (busy) return;
    if (current.phase === "export_pending") {
      void request("/api/retry-export", { draftId: current.draftId, revision: current.revision }, undefined,
        { button: next, key: "retry-export", pending: "카드 저장 중…" });
    } else { card = undefined; render(); }
  });
  const row = actionRow(next);
  row.classList.add("block");
  container.append(row);
}

/** First load: placeholders shaped like the lesson sheet, so the layout does not jump when it arrives. */
function skeleton(container: HTMLElement) {
  const box = element("div", undefined, "skeleton");
  for (const shape of ["eyebrow", "title", "title short", "row", "row", "row", "action"]) {
    const bar = element("span", undefined, `bone ${shape}`);
    bar.setAttribute("aria-hidden", "true");
    box.append(bar);
  }
  container.append(box);
}

/** Feedback sits right under the control that caused it, inside the same box. */
function placeFeedback() {
  const anchor = activity?.querySelector("form, .decision, .actions");
  if (anchor) anchor.after(feedback);
  else activity?.after(feedback);
}

/** Text written as `name` in drafts becomes inline code; built from text nodes only, never parsed as HTML. */
function inlineCode(scope: HTMLElement) {
  for (const target of scope.querySelectorAll<HTMLElement>(".question, .asked, .why, .explanation")) {
    if (target.children.length > 0 || !target.textContent?.includes("`")) continue;
    // Only matched pairs become code; an unpaired backtick and an empty pair stay as plain text.
    const nodes: Node[] = [];
    let rest = target.textContent;
    for (let match = /`([^`]+)`/.exec(rest); match; match = /`([^`]+)`/.exec(rest)) {
      nodes.push(document.createTextNode(rest.slice(0, match.index)), element("code", match[1]));
      rest = rest.slice(match.index + match[0].length);
    }
    if (nodes.length === 0) continue;
    target.replaceChildren(...nodes, document.createTextNode(rest));
  }
}

function render() {
  if (!activity) return;
  activity.after(feedback);
  activity.replaceChildren();
  activity.setAttribute("aria-busy", String(!loaded));
  renderSteps(!loaded || needsSession ? undefined : card ? (showsPredictionFeedback(card) ? 1 : STEP_OF_PHASE[card.phase]) : 0);
  if (!loaded) skeleton(activity);
  else if (needsSession) login(activity);
  else if (card) practice(activity, card);
  else quiz(activity);
  inlineCode(activity);
  placeFeedback();
}

refresh.addEventListener("click", () => { void request("/api/practice"); });
render();
void request("/api/practice");
