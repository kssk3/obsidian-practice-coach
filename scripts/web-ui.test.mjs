// Web screen checks with a mocked API: no backend, no model. Rules come from docs/project/UI-RULES.md.
// Needs a local Chrome. Without one the checks are skipped locally and fail in CI.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { after, before, test } from "node:test";
import ts from "typescript";

const root = new URL("../", import.meta.url);
const read = (path) => readFileSync(new URL(path, root), "utf8");
const assets = {
  "/": ["text/html", read("apps/web/static/index.html")],
  "/coach.css": ["text/css", read("apps/web/static/coach.css")],
  "/coach.js": ["text/javascript", ts.transpileModule(read("apps/web/src/main.ts"), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
  }).outputText],
};
const origin = "http://127.0.0.1:39417";

// Example cards. The prediction card carries an excerpt on purpose: the screen must not draw it.
const excerpt = "같은 스레드에서 중단된 노드를 재개하면, 그 노드의 처음부터 다시 실행됩니다.";
const evidence = [{ citationId: "c1", heading: "중단과 재개", revision: "a".repeat(64), excerpt }];
const base = { draftId: "d-1", evidence, question: "승인 노드는 `before`와 `after`를 남깁니다. 재개하면 로그가 어떤 순서로 찍힐까요?" };
const options = [
  { id: "before-interrupt", label: "중단되기 전, 같은 노드 안에 둡니다." },
  { id: "after-approval", label: "승인이 끝난 뒤, 별도의 노드에 둡니다." },
];
const solved = { explanation: "재개하면 승인 노드가 처음부터 다시 실행됩니다.", expectedTrace: ["setup", "before", "before", "after", "export"] };
const cards = {
  prediction: { ...base, revision: 1, phase: "prediction" },
  transfer: { ...base, ...solved, revision: 2, phase: "transfer", transferQuestion: "한 번만 실행해야 하는 저장 처리는 어디에 두면 좋을까요?", transferOptions: options },
  // The hub keeps the options on every phase after prediction (packages/hub viewOf).
  approval: (correct) => ({ ...base, ...solved, revision: 3, phase: "approval", transferCorrect: correct, transferOptions: options }),
  exported: { ...base, revision: 4, phase: "exported", filename: "practice.md" },
};

let browser;
let skip = false;
before(async () => {
  try {
    const { chromium } = await import("playwright-core");
    browser = await chromium.launch({ channel: "chrome", headless: true });
  } catch (error) {
    if (process.env.CI) throw error;
    skip = true;
  }
});
after(async () => browser?.close());

/** A page whose API answers come from `plan`, one entry per request; POST bodies land in `posts`. */
async function open(viewport = { width: 1280, height: 900 }) {
  const page = await browser.newPage({ viewport });
  const state = { plan: [], posts: [] };
  await page.route("**/*", async (route) => {
    const path = new URL(route.request().url()).pathname;
    const asset = assets[path];
    if (asset) return route.fulfill({ contentType: asset[0], body: asset[1] });
    if (route.request().method() === "POST") state.posts.push(JSON.parse(route.request().postData() ?? "null"));
    const step = state.plan.shift() ?? { status: 200, body: { code: "NO_PRACTICE" } };
    if (step.abort) return route.abort("connectionrefused");
    return route.fulfill({ status: step.status ?? 200, contentType: "application/json", body: JSON.stringify(step.body) });
  });
  return { page, state };
}

const settle = (page) => page.waitForFunction(() => !document.querySelector("button[data-loading]")
  && document.getElementById("activity").getAttribute("aria-busy") !== "true");

