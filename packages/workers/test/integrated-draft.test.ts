import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { createSyntheticDeepAgentDraft, draftFromSamples, readSampleNote, sampleDraftText, samplePractice } from "../src/index.js";

// PR #5 approved the Korean learner copy; W2 split the text so the mock Deep Agents path reuses it.
const approved = {
  trace: {
    question: "준비 노드는 `setup`, 승인 노드는 interrupt() 전에 `before`·재개 뒤에 `after`, 내보내기 노드는 `export`를 남깁니다. 승인하고 재개하면 로그가 어떤 순서로 찍힐까요?",
  },
  actions: {
    question: "준비 작업이 끝나고, 승인 노드가 승인을 기다리며 멈췄다가, 운영자가 재개하고, 카드를 내보낼 때까지 운영자가 보게 되는 동작을 순서대로 적으세요.",
  },
  explanation: "재개하면 멈췄던 승인 노드가 처음부터 다시 실행되므로 `before`가 두 번 찍힙니다. 이미 끝난 준비 노드는 다시 실행되지 않습니다. 한 번만 실행해야 하는 처리는 승인 뒤의 별도 노드로 옮기고, 재시도해도 중복되지 않게 만드세요.",
} as const;

function currentSection() {
  const markdown = readFileSync("fixtures/interrupt-resume.md", "utf8");
  const section = markdown.split(/^## /m).find((part) => part.startsWith("중단과 재개\n"));
  assert.ok(section);
  return { section, revision: createHash("sha256").update(section).digest("hex") };
}

for (const preference of ["trace", "actions"] as const) {
  test(`default and mock Deep Agents drafts keep the approved Korean copy (${preference})`, async () => {
    const input = { misconception: "interrupt-repeat", preference } as const;
    const fixed = draftFromSamples(input);
    const mock = await createSyntheticDeepAgentDraft({ readEvidence: readSampleNote, practice: samplePractice, draftText: sampleDraftText })(input);
    for (const draft of [fixed, mock]) {
      assert.ok(draft);
      assert.equal(draft.question, approved[preference].question);
      assert.equal(draft.explanation, approved.explanation);
      assert.deepEqual(draft.expectedTrace, ["setup", "before", "before", "after", "export"]);
      assert.equal(draft.transferAnswer, "after-approval");
    }
  });
}

test("the integrated note citation is derived from the Korean section actually read", () => {
  const { section, revision } = currentSection();
  const note = readSampleNote({ misconception: "interrupt-repeat", preference: "trace" });
  assert.ok(note);
  assert.equal(note.heading, "중단과 재개");
  assert.equal(note.revision, revision);
  assert.equal(note.citationId, `synthetic-interrupt-resume:${revision.slice(0, 12)}`);
  assert.equal(section.includes(note.excerpt), true);
});
