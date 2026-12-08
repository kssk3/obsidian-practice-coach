import { createHash } from "node:crypto";
import { closeSync, constants, fstatSync, openSync, readFileSync, realpathSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import type { Draft, DraftWorker, Evidence } from "../../contracts/src/index.js";

const heading = "중단과 재개";
const sourceId = "synthetic-interrupt-resume";
const sampleExcerpt = "같은 스레드에서 중단된 노드를 재개하면, 그 노드의 처음부터 다시 실행됩니다.";
const fixtureRoot = resolve(import.meta.dirname, "../../..");
const projectRoot = basename(fixtureRoot) === "dist" ? dirname(fixtureRoot) : fixtureRoot;
const corpus = join(projectRoot, "fixtures");
const source = join(corpus, "interrupt-resume.md");

function readEvidence() {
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
    return { sourceId, citationId: `${sourceId}:${revision.slice(0, 12)}`, heading, revision, excerpt: sampleExcerpt };
  } finally {
    closeSync(file);
  }
}

export function resolveSampleExcerpt({ citationId, revision }: Pick<Evidence, "citationId" | "revision">): string | undefined {
  try {
    const current = readEvidence();
    if (current && current.citationId === citationId && current.revision === revision) return current.excerpt;
  } catch {
    return undefined;
  }
}

type DraftInput = Parameters<DraftWorker>[0];

export function readSampleNote({ misconception }: DraftInput) {
  return misconception === "interrupt-repeat" ? readEvidence() : null;
}

export function sampleDraftText(preference: DraftInput["preference"]) {
  return {
    question: preference === "actions"
      ? "준비 작업이 끝나고, 승인 노드가 승인을 기다리며 멈췄다가, 운영자가 재개하고, 카드를 내보낼 때까지 운영자가 보게 되는 동작을 순서대로 적으세요."
      : "준비 노드는 `setup`, 승인 노드는 interrupt() 전에 `before`·재개 뒤에 `after`, 내보내기 노드는 `export`를 남깁니다. 승인하고 재개하면 로그가 어떤 순서로 찍힐까요?",
    explanation: "재개하면 멈췄던 승인 노드가 처음부터 다시 실행되므로 `before`가 두 번 찍힙니다. 이미 끝난 준비 노드는 다시 실행되지 않습니다. 한 번만 실행해야 하는 처리는 승인 뒤의 별도 노드로 옮기고, 재시도해도 중복되지 않게 만드세요.",
  };
}

export const samplePractice = {
  expectedTrace: ["setup", "before", "before", "after", "export"],
  transferQuestion: "한 번만 실행해야 하는 저장 처리는 어디에 두면 좋을까요?",
  transferOptions: [
    { id: "before-interrupt", label: "중단되기 전, 같은 노드 안에 둡니다." },
    { id: "after-approval", label: "승인이 끝난 뒤, 별도의 노드에 둡니다." },
  ],
  transferAnswer: "after-approval",
} satisfies Omit<Draft, "question" | "explanation" | "evidence">;

export function draftFromSamples(input: DraftInput): Draft | null {
  const note = readSampleNote(input);
  if (note === null) return null;
  const { citationId, heading, revision } = note;
  return { ...samplePractice, ...sampleDraftText(input.preference), evidence: [{ citationId, heading, revision }] };
}
