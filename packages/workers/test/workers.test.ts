import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, readlinkSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createExporter, draftFromSamples, resolveSampleExcerpt } from "../src/index.js";

test("draft cites the authored section and preserves the approved trace across preferences", () => {
  const trace = draftFromSamples({ misconception: "interrupt-repeat", preference: "trace" });
  const actions = draftFromSamples({ misconception: "interrupt-repeat", preference: "actions" });
  assert.ok(trace);
  assert.ok(actions);
  assert.notEqual(trace.question, actions.question);
  assert.deepEqual(trace.expectedTrace, ["setup", "before", "before", "after", "export"]);
  assert.deepEqual(actions.expectedTrace, trace.expectedTrace);
  assert.deepEqual(actions.evidence, trace.evidence);
  assert.equal(trace.evidence[0]?.heading, "Interrupt and resume");
  assert.match(trace.evidence[0]?.revision ?? "", /^[a-f0-9]{64}$/);
  assert.equal(draftFromSamples({ misconception: "other", preference: "trace" }), null);
});

test("excerpts require the exact authored citation ID and full source revision", () => {
  const draft = draftFromSamples({ misconception: "interrupt-repeat", preference: "trace" });
  const citation = draft?.evidence[0];
  assert.ok(citation);
  const quote = resolveSampleExcerpt(citation);
  assert.ok(quote);
  assert.match(quote, /starts again from the beginning of that node\.$/);
  assert.equal(readFileSync("fixtures/interrupt-resume.md", "utf8").includes(quote), true);
  assert.equal(resolveSampleExcerpt({ ...citation, citationId: "unknown" }), undefined);
  assert.equal(resolveSampleExcerpt({ ...citation, revision: citation.revision.slice(0, 12) }), undefined);
});

test("the authored simulator produces the same approved trace as the draft", () => {
  const output = execFileSync(process.execPath, ["fixtures/interrupt-trace.mjs"], { encoding: "utf8" });
  const traces = JSON.parse(output);
  const draft = draftFromSamples({ misconception: "interrupt-repeat", preference: "trace" });
  assert.deepEqual(traces.approved, draft?.expectedTrace);
  assert.deepEqual(traces.rejected, ["setup", "before", "before", "after"]);
});

test("a retried export has one immutable file and rejects different bytes", (t) => {
  const vault = mkdtempSync(join(tmpdir(), "coach-worker-"));
  t.after(() => rmSync(vault, { recursive: true, force: true }));
  const content = "# Approved practice\n";
  const saved = createExporter(vault)({ draftId: "draft-1", markdown: content });
  const retry = createExporter(vault);
  assert.deepEqual(retry({ draftId: "draft-1", markdown: content }), saved);
  assert.throws(() => retry({ draftId: "draft-1", markdown: "different\n" }), /collision/i);
  assert.deepEqual(readdirSync(vault), [saved.filename]);
  assert.equal(readFileSync(join(vault, saved.filename), "utf8"), content);
});

test("export rejects a symlink destination without following or changing it", (t) => {
  const vault = mkdtempSync(join(tmpdir(), "coach-worker-"));
  t.after(() => rmSync(vault, { recursive: true, force: true }));
  const exportCard = createExporter(vault);
  const { filename } = exportCard({ draftId: "draft-2", markdown: "original" });
  const destination = join(vault, filename);
  const original = join(vault, "unchanged");
  writeFileSync(original, "new");
  rmSync(destination);
  symlinkSync(original, destination);
  assert.throws(() => exportCard({ draftId: "draft-2", markdown: "new" }), /collision/i);
  assert.equal(readlinkSync(destination), original);
  assert.equal(readFileSync(original, "utf8"), "new");
  assert.throws(() => exportCard({ draftId: "../escape", markdown: "x" }), /invalid/i);
});