/** Gestalt and accessibility measurements of the current screen. */
function measure() {
  const parse = (c) => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const [r, g, b, a = 1] = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return { r, g, b, a }; };
  const lum = ({ r, g, b }) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const blend = (t, u) => ({ r: t.r * t.a + u.r * (1 - t.a), g: t.g * t.a + u.g * (1 - t.a), b: t.b * t.a + u.b * (1 - t.a), a: 1 });
  const bgOf = (el) => { const layers = []; for (let n = el; n; n = n.parentElement) { const c = parse(getComputedStyle(n).backgroundColor); if (c && c.a > 0) { layers.push(c); if (c.a === 1) break; } } let bg = { r: 255, g: 255, b: 255, a: 1 }; for (const l of layers.reverse()) bg = blend(l, bg); return bg; };
  const visible = (el) => { const s = getComputedStyle(el); const r = el.getBoundingClientRect(); return r.width > 1 && r.height > 1 && s.visibility !== "hidden" && Number(s.opacity) > 0 && !el.closest("[hidden]"); };
  const name = (el) => `${el.tagName.toLowerCase()} "${(el.textContent || "").trim().slice(0, 16)}"`;
  const root = document.querySelector("main");
  const lowContrast = [];
  for (const el of root.querySelectorAll("*")) {
    if (!visible(el) || ![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue;
    const s = getComputedStyle(el); const bg = bgOf(el); const size = parseFloat(s.fontSize);
    const need = size >= 24 || (Number(s.fontWeight) >= 700 && size >= 18.66) ? 3 : 4.5;
    const value = ratio(blend(parse(s.color), bg), bg);
    if (value < need) lowContrast.push(`${name(el)}=${value.toFixed(2)}`);
  }
  const targets = [...root.querySelectorAll("button, input:not([type=radio]), textarea, label.choice, summary")].filter(visible);
  const buttons = [...root.querySelectorAll("button")].filter(visible);
  const filled = (b) => { const c = parse(getComputedStyle(b).backgroundColor); return !!c && c.a >= 0.9 && Math.max(c.r, c.g, c.b) - Math.min(c.r, c.g, c.b) > 60; };
  const decisions = [...root.querySelectorAll("[data-decision]")].filter(visible).map((b) => {
    const r = b.getBoundingClientRect(); return { filled: filled(b), area: r.width * r.height };
  });
  const status = document.getElementById("status");
  const own = buttons.filter((b) => b.closest("#activity"));
  const primary = own.find(filled) ?? own[0];
  const group = primary ? (primary.closest(".decision, .actions") ?? primary).getBoundingClientRect() : null;
  const s = status.getBoundingClientRect();
  const q = root.querySelector("#activity .question");
  const answer = q?.closest("fieldset")?.querySelector("label.choice") ?? root.querySelector("#activity textarea, #activity fieldset");
  return {
    lowContrast,
    smallTargets: targets.filter((el) => el.getBoundingClientRect().height < 44).map(name),
    filledButtons: buttons.filter(filled).length,
    decisions,
    statusInLesson: !!status.closest(".lesson"),
    statusGap: group ? Math.round(Math.max(0, s.top - group.bottom)) : 0,
    currentStep: root.querySelector("[aria-current='step']")?.textContent.trim() ?? null,
    selects: root.querySelectorAll("select").length,
    primaryBottom: primary ? Math.round(primary.getBoundingClientRect().bottom + scrollY) : 0,
    viewport: innerHeight,
    questions: root.querySelectorAll("#activity .question").length,
    questionToAnswer: q && answer ? Math.round(answer.getBoundingClientRect().top - q.getBoundingClientRect().bottom) : 0,
    excerpts: root.querySelectorAll(".excerpt").length,
    checkedAnswers: root.querySelectorAll("input[name=answer]:checked, input[name=transfer]:checked").length,
  };
}

function assertRules(m, scene) {
  assert.deepEqual(m.lowContrast, [], `${scene}: 글자 대비`);
  assert.deepEqual(m.smallTargets, [], `${scene}: 누름 영역 44px`);
  assert.ok(m.filledButtons <= 1, `${scene}: 채운 버튼 ${m.filledButtons}개`);
  if (m.decisions.length === 2) {
    assert.equal(m.decisions[0].filled, m.decisions[1].filled, `${scene}: 저장 결정 버튼 모양`);
    assert.ok(Math.abs(m.decisions[0].area / m.decisions[1].area - 1) <= 0.1, `${scene}: 저장 결정 버튼 크기`);
  }
  assert.ok(m.statusInLesson && m.statusGap <= 16, `${scene}: 상태 문구 위치 ${m.statusGap}px`);
  assert.ok(m.currentStep, `${scene}: 현재 단계 표시`);
  assert.equal(m.selects, 0, `${scene}: 드롭다운에 숨긴 선택지`);
  assert.ok(m.primaryBottom <= m.viewport, `${scene}: 주 행동이 첫 화면 밖 (${m.primaryBottom}/${m.viewport})`);
  assert.ok(m.questions <= 1, `${scene}: 큰 질문 ${m.questions}개`);
  assert.ok(m.questionToAnswer <= 48, `${scene}: 질문과 답안 사이 ${m.questionToAnswer}px`);
}

const submitState = (page) => page.evaluate(() => ({
  disabled: document.querySelector("form button[type=submit]").disabled,
  status: document.getElementById("status").textContent,
}));

test("the quiz preselects no answer and keeps submit disabled, with a reason, until one is chosen", async (t) => {
  if (skip) return t.skip("Chrome not found");
  for (const viewport of [{ width: 1280, height: 900 }, { width: 390, height: 844 }]) {
    const { page, state } = await open(viewport);
    await page.goto(origin);
    await page.waitForSelector("input[name=answer]");
    await settle(page);
    const m = await page.evaluate(measure);
    assertRules(m, `퀴즈 ${viewport.width}px`);
    assert.equal(m.checkedAnswers, 0);
    const before = await submitState(page);
    assert.equal(before.disabled, true, "답을 고르기 전에는 제출 비활성");
    assert.match(before.status, /내 답변을 고르면 제출할 수 있어요/);
    await page.check("input[name=answer][value=wrong]");
    assert.equal((await submitState(page)).disabled, false, "답을 고르면 제출 활성");
    assert.equal(state.posts.length, 0);
    await page.close();
  }
});

test("changing quiz questions requires a fresh answer for the new question", async (t) => {
  if (skip) return t.skip("Chrome not found");
  for (const viewport of [{ width: 1280, height: 900 }, { width: 390, height: 844 }]) {
    const { page, state } = await open(viewport);
    await page.goto(origin);
    await page.waitForSelector("input[name=answer]");
    await settle(page);

    await page.check("input[name=answer][value=wrong]");
    state.plan.push({ body: { code: "ATTEMPT_RECORDED" } });
    const submit = page.locator("form button[type=submit]");
    await submit.click();
    await settle(page);
    assert.equal(state.posts.length, 1);
    assert.equal(state.posts[0].exerciseId, "q-before");
    assert.equal(state.posts[0].answerOption, "wrong");

    await page.check("input[name=preference][value=actions]");
    assert.ok(await page.locator("input[name=answer][value=wrong]").isChecked(), "해설 보기 방식만 바꾸면 답 유지");
    await page.check("input[name=exercise][value=q-resume]");
    const switched = await submitState(page);
    const m = await page.evaluate(measure);
    assert.equal(m.checkedAnswers, 0, `${viewport.width}px: 다른 문항에는 이전 답을 표시하지 않음`);
    assert.equal(switched.disabled, true, "새 답 선택 전 제출 비활성");
    assert.match(switched.status, /내 답변을 고르면 제출할 수 있어요/);
    assertRules(m, `문항 전환 ${viewport.width}px`);
    await submit.evaluate((button) => button.click());
    assert.equal(state.posts.length, 1, "다른 문항만 골라도 시도를 추가하지 않음");

    await page.check("input[name=exercise][value=q-before]");
    assert.equal(await page.locator("input[name=answer]:checked").count(), 0, "돌아와도 다시 답을 선택");
    assert.equal(await submit.isDisabled(), true);
    await page.check("input[name=exercise][value=q-resume]");
    await page.check("input[name=answer][value=correct]");
    assert.equal(await submit.isEnabled(), true, "새 문항에서 답을 고르면 제출 활성");
    state.plan.push({ body: { code: "ATTEMPT_RECORDED" } });
    await submit.click();
    await settle(page);
    assert.equal(state.posts.length, 2);
    assert.equal(state.posts[1].exerciseId, "q-resume");
    assert.equal(state.posts[1].answerOption, "correct");

    t.diagnostic(JSON.stringify({
      viewport, ...switched, checkedAnswers: m.checkedAnswers, statusGap: m.statusGap,
      primaryBottom: m.primaryBottom, lowContrast: m.lowContrast.length, smallTargets: m.smallTargets.length,
      posts: state.posts.map(({ exerciseId, answerOption }) => ({ exerciseId, answerOption })),
    }));
    await page.close();
  }
});

test("a failed quiz send keeps the same question and answer and retries with the same attempt ID", async (t) => {
  if (skip) return t.skip("Chrome not found");
  const { page, state } = await open();
  await page.goto(origin);
  await page.waitForSelector("input[name=answer]");
  await settle(page);
  await page.check("input[name=exercise][value=q-resume]");
  await page.check("input[name=answer][value=wrong]");
  state.plan.push({ abort: true });
  const submit = page.locator("form button[type=submit]");
  await submit.click();
  await settle(page);
  assert.ok(await page.locator("input[name=exercise][value=q-resume]").isChecked());
  assert.ok(await page.locator("input[name=answer][value=wrong]").isChecked());
  assert.match(await submit.textContent(), /^다시 시도/);
  assert.match((await submitState(page)).status, /입력은 그대로 있어요/);
  state.plan.push({ body: { code: "ATTEMPT_RECORDED" } });
  await submit.click();
  await settle(page);
  assert.equal(state.posts.length, 2);
  assert.ok(state.posts[0].attemptId);
  assert.deepEqual(state.posts[1], state.posts[0], "같은 문항의 재시도는 같은 답과 ID를 보냄");
  await page.close();
});

test("a full practice shows feedback first, then the transfer question, then the verdict above the decision", async (t) => {
  if (skip) return t.skip("Chrome not found");
  const { page, state } = await open();
  await page.goto(origin);
  await page.waitForSelector("input[name=answer]");
  state.plan.push({ body: { code: "COACHING_READY", card: cards.prediction } });
  await page.check("input[name=answer][value=wrong]");
  await page.click("form button[type=submit]");
  await page.waitForSelector("textarea");
  await settle(page);
  await page.click(".evidence summary");
  const prediction = await page.evaluate(measure);
  assertRules(prediction, "예측");
  assert.equal(prediction.excerpts, 0, "예측 전에는 발췌를 그리지 않음");
  assert.deepEqual(await page.locator(".question code").allTextContents(), ["before", "after"], "`이름`은 코드로 표시하고 백틱은 숨김");

  // Right after the prediction: its feedback is the only focus (Brilliant, Duolingo).
  state.plan.push({ body: { code: "PREDICTION_RECORDED", card: cards.transfer } });
  await page.fill("textarea", "setup → before → after → export");
  await page.click("form button[type=submit]");
  await page.waitForSelector(".compare");
  await settle(page);
  const review = await page.evaluate(measure);
  assertRules(review, "예측 피드백");
  assert.equal(await page.locator("input[name=transfer]").count(), 0, "피드백 화면에는 다음 질문이 아직 없음");
  assert.equal(await page.locator("[aria-current=step]").textContent(), "2예측", "피드백은 2단계에 속함");
  assert.equal(await page.locator(".compare .typed").textContent(), "setup → before → after → export", "내 예측과 실제 로그를 나란히 표시");
  assert.equal(await page.locator(".compare .replay .trace [data-kind=rerun]").count(), 0, "재생은 중단 시점 로그에서 시작");
  await page.click(".evidence summary");
  assert.equal((await page.evaluate(measure)).excerpts, 1, "예측 뒤에는 발췌 표시");

  await page.click("button:has-text('전이 문제 풀기')");
  await page.waitForSelector("input[name=transfer]");
  const transfer = await page.evaluate(measure);
  assertRules(transfer, "전이 문제");
  assert.equal(transfer.checkedAnswers, 0, "전이 선택지를 미리 고르지 않음");
  assert.equal(await page.locator("details.recap").getAttribute("open"), null, "앞 해설은 접어 둠");
  const waiting = await submitState(page);
  assert.equal(waiting.disabled, true, "선택 전 제출 비활성");
  assert.match(waiting.status, /선택지를 고르면 답변을 제출할 수 있어요/);

  // A reload returns to the question, not to the feedback already seen; the prediction is still there.
  state.plan.push({ body: { code: "COACHING_READY", card: cards.transfer } });
  await page.reload();
  await page.waitForSelector("input[name=transfer]");
  await settle(page);
  await page.click("details.recap summary");
  assert.equal(await page.locator(".compare .typed").textContent(), "setup → before → after → export", "새로고침 뒤에도 내 예측 유지");

  state.plan.push({ body: { code: "TRANSFER_RECORDED", card: cards.approval(false) } });
  await page.check("input[name=transfer][value=before-interrupt]");
  await page.click("form button[type=submit]");
  await page.waitForSelector(".decision");
  assert.equal(state.posts.at(-1).answer, "before-interrupt");
  await settle(page);
  const order = await page.evaluate(() => {
    const band = document.querySelector(".result-band"); const decision = document.querySelector(".decision");
    return { verdict: band?.textContent ?? "", above: !!band && band.getBoundingClientRect().bottom <= decision.getBoundingClientRect().top };
  });
  assert.match(order.verdict, /✗ 전이 문제 오답이에요/);
  assert.match(order.verdict, /내가 고른 답: 중단되기 전, 같은 노드 안에 둡니다\./);
  assert.ok(order.above, "판정 띠가 저장 결정보다 먼저 보임");
  assertRules(await page.evaluate(measure), "저장 결정");

  state.plan.push({ body: { code: "COACHING_READY", card: cards.transfer } });
  await page.click("#refresh");
  await page.waitForSelector("input[name=transfer]");
  state.plan.push({ body: { code: "TRANSFER_RECORDED", card: cards.approval(true) } });
  await page.check("input[name=transfer][value=after-approval]");
  await page.click("form button[type=submit]");
  await page.waitForSelector(".result-band");
  assert.equal(state.posts.at(-1).answer, "after-approval");
  assert.match(await page.locator(".result-band").textContent(), /✓ 전이 문제 정답이에요/);

  state.plan.push({ body: { code: "EXPORTED", card: cards.exported } });
  await page.click("[data-decision=approve]");
  await page.waitForFunction(() => document.body.textContent.includes("practice.md"));
  await settle(page);
  assertRules(await page.evaluate(measure), "저장 완료");
  await page.close();
});

test("on a phone the feedback, the transfer question and the decision keep their action on the first screen", async (t) => {
  if (skip) return t.skip("Chrome not found");
  const { page, state } = await open({ width: 390, height: 844 });
  state.plan.push({ body: { code: "COACHING_READY", card: cards.transfer } });
  await page.goto(origin);
  await page.waitForSelector(".compare");
  await settle(page);
  assertRules(await page.evaluate(measure), "모바일 예측 피드백");
  await page.click("button:has-text('전이 문제 풀기')");
  await page.waitForSelector("input[name=transfer]");
  assertRules(await page.evaluate(measure), "모바일 전이 문제");
  state.plan.push({ body: { code: "TRANSFER_RECORDED", card: cards.approval(false) } });
  await page.check("input[name=transfer][value=before-interrupt]");
  await page.click("form button[type=submit]");
  await page.waitForSelector(".decision");
  await settle(page);
  assertRules(await page.evaluate(measure), "모바일 저장 결정");
  await page.close();
});

/** The step-by-step replay as the learner sees it: current code line, its marker, the log so far, the button label. */
const replayState = (page) => page.evaluate(() => {
  const box = document.querySelector(".replay");
  if (!box) return null;
  const line = box.querySelector(".code li[aria-current]");
  return {
    line: line?.querySelector("code")?.textContent ?? null,
    marker: line?.querySelector(".marker")?.textContent ?? null,
    log: [...box.querySelectorAll(".trace li")].map((item) => item.textContent.replace(/\s+/g, " ").trim()),
    action: box.querySelector("button")?.textContent ?? null,
    message: box.querySelector(".explanation")?.textContent ?? null,
    focused: document.activeElement === box.querySelector("button"),
  };
});

test("the prediction result replays the recorded run step by step, by keyboard, then moves on", async (t) => {
  if (skip) return t.skip("Chrome not found");
  // The wording the sample worker really sends (packages/workers/src/sample-draft.ts): the short mock text hid an overflow.
  const real = {
    ...cards.transfer,
    question: "준비 노드는 `setup`, 승인 노드는 interrupt() 전에 `before`·재개 뒤에 `after`, 내보내기 노드는 `export`를 남깁니다. 승인하고 재개하면 로그가 어떤 순서로 찍힐까요?",
    explanation: "재개하면 멈췄던 승인 노드가 처음부터 다시 실행되므로 `before`가 두 번 찍힙니다. 이미 끝난 준비 노드는 다시 실행되지 않습니다. 한 번만 실행해야 하는 처리는 승인 뒤의 별도 노드로 옮기고, 재시도해도 중복되지 않게 만드세요.",
  };
  for (const viewport of [{ width: 1280, height: 900 }, { width: 390, height: 844 }]) {
    const { page, state } = await open(viewport);
    state.plan.push({ body: { code: "COACHING_READY", card: { ...real, revision: 1, phase: "prediction" } } });
    await page.goto(origin);
    await page.waitForSelector("textarea");
    await settle(page);
    state.plan.push({ body: { code: "PREDICTION_RECORDED", card: real } });
    await page.fill("textarea", "setup → before → after → export");
    await page.click("form button[type=submit]");
    await page.waitForSelector(".replay");
    await settle(page);
    const scene = `단계별 실행 ${viewport.width}px`;
    assertRules(await page.evaluate(measure), scene);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0, `${scene}: 가로 넘침`);
    assert.equal(await page.locator(".mine .typed").textContent(), "setup → before → after → export", "내 예측 유지");

    // The approved demo says this is a recorded synthetic run, not a live approval; the phone hides the app subtitle.
    const region = page.getByRole("region", { name: "합성 기록 재생 · 승인 노드" });
    assert.equal(await region.count(), 1, `${scene}: 재생 영역 이름에 합성 기록 재생과 승인 노드`);
    assert.ok(await region.locator("#replay-title").isVisible(), `${scene}: 재생 제목이 화면에 보임`);
    const start = await replayState(page);
    assert.match(start.line, /interrupt\("approve"\)/, "중단 줄에서 시작");
    assert.equal(start.marker, "멈춘 줄");
    assert.deepEqual(start.log, ["setup", "before"], "중단 시점 로그");

    // Keyboard: Tab reaches the replay control, Enter resumes, focus stays on it.
    await page.locator(".replay button").focus();
    await page.keyboard.press("Enter");
    const resumed = await replayState(page);
    assert.match(resumed.line, /log\("before"\)/, "재개하면 같은 노드의 첫 줄로 돌아감");
    assert.equal(resumed.marker, "재개된 줄");
    assert.deepEqual(resumed.log, ["setup", "before", "↻ before (재실행)"], "두 번째 before가 색 외 표기와 함께 생김");
    assert.ok(resumed.focused, "조작 뒤 초점 유지");
    assertRules(await page.evaluate(measure), `${scene} 재개 직후`);
    assert.match(await page.locator(".why").textContent(), /두 번 찍힙니다/, "전체 해설도 같은 화면에 남음");

    await page.keyboard.press("Enter");
    assert.deepEqual((await replayState(page)).log.at(-1), "after");
    await page.keyboard.press("Enter");
    const done = await replayState(page);
    assert.deepEqual(done.log, ["setup", "before", "↻ before (재실행)", "after", "export"]);
    assert.equal(done.action, "처음부터 다시 보기");
    await page.keyboard.press("Enter");
    const reset = await replayState(page);
    assert.match(reset.line, /interrupt\("approve"\)/, "초기화하면 다시 중단 줄");
    assert.deepEqual(reset.log, ["setup", "before"]);
    assert.equal(state.posts.length, 1, "재생은 서버에 아무것도 보내지 않음");

    await page.click("button:has-text('전이 문제 풀기')");
    await page.waitForSelector("input[name=transfer]");
    assertRules(await page.evaluate(measure), `${scene} 전이 문제`);
    await page.close();
  }
});

