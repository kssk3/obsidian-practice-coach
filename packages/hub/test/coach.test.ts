import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { openStore } from "../../../apps/backend/src/sqlite.js";
import type { Attempt, CardView, Draft, ExportWorker, Result } from "../../contracts/src/index.js";
import { createCoach } from "../src/index.js";

const sample: Draft = {
  question: "What runs on resume?",
  evidence: [{ citationId: "doc-1", heading: "Interrupts", revision: "1" }],
  explanation: "The interrupted node starts again.",
  expectedTrace: ["setup", "before", "before", "after"],
  transferQuestion: "Where do you put the once-only effect?",
  transferAnswer: "after approval",
};

function attempt(attemptId: string, exerciseId = "q-before", answerOption = "wrong"): Attempt {
  return { attemptId, exerciseId, quizRevision: "v1", answerOption };
}

function card(result: Result): CardView {
  assert.ok(result.card, `expected card, received ${result.code}`);
  return result.card;
}

function setup(filename = ":memory:", write: ExportWorker = () => ({ filename: "note.md" })) {
  const database = openStore(filename);
  let calls = 0;
  const coach = createCoach({
    store: database.store,
    draft: () => { calls += 1; return sample; },
    exportCard: write,
  });
  return { coach, close: database.close, calls: () => calls };
}

test("qualifies only a second distinct exercise with the same unresolved misconception", (t) => {
  const { coach, close, calls } = setup();
  t.after(close);

  const first = coach.submit(attempt("a1"));
  assert.equal(first.code, "ATTEMPT_RECORDED");
  assert.deepEqual(coach.submit(attempt("a1")), first);
  assert.equal(coach.submit(attempt("a1", "q-resume")).code, "ATTEMPT_CONFLICT");
  assert.equal(coach.submit(attempt("a2")).card, undefined);
  assert.equal(coach.submit(attempt("a3", "q-resume", "other")).card, undefined);
  assert.equal(calls(), 0);

  const opened = coach.submit(attempt("a4", "q-resume"));
  assert.equal(opened.code, "COACHING_READY");
  assert.equal(card(opened).phase, "prediction");
  assert.deepEqual(coach.submit(attempt("a4", "q-resume")), opened);
  assert.equal(coach.submit(attempt("a5", "q-resume")).card, undefined);
  assert.equal(calls(), 1);
});

test("a correct answer resets the unresolved misconception window", (t) => {
  const { coach, close, calls } = setup();
  t.after(close);
  coach.submit(attempt("a1"));
  coach.submit(attempt("a2", "q-resume", "correct"));
  assert.equal(coach.submit(attempt("a3", "q-resume")).card, undefined);
  assert.equal(calls(), 0);
  assert.equal(coach.submit(attempt("a4")).code, "COACHING_READY");
});

test("shows explanations only after prediction and keeps approval tied to the current revision", (t) => {
  const { coach, close } = setup();
  t.after(close);
  coach.submit(attempt("a1"));
  const initial = card(coach.submit(attempt("a2", "q-resume")));
  assert.equal(initial.explanation, undefined);
  assert.equal(card(coach.status(initial.draftId)).expectedTrace, undefined);
  assert.equal(initial.transferQuestion, undefined);

  const predict = {
    commandId: "p1", draftId: initial.draftId, revision: initial.revision, action: "predict" as const, answer: "before once",
  };
  assert.equal(coach.act({ ...predict, commandId: "too-early", action: "approve" }).code, "STALE_COMMAND");
  const revealed = coach.act(predict);
  assert.deepEqual(coach.act(predict), revealed);
  assert.equal(coach.act({ ...predict, answer: "twice" }).code, "COMMAND_CONFLICT");
  assert.equal(card(revealed).explanation, sample.explanation);
  assert.equal(card(revealed).transferQuestion, sample.transferQuestion);
  assert.equal(JSON.stringify(revealed).includes("transferAnswer"), false);
  assert.equal(coach.act({ ...predict, commandId: "stale", action: "transfer" }).code, "STALE_COMMAND");
});

test("successful transfer clears eligibility and the same card remains eligible for approval", (t) => {
  const { coach, close, calls } = setup();
  t.after(close);
  coach.submit(attempt("a1"));
  const initial = card(coach.submit(attempt("a2", "q-resume")));
  const predicted = card(coach.act({
    commandId: "p", draftId: initial.draftId, revision: initial.revision, action: "predict", answer: "before",
  }));
  const transferred = card(coach.act({
    commandId: "t", draftId: initial.draftId, revision: predicted.revision, action: "transfer", answer: " AFTER APPROVAL ",
  }));
  assert.equal(transferred.transferCorrect, true);
  assert.equal(coach.submit(attempt("a3")).card, undefined);
  assert.equal(calls(), 1);
  const approved = coach.act({
    commandId: "approve", draftId: initial.draftId, revision: transferred.revision, action: "approve",
  });
  assert.equal(card(approved).phase, "exported");
  assert.equal(coach.submit(attempt("a4", "q-resume")).code, "COACHING_READY");
});

