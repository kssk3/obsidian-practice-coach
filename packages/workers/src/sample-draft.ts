import { createHash } from "node:crypto";
import { closeSync, constants, fstatSync, openSync, readFileSync, realpathSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import type { DraftWorker, Evidence } from "../../contracts/src/index.js";

const heading = "Interrupt and resume";
const sourceId = "synthetic-interrupt-resume";
const sampleExcerpt = "When an interrupted node resumes on the same thread, it starts again from the beginning of that node.";
const fixtureRoot = resolve(import.meta.dirname, "../../..");
const projectRoot = basename(fixtureRoot) === "dist" ? dirname(fixtureRoot) : fixtureRoot;
const corpus = join(projectRoot, "fixtures");
const source = join(corpus, "interrupt-resume.md");

function readEvidence(): Evidence | null {
  let file: number;
  try {
    if (realpathSync(corpus) !== corpus) return null;
    file = openSync(source, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") return null;
    throw error;
  }

  try {
    const info = fstatSync(file);
    if (!info.isFile() || info.size > 16_384) return null;
    const markdown = readFileSync(file, "utf8");
    const section = markdown.split(/^## /m).find((part) => part.startsWith(heading + "\n"));
    if (!section?.includes(sampleExcerpt)) return null;
    const revision = createHash("sha256").update(section).digest("hex");
    return { citationId: `${sourceId}:${revision.slice(0, 12)}`, heading, revision };
  } finally {
    closeSync(file);
  }
}

export function resolveSampleExcerpt({ citationId, revision }: Pick<Evidence, "citationId" | "revision">): string | undefined {
  try {
    const current = readEvidence();
    if (current && current.citationId === citationId && current.revision === revision) return sampleExcerpt;
  } catch {
    return undefined;
  }
}

export const draftFromSamples: DraftWorker = ({ misconception, preference }) => {
  if (misconception !== "interrupt-repeat") return null;
  const evidence = readEvidence();
  if (!evidence) return null;

  return {
    question: preference === "actions"
      ? "List what the operator observes as a setup operation starts, a node pauses for approval, and the operator resumes it."
      : "Predict the log order for a completed setup node followed by an approval node that logs before interrupt() and after resume, and then exports.",
    evidence: [evidence],
    explanation: "Resuming an interrupted node starts that node from its beginning. A completed setup node is not repeated. Move one-time effects to a separate node after approval and make those effects safe to retry.",
    expectedTrace: ["setup", "before", "before", "after", "export"],
    transferQuestion: "한 번만 실행해야 하는 저장 처리는 어디에 두면 좋을까요?",
    transferOptions: [
      { id: "before-interrupt", label: "중단되기 전, 같은 노드 안에 둡니다." },
      { id: "after-approval", label: "승인이 끝난 뒤, 별도의 노드에 둡니다." },
    ],
    transferAnswer: "after-approval",
  };
};
