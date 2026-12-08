import assert from "node:assert/strict";
import { test } from "node:test";
import { AIMessage, ToolMessage } from "@langchain/core/messages";
import { FakeBuiltModel } from "@langchain/core/testing";
import { z } from "zod";
import { createCoach } from "../../hub/src/index.js";
import { openStore } from "../../../apps/backend/src/sqlite.js";
import { createDeepAgentDraft } from "../src/deep-agent-draft.js";

const note = {
  sourceId: "synthetic-source",
  citationId: "synthetic-source:aaaaaaaaaaaa",
  heading: "One controlled excerpt",
  revision: "a".repeat(64),
  excerpt: "An interrupted node runs again from the beginning.",
};
const citation = { citationId: note.citationId, heading: note.heading, revision: note.revision };
const citationSchema = z.object({ sourceId: z.string(), citationId: z.string(), revision: z.string() });
const readNote = "read_practice_note";
const input = { misconception: "interrupt-repeat", preference: "trace" } as const;
const practice = {
  expectedTrace: ["before", "before", "after"],
  transferQuestion: "Where should the one-time effect go?",
  transferAnswer: "after approval",
};
function answer(evidence: z.infer<typeof citationSchema>) {
  return new AIMessage(JSON.stringify({
    question: "Which work runs twice?", explanation: "The interrupted node begins again.", citation: evidence,
  }));
}

class InspectableModel extends FakeBuiltModel {
  readonly toolNames: string[][] = [];

  override bindTools(tools: Parameters<FakeBuiltModel["bindTools"]>[0]) {
    this.toolNames.push(tools.map(({ name }) => name));
    return super.bindTools(tools);
  }
}

test("the SDK exposes only the controlled read tool and gives the model its actual result", async (t) => {
  const model = new InspectableModel();
  const toolCallId = "read-for-draft";
  model.respondWithTools([{ name: readNote, args: {}, id: toolCallId }]);
  model.respond((messages) => {
    const result = messages.find((entry) => ToolMessage.isInstance(entry) && entry.tool_call_id === toolCallId);
    assert.ok(result);
    const content: unknown = JSON.parse(result.text);
    assert.deepEqual(content, note);
    t.diagnostic(JSON.stringify({ tool: readNote, toolCallId, returned: content }));
    return answer(citationSchema.parse(content));
  });
  const draft = createDeepAgentDraft({ createModel: () => model, readEvidence: () => note, practice });
  const result = await draft(input);
  assert.deepEqual(result?.evidence, [citation]);
  assert.ok(model.toolNames.length > 0);
  for (const availableTools of model.toolNames) assert.deepEqual(availableTools, [readNote]);
  t.diagnostic(JSON.stringify({ boundTools: model.toolNames, draftCitation: result?.evidence }));
});

test("the Hub holds stale and previous-run citations and does not allow path input", async (t) => {
  const current = new InspectableModel();
  current.respondWithTools([{ name: readNote, args: {} }]);
  current.respond(answer(citationSchema.parse(note)));
  const previousOnly = new InspectableModel().respond(answer(citationSchema.parse(note)));
  const staleRevision = new InspectableModel()
    .respondWithTools([{ name: readNote, args: {} }])
    .respond(answer({ sourceId: note.sourceId, citationId: note.citationId, revision: "b".repeat(64) }));
  const pathArgument = new InspectableModel()
    .respondWithTools([{ name: readNote, args: { path: "not-in-corpus.md" } }])
    .respond(answer(citationSchema.parse(note)));
  const models = [current, previousOnly, staleRevision, pathArgument];
  let reads = 0;
  const draft = createDeepAgentDraft({
    createModel: () => {
      const model = models.shift();
      assert.ok(model);
      return model;
    },
    readEvidence: () => { reads += 1; return note; },
    practice,
  });
  const database = openStore(":memory:");
  t.after(database.close);
  const coach = createCoach({
    draftOwner: { pid: process.pid, isRunning: () => true },
    store: database.store, draft, exportCard: () => { throw new Error("an unapproved draft must not export"); },
  });

  const replay = async (runId: string) => {
    const attempt = { attemptId: runId + "-first", exerciseId: "q-before", quizRevision: "v1", answerOption: "wrong" };
    assert.deepEqual(await coach.submit(attempt), { code: "ATTEMPT_RECORDED" });
    return coach.submit({ ...attempt, attemptId: runId + "-second", exerciseId: "q-resume" });
  };
  const resetEpisode = async (runId: string) => {
    await coach.submit({ attemptId: runId + "-reset", exerciseId: "q-before", quizRevision: "v1", answerOption: "correct" });
  };

  assert.equal((await replay("valid")).code, "COACHING_READY");
  assert.equal(reads, 1);
  await resetEpisode("valid");
  assert.deepEqual(await replay("previous-only"), { code: "EVIDENCE_UNAVAILABLE" });
  assert.equal(reads, 1);
  await resetEpisode("previous-only");
  assert.deepEqual(await replay("stale"), { code: "EVIDENCE_UNAVAILABLE" });
  assert.equal(reads, 2);
  await resetEpisode("stale");
  assert.deepEqual(await replay("path"), { code: "EVIDENCE_UNAVAILABLE" });
  assert.equal(reads, 2);
  assert.equal(database.store.read(({ cards }) => cards.length), 1);
});