test("a card whose log is not the recorded example keeps the plain log and guesses no pause or resume line", async (t) => {
  if (skip) return t.skip("Chrome not found");
  const other = { ...cards.transfer, expectedTrace: ["setup", "before", "after"] };
  const bare = { ...cards.transfer, expectedTrace: undefined };
  for (const card of [other, bare]) {
    const { page, state } = await open({ width: 390, height: 844 });
    state.plan.push({ body: { code: "COACHING_READY", card } });
    await page.goto(origin);
    await page.waitForSelector("button:has-text('전이 문제 풀기')");
    await settle(page);
    assert.equal(await page.locator(".replay").count(), 0, "기록과 다른 카드는 재생하지 않음");
    assert.equal(await page.locator(".compare .trace li").count(), card.expectedTrace?.length ?? 0, "기존 로그 표시 유지");
    assertRules(await page.evaluate(measure), "재생 없는 예측 결과");
    await page.close();
  }
});

test("a failed send keeps the answer and the retry reuses the same command ID", async (t) => {
  if (skip) return t.skip("Chrome not found");
  const { page, state } = await open();
  state.plan.push({ body: { code: "COACHING_READY", card: cards.prediction } });
  await page.goto(origin);
  await page.waitForSelector("textarea");
  await settle(page);
  await page.fill("textarea", "setup → before → before → after → export");
  state.plan.push({ abort: true });
  await page.click("form button[type=submit]");
  await page.waitForFunction(() => document.getElementById("status").dataset.tone === "error");
  assert.equal(await page.locator("textarea").inputValue(), "setup → before → before → after → export");
  assert.match(await page.locator("form button[type=submit]").textContent(), /^다시 시도/);
  const first = state.posts.at(-1).commandId;
  state.plan.push({ body: { code: "PREDICTION_RECORDED", card: cards.transfer } });
  await page.click("form button[type=submit]");
  await page.waitForSelector(".compare");
  assert.equal(state.posts.at(-1).commandId, first);
  await page.close();
});
