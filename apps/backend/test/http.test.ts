import assert from "node:assert/strict";
import { test } from "node:test";
import { createCoach } from "../../../packages/hub/src/index.js";
import { draftFromSamples } from "../../../packages/workers/src/index.js";
import type { Evidence } from "../../../packages/contracts/src/index.js";
import { openStore } from "../src/sqlite.js";
import { createHttpApp } from "../src/http.js";

const origin = "http://127.0.0.1:4310";
const host = { host: "127.0.0.1:4310" };
const attempt = { attemptId: "attempt-1", exerciseId: "q-before", quizRevision: "v1", answerOption: "wrong" };

function setup() {
  let writes = 0;
  const app = createHttpApp({
    origin, writeToken: "test-write", readToken: "test-read",
    coach: {
      submit: () => { writes++; return { code: "recorded" }; },
      act: () => { writes++; return { code: "recorded" }; },
      retryExport: (draftId: string, revision: number) => ({ code: `restored-${draftId}-${revision}` }),
      status: () => ({
        code: "found",
        card: {
          draftId: "test-draft", revision: 1, phase: "prediction",
          question: "What runs?", evidence: [], explanation: "Private until prediction",
          expectedTrace: ["answer"], transferQuestion: "Follow-up",
        },
      }),
    },
    assets: { html: "<p>Coach</p>", script: "", stylesheet: "" },
  });
  return { app, writes: () => writes };
}

test("credentials and same-origin session control who writes attempts", async (t) => {
  const { app, writes } = setup();
  t.after(() => app.close());
  const post = (headers: Record<string, string>) => app.inject({
    method: "POST", url: "/api/attempts", headers: { ...host, ...headers }, payload: attempt,
  });
  assert.equal((await post({ authorization: "Bearer test-read" })).statusCode, 403);
  assert.equal((await post({ origin })).statusCode, 403);
  const opened = await app.inject({
    method: "POST", url: "/api/session", headers: { ...host, origin, authorization: "Bearer test-write" },
  });
  assert.equal(opened.statusCode, 200);
  const session = String(opened.headers["set-cookie"]).split(";")[0];
  assert.ok(session);
  assert.equal((await post({ cookie: session })).statusCode, 403);
  assert.equal((await post({ origin: "https://external.invalid", cookie: session })).statusCode, 403);
  assert.equal((await post({ origin, cookie: session })).statusCode, 200);
  assert.equal((await post({ authorization: "Bearer test-write" })).statusCode, 200);
  assert.equal(writes(), 2);
});

test("an unmarked read route requires a credential by default", async (t) => {
  const { app } = setup();
  t.after(() => app.close());
  app.get("/additional-status", async () => ({ code: "ready" }));

  const anonymous = await app.inject({ method: "GET", url: "/additional-status", headers: host });
  assert.equal(anonymous.statusCode, 403);
  const authenticated = await app.inject({
    method: "GET", url: "/additional-status", headers: { ...host, authorization: "Bearer test-read" },
  });
  assert.equal(authenticated.statusCode, 200);
});

test("practice reads require credentials, omit hidden answers, and reject an unexpected host", async (t) => {
  const { app } = setup();
  t.after(() => app.close());
  const read = (hostname: string) => app.inject({
    method: "GET", url: "/api/practice", headers: { host: hostname, authorization: "Bearer test-read" },
  });
  const anonymous = await app.inject({ method: "GET", url: "/api/practice", headers: host });
  assert.equal(anonymous.statusCode, 403);
  assert.equal((await read("other.invalid")).statusCode, 403);
  const response = await read(host.host);
  assert.equal(response.statusCode, 200);
  assert.deepEqual(response.json().card, {
    draftId: "test-draft", revision: 1, phase: "prediction", question: "What runs?", evidence: [],
  });
});

test("valid bearer credentials do not allow arbitrary attempt fields", async (t) => {
  const { app, writes } = setup();
  t.after(() => app.close());
  const result = await app.inject({
    method: "POST", url: "/api/attempts", headers: { ...host, authorization: "Bearer test-write" },
    payload: { ...attempt, learnerId: "another" },
  });
  assert.equal(result.statusCode, 400);
  assert.equal(writes(), 0);
});

test("only a same-origin write credential can open a browser session", async (t) => {
  const { app } = setup();
  t.after(() => app.close());
  const openSession = (headers: Record<string, string>) => app.inject({
    method: "POST", url: "/api/session", headers: { ...host, ...headers },
  });
  for (const url of ["/", "/coach.css", "/coach.js"]) {
    const asset = await app.inject({ method: "GET", url, headers: host });
    assert.equal(asset.statusCode, 200, url);
    assert.equal(asset.headers["set-cookie"], undefined, url);
  }
  const write = { authorization: "Bearer test-write" };
  for (const headers of [
    { origin },
    { origin, authorization: "Bearer test-read" },
    { origin, authorization: "Bearer test-wrong" },
    write,
    { ...write, origin: "https://external.invalid" },
  ]) {
    const denied = await openSession(headers);
    assert.equal(denied.statusCode, 403);
    assert.equal(denied.headers["set-cookie"], undefined);
  }
  const opened = await openSession({ origin, ...write });
  assert.equal(opened.statusCode, 200);
  assert.match(String(opened.headers["set-cookie"]), /Path=\/api; HttpOnly; SameSite=Strict/);
});

