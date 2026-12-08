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

function setup(serverOrigin = origin, onAuthDenied?: (reason: string) => void) {
  let writes = 0;
  const app = createHttpApp({
    origin: serverOrigin, writeToken: "test-write", readToken: "test-read",
    ...(onAuthDenied ? { onAuthDenied } : {}),
    coach: {
      submit: () => { writes++; return { code: "recorded" }; },
      attemptStatus: () => ({ code: "unused" }),
      retryDraft: async () => ({ code: "unused" }),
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

test("connecting two ports in one browser keeps each coach session usable", async (t) => {
  const first = { ...setup(), origin };
  const secondOrigin = "http://127.0.0.1:4311";
  const second = { ...setup(secondOrigin), origin: secondOrigin };
  t.after(async () => { await Promise.all([first.app.close(), second.app.close()]); });

  // Both coaches set host-only cookies on the same host and API path.
  // The browser replaces a cookie with the same name regardless of port.
  const cookies = new Map<string, string>();
  const headersFor = (server: typeof first) => ({ host: new URL(server.origin).host, origin: server.origin });
  const connect = async (server: typeof first) => {
    const response = await server.app.inject({
      method: "POST", url: "/api/session", headers: { ...headersFor(server), authorization: "Bearer test-write" },
    });
    assert.equal(response.statusCode, 200);
    const pair = String(response.headers["set-cookie"]).split(";")[0];
    assert.ok(pair);
    const separator = pair.indexOf("=");
    assert.ok(separator > 0);
    cookies.set(pair.slice(0, separator), pair);
  };
  const submit = (server: typeof first) => server.app.inject({
    method: "POST", url: "/api/commands",
    headers: { ...headersFor(server), cookie: [...cookies.values()].join("; ") },
    payload: { commandId: "transfer-1", draftId: "test-draft", revision: 1, action: "transfer", answer: "after-approval" },
  });

  await connect(first);
  assert.equal((await submit(first)).statusCode, 200, "the first coach accepts its initial session");
  assert.equal((await submit(second)).statusCode, 403, "another port's session does not authorize writes");
  await connect(second);
  assert.equal((await submit(first)).statusCode, 200, "connecting the second coach keeps the first session usable");
  assert.equal((await submit(second)).statusCode, 200);
  assert.equal(first.writes(), 2);
  assert.equal(second.writes(), 1);
});

test("a draft recovery request requires a writer and passes the original attempt and revision", async (t) => {
  const recoveries: { attemptId: string; revision: number }[] = [];
  const coach = {
    submit: () => ({ code: "unused" }),
    act: () => ({ code: "unused" }),
    retryExport: () => ({ code: "unused" }),
    status: () => ({ code: "unused" }),
    attemptStatus: () => ({ code: "COACHING_RECOVERABLE", recovery: { attemptId: "eligible", revision: 1 } }),
    retryDraft: (recovery: { attemptId: string; revision: number }) => {
      recoveries.push(recovery);
      return Promise.resolve({ code: "COACHING_READY" });
    },
  };
  const app = createHttpApp({
    origin, writeToken: "test-write", readToken: "test-read", coach,
    assets: { html: "", stylesheet: "", script: "" },
  });
  t.after(() => app.close());
  const route = "/api/draft-recovery";
  const post = (token: string, payload: Record<string, unknown>) => app.inject({
    method: "POST", url: route, headers: { ...host, authorization: `Bearer ${token}` }, payload,
  });
  const status = await app.inject({
    method: "GET", url: `${route}?attemptId=eligible`, headers: { ...host, authorization: "Bearer test-read" },
  });
  assert.equal(status.statusCode, 200);
  assert.deepEqual(status.json(), { code: "COACHING_RECOVERABLE", recovery: { attemptId: "eligible", revision: 1 } });
  assert.equal((await post("test-read", { attemptId: "eligible", revision: 1 })).statusCode, 403);
  assert.equal((await post("test-write", { attemptId: "eligible", revision: 1, preference: "actions" })).statusCode, 400);
  assert.deepEqual(recoveries, []);
  const retried = await post("test-write", { attemptId: "eligible", revision: 1 });
  assert.equal(retried.statusCode, 200);
  assert.deepEqual(retried.json(), { code: "COACHING_READY" });
  assert.deepEqual(recoveries, [{ attemptId: "eligible", revision: 1 }]);
});

test("authentication denials report fixed local reasons and retain the public response", async (t) => {
  const reasons: string[] = [];
  const { app, writes } = setup(origin, (reason) => reasons.push(reason));
  t.after(() => app.close());
  const opened = await app.inject({
    method: "POST", url: "/api/session", headers: { ...host, origin, authorization: "Bearer test-write" },
  });
  assert.equal(opened.statusCode, 200);
  const cookieName = String(opened.headers["set-cookie"]).split("=")[0];

  const cases = [
    { path: "/api/session", headers: { ...host, host: "invalid.example", origin }, reason: "host_mismatch" },
    { path: "/api/session", headers: { ...host, origin: "https://invalid.example" }, reason: "origin_mismatch" },
    { path: "/api/session", headers: { ...host, authorization: "Bearer test-write" }, reason: "origin_missing" },
    { path: "/api/session", headers: { ...host, origin }, reason: "write_credentials_required" },
    { path: "/api/session", headers: { ...host, origin, authorization: "Bearer test-read" }, reason: "write_credentials_required" },
    { path: "/api/attempts", headers: { ...host, origin }, reason: "session_missing" },
    { path: "/api/attempts", headers: { ...host, origin, cookie: `${cookieName}=expired` }, reason: "session_mismatch" },
  ];
  for (const { path, headers, reason } of cases) {
    const response = await app.inject({ method: "POST", url: path, headers, payload: attempt });
    assert.equal(response.statusCode, 403);
    assert.deepEqual(response.json(), { code: "forbidden" });
    assert.equal(reasons.at(-1), reason);
  }
  assert.equal(reasons.length, cases.length);
  assert.equal(writes(), 0);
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
      draftOwner: { pid: process.pid, isRunning: () => true },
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
    draftOwner: { pid: process.pid, isRunning: () => true },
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

  await coach.submit(attempt);
  const initial = (await coach.submit({ ...attempt, attemptId: "attempt-2", exerciseId: "q-resume" })).card;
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

function deferred<T>() {
  let resolve: (value: T) => void = () => { throw new Error("uninitialized deferred promise"); };
  const promise = new Promise<T>((finish) => { resolve = finish; });
  return { promise, resolve };
}

test("an eligible attempt waits for the asynchronous draft before returning the card", { timeout: 5000 }, async (t) => {
  const database = openStore(":memory:");
  const pending = deferred<ReturnType<typeof draftFromSamples>>();
  const requested = deferred<Parameters<typeof draftFromSamples>[0]>();
  const coach = createCoach({
    draftOwner: { pid: process.pid, isRunning: () => true },
    store: database.store,
    draft: (input) => { requested.resolve(input); return pending.promise; },
    exportCard: () => ({ filename: "note.md" }),
  });
  const app = createHttpApp({
    origin, coach, writeToken: "test-write", readToken: "test-read",
    assets: { html: "", script: "", stylesheet: "" },
  });
  t.after(async () => { await app.close(); database.close(); });
  const headers = { ...host, authorization: "Bearer test-write" };
  const post = (payload: object) => app.inject({ method: "POST", url: "/api/attempts", headers, payload });

  assert.deepEqual((await post(attempt)).json(), { code: "ATTEMPT_RECORDED" });
  const eligible = { ...attempt, attemptId: "async-attempt-2", exerciseId: "q-resume" };
  const opening = post(eligible).then((response) => response);
  const draftInput = await requested.promise;
  assert.deepEqual((await post(eligible)).json(), { code: "COACHING_PENDING" });
  assert.deepEqual(coach.status(), { code: "NO_PRACTICE" });
  pending.resolve(draftFromSamples(draftInput));
  const response = await opening;
  assert.equal(response.json().code, "COACHING_READY");
  assert.equal(response.json().card.phase, "prediction");
});