test("a reopened draft without choices keeps legacy answer normalization", (t) => {
  const directory = mkdtempSync(join(tmpdir(), "practice-coach-legacy-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const filename = join(directory, "coach.sqlite");
  const previous = setup(filename);
  previous.coach.submit(attempt("old-1"));
  const initial = card(previous.coach.submit(attempt("old-2", "q-resume")));
  const predicted = card(previous.coach.act({
    commandId: "predict", draftId: initial.draftId, revision: initial.revision, action: "predict", answer: "before",
  }));
  previous.close();

  const current = setup(filename);
  t.after(current.close);
  assert.equal(card(current.coach.status(initial.draftId)).transferOptions, undefined);
  const result = current.coach.act({
    commandId: "cli", draftId: initial.draftId, revision: predicted.revision, action: "transfer", answer: " AFTER APPROVAL ",
  });
  assert.equal(card(result).transferCorrect, true);
  assert.equal(card(result).phase, "approval");
});

test("same approval resumes an interrupted export after reopening the SQLite store", (t) => {
  const directory = mkdtempSync(join(tmpdir(), "practice-coach-recovery-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const filename = join(directory, "coach.sqlite");
  const vault = join(directory, "note.md");
  const first = setup(filename, ({ markdown }) => {
    writeFileSync(vault, markdown, { flag: "wx" });
    throw new Error("simulated interruption after publishing the file");
  });
  first.coach.submit(attempt("a1"));
  const initial = card(first.coach.submit(attempt("a2", "q-resume")));
  const predicted = card(first.coach.act({
    commandId: "p", draftId: initial.draftId, revision: initial.revision, action: "predict", answer: "before",
  }));
  const transferred = card(first.coach.act({
    commandId: "t", draftId: initial.draftId, revision: predicted.revision, action: "transfer", answer: "after approval",
  }));
  const approval = { commandId: "approve", draftId: initial.draftId, revision: transferred.revision, action: "approve" as const };
  assert.equal(first.coach.act(approval).code, "EXPORT_PENDING");
  assert.equal(existsSync(vault), true);
  first.close();

  const reopened = setup(filename, ({ markdown }) => {
    assert.equal(readFileSync(vault, "utf8"), markdown);
    return { filename: "note.md" };
  });
  t.after(reopened.close);
  assert.equal(reopened.coach.act({ ...approval, commandId: "deny", action: "reject" }).code, "STALE_COMMAND");
  const done = reopened.coach.act(approval);
  assert.equal(done.code, "EXPORTED");
  assert.deepEqual(reopened.coach.act(approval), done);
  assert.equal(card(reopened.coach.status(initial.draftId)).filename, "note.md");
  assert.deepEqual(readdirSync(directory).filter((file) => file.endsWith(".md")), ["note.md"]);
});

test("a second SQLite writer cannot reserve another draft while the worker handles the first", (t) => {
  const directory = mkdtempSync(join(tmpdir(), "practice-coach-reserve-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const filename = join(directory, "coach.sqlite");
  const first = openStore(filename);
  const second = setup(filename);
  t.after(() => { first.close(); second.close(); });
  let secondDecision: Result | undefined;
  const coach = createCoach({
    store: first.store,
    draft: () => {
      secondDecision = second.coach.submit(attempt("a3", "q-resume"));
      return sample;
    },
    exportCard: () => ({ filename: "note.md" }),
  });

  coach.submit(attempt("a1"));
  assert.equal(coach.submit(attempt("a2", "q-resume")).code, "COACHING_READY");
  assert.equal(secondDecision?.code, "ATTEMPT_RECORDED");
  assert.equal(second.calls(), 0);
});

test("ambiguous draft work is recorded without running the worker twice", (t) => {
  const database = openStore(":memory:");
  t.after(database.close);
  let calls = 0;
  const { submit } = createCoach({
    store: database.store,
    draft: () => {
      calls += 1;
      throw new Error("uncertain worker outcome");
    },
    exportCard: () => ({ filename: "unexpected.md" }),
  });
  submit(attempt("a1"));
  const eligible = attempt("a2", "q-resume");
  assert.equal(submit(eligible).code, "COACHING_INTERRUPTED");
  assert.equal(submit(eligible).code, "COACHING_INTERRUPTED");
  assert.equal(calls, 1);
});

test("a correct answer committed by another writer cancels a still-pending draft", (t) => {
  const directory = mkdtempSync(join(tmpdir(), "practice-coach-cancel-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const filename = join(directory, "coach.sqlite");
  const first = openStore(filename);
  const second = setup(filename);
  t.after(() => { first.close(); second.close(); });
  const coach = createCoach({
    store: first.store,
    draft: () => {
      second.coach.submit(attempt("correct", "q-resume", "correct"));
      return sample;
    },
    exportCard: () => ({ filename: "note.md" }),
  });

  coach.submit(attempt("a1"));
  const eligible = attempt("a2", "q-resume");
  const decision = coach.submit(eligible);
  assert.equal(decision.code, "COACHING_CANCELLED");
  assert.equal(decision.card, undefined);
  assert.deepEqual(coach.submit(eligible), decision);
  assert.deepEqual(coach.status(), { code: "NO_PRACTICE" });
});

test("holds the run when the worker cannot provide evidence", (t) => {
  const database = openStore(":memory:");
  t.after(database.close);
  const coach = createCoach({
    store: database.store,
    draft: () => ({ ...sample, evidence: [] }),
    exportCard: () => { throw new Error("an unsupported draft must not export"); },
  });

  coach.submit(attempt("a1"));
  const decision = coach.submit(attempt("a2", "q-resume"));
  assert.deepEqual(decision, { code: "EVIDENCE_UNAVAILABLE" });
  assert.equal(coach.status().card, undefined);
});

test("rejecting a current card does not write a file or permit a later opposite decision", (t) => {
  let writes = 0;
  const { coach, close } = setup(":memory:", () => { writes += 1; return { filename: "note.md" }; });
  t.after(close);
  coach.submit(attempt("a1"));
  const offered = card(coach.submit(attempt("a2", "q-resume")));
  const predicted = card(coach.act({
    commandId: "p", draftId: offered.draftId, revision: offered.revision, action: "predict", answer: "before",
  }));
  const transferred = card(coach.act({
    commandId: "t", draftId: offered.draftId, revision: predicted.revision, action: "transfer", answer: "somewhere",
  }));
  const rejection = { commandId: "reject", draftId: offered.draftId, revision: transferred.revision, action: "reject" as const };

  const rejected = coach.act(rejection);
  assert.equal(card(rejected).phase, "rejected");
  assert.deepEqual(coach.act(rejection), rejected);
  assert.equal(coach.act({ ...rejection, commandId: "approve", action: "approve" }).code, "STALE_COMMAND");
  assert.equal(writes, 0);
});

test("fresh caller recovers a saved approval using the public draft revision after restart", (t) => {
  const directory = mkdtempSync(join(tmpdir(), "practice-coach-fresh-retry-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const database = join(directory, "coach.sqlite");
  const note = join(directory, "note.md");
  const first = setup(database, ({ markdown }) => {
    writeFileSync(note, markdown, { flag: "wx" });
    throw new Error("lost acknowledgment");
  });
  try {
    first.coach.submit(attempt("a1"));
    const offered = card(first.coach.submit(attempt("a2", "q-resume")));
    const predicted = card(first.coach.act({
      commandId: "p", draftId: offered.draftId, revision: offered.revision, action: "predict", answer: "before",
    }));
    const transferred = card(first.coach.act({
      commandId: "t", draftId: offered.draftId, revision: predicted.revision, action: "transfer", answer: "after approval",
    }));

    assert.equal(first.coach.retryExport(offered.draftId, transferred.revision).code, "STALE_COMMAND");
    assert.equal(existsSync(note), false);
    assert.equal(first.coach.act({
      commandId: "browser-tab-private", draftId: offered.draftId, revision: transferred.revision, action: "approve",
    }).code, "EXPORT_PENDING");
  } finally {
    first.close();
  }

  let writes = 0;
  const reopened = setup(database, ({ markdown }) => {
    writes += 1;
    assert.equal(readFileSync(note, "utf8"), markdown);
    return { filename: "note.md" };
  });
  t.after(reopened.close);
  const fresh = reopened.coach.status();
  const { draftId, revision } = card(fresh);
  assert.equal(JSON.stringify(fresh).includes("browser-tab-private"), false);
  assert.equal(reopened.coach.retryExport("missing", revision).code, "PRACTICE_NOT_FOUND");
  assert.equal(reopened.coach.retryExport(draftId, revision - 1).code, "STALE_COMMAND");
  assert.equal(writes, 0);

  const recovered = reopened.coach.retryExport(draftId, revision);
  assert.equal(recovered.code, "EXPORTED");
  assert.equal(card(recovered).filename, "note.md");
  assert.equal(JSON.stringify(recovered).includes("browser-tab-private"), false);
  assert.equal(reopened.coach.retryExport(draftId, revision).code, "STALE_COMMAND");
  assert.equal(writes, 1);
  assert.deepEqual(readdirSync(directory).filter((file) => file.endsWith(".md")), ["note.md"]);
});