test("a fresh writer can retry a stored export by current card revision", async (t) => {
  const { app } = setup();
  t.after(() => app.close());
  const retry = (token: string, payload: Record<string, unknown>) => app.inject({
    method: "POST", url: "/api/retry-export", headers: { ...host, authorization: `Bearer ${token}` }, payload,
  });
  const request = { draftId: "test-draft", revision: 2 };
  assert.equal((await retry("test-read", request)).statusCode, 403);
  assert.equal((await retry("test-write", { ...request, commandId: "browser-only" })).statusCode, 400);
  const response = await retry("test-write", request);
  assert.equal(response.statusCode, 200);
  assert.deepEqual(response.json(), { code: "restored-test-draft-2" });
});


test("new cards disclose transfer choices after prediction and grade the submitted option ID", async (t) => {
  for (const [answer, correct] of [["before-interrupt", false], ["after-approval", true]] as const) {
    const database = openStore(":memory:");
    const coach = createCoach({
      store: database.store, draft: draftFromSamples, exportCard: () => ({ filename: "note.md" }),
    });
    const app = createHttpApp({
      origin, coach, writeToken: "test-write", readToken: "test-read",
      assets: { html: "", script: "", stylesheet: "" },
    });
    t.after(async () => { await app.close(); database.close(); });
    const headers = { ...host, authorization: "Bearer test-write" };
    const post = (url: string, payload: object) => app.inject({ method: "POST", url, headers, payload });
    assert.equal((await post("/api/attempts", attempt)).statusCode, 200);
    const offered = await post("/api/attempts", { ...attempt, attemptId: "attempt-2", exerciseId: "q-resume" });
    assert.equal(offered.statusCode, 200);
    const initial = offered.json().card;
    assert.equal(initial.transferOptions, undefined);
    const revealed = await post("/api/commands", {
      commandId: "prediction", draftId: initial.draftId, revision: initial.revision, action: "predict", answer: "before once",
    });
    const current = revealed.json().card;
    assert.equal(revealed.statusCode, 200);
    assert.deepEqual(current.transferOptions?.map(({ id }: { id: string }) => id), ["before-interrupt", "after-approval"]);
    assert.ok(current.transferOptions.every(({ label }: { label: string }) => /[가-힣]/u.test(label)));
    assert.equal(current.transferAnswer, undefined);
    const command = { commandId: "transfer", draftId: current.draftId, revision: current.revision, action: "transfer", answer };
    assert.equal((await post("/api/commands", { ...command, answer: "unknown-option" })).statusCode, 400);
    const graded = await post("/api/commands", command);
    assert.equal(graded.statusCode, 200);
    assert.equal(graded.json().card.transferCorrect, correct);
  }
});

test("public reads and prediction responses use current excerpts independently of stored evidence", async (t) => {
  const draft = draftFromSamples({ misconception: "interrupt-repeat", preference: "trace" });
  assert.ok(draft);
  const citation = draft.evidence[0];
  assert.ok(citation);
  const database = openStore(":memory:");
  const coach = createCoach({
    store: database.store,
    draft: () => ({ ...draft, evidence: [{ ...citation, excerpt: "unverified persisted text" }] }),
    exportCard: () => ({ filename: "note.md" }),
  });
  let available = true;
  const options = {
    origin, coach, writeToken: "test-write", readToken: "test-read",
    assets: { html: "", script: "", stylesheet: "" },
    resolveExcerpt: ({ citationId, revision }: Pick<Evidence, "citationId" | "revision">) =>
      available && citationId === citation.citationId && revision === citation.revision ? "verified current excerpt" : undefined,
  };
  const app = createHttpApp(options);
  t.after(async () => { await app.close(); database.close(); });
  const read = () => app.inject({
    method: "GET", url: "/api/practice", headers: { ...host, authorization: "Bearer test-read" },
  });

  coach.submit(attempt);
  const initial = coach.submit({ ...attempt, attemptId: "attempt-2", exerciseId: "q-resume" }).card;
  assert.ok(initial);
  const hidden = (await read()).json().card;
  assert.equal(hidden.evidence[0].excerpt, undefined);
  assert.equal(hidden.transferOptions, undefined);
  assert.equal(hidden.expectedTrace, undefined);
  const predict = () => app.inject({
    method: "POST", url: "/api/commands", headers: { ...host, authorization: "Bearer test-write" },
    payload: {
      commandId: "prediction", draftId: initial.draftId, revision: initial.revision, action: "predict", answer: "before once",
    },
  });
  assert.equal((await predict()).json().card.evidence[0].excerpt, "verified current excerpt");
  assert.equal((await read()).json().card.evidence[0].excerpt, "verified current excerpt");
  available = false;
  assert.equal((await predict()).json().card.evidence[0].excerpt, undefined);
  assert.equal((await read()).json().card.evidence[0].excerpt, undefined);
});
