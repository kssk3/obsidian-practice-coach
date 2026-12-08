import type { BaseChatModel } from "@langchain/core/language_models/chat_models";
import { AIMessage, ToolMessage } from "@langchain/core/messages";
import { fakeModel } from "@langchain/core/testing";
import { tool } from "@langchain/core/tools";
import { z } from "zod";
import type { Draft, DraftWorker, Evidence } from "../../contracts/src/index.js";

type DraftInput = Parameters<DraftWorker>[0];
type NoteEvidence = Required<Evidence> & { sourceId: string };

interface DraftOptions {
  createModel: (input: DraftInput) => BaseChatModel;
  readEvidence: (input: DraftInput) => NoteEvidence | null;
  practice: Omit<Draft, "question" | "evidence" | "explanation">;
}

const readToolName = "read_practice_note";
const citationFields = {
  sourceId: z.string(),
  citationId: z.string(),
  revision: z.string().regex(/^[0-9a-f]{64}$/),
};

const responseSchema = z.strictObject({
  question: z.string().trim().min(1).max(600),
  explanation: z.string().trim().min(1).max(2000),
  citation: z.strictObject(citationFields),
});

function parseJson(content: string): unknown {
  try {
    return JSON.parse(content);
  } catch {
    return undefined;
  }
}

export function createDeepAgentDraft({ createModel, readEvidence, practice }: DraftOptions): DraftWorker {
  // The SDK's inner callbacks can lose an enclosing trace context. Opt out in this local server process before loading the SDK.
  for (const flag of [
    "LANGSMITH_TRACING", "LANGSMITH_TRACING_V2", "LANGCHAIN_TRACING", "LANGCHAIN_TRACING_V2",
  ]) delete process.env[flag];

  return async (input) => {
    const { createDeepAgent } = await import("deepagents");
    const reads: NoteEvidence[] = [];
    const readNote = tool(() => {
      const note = readEvidence(input);
      if (note === null) return "No approved source is available.";
      reads.push(note);
      return JSON.stringify(note);
    }, {
      name: readToolName,
      description: "Read the approved synthetic note excerpt for the current misconception.",
      schema: z.strictObject({}),
    });

    const agent = createDeepAgent({
      model: createModel(input),
      tools: [readNote],
      // Deep Agents replaces its default middleware when a custom entry has the same name.
      middleware: [{ name: "FilesystemMiddleware" }, { name: "subAgentMiddleware" }],
      checkpointer: false,
      systemPrompt: "Read the approved practice note before drafting. Write a prediction question without its answer and an explanation based on the excerpt. Return only JSON with question, explanation, and citation containing the read sourceId, citationId, and revision.",
    });
    const result = await agent.invoke({
      messages: [{ role: "user", content: JSON.stringify(input) }],
    }, { recursionLimit: 10, signal: AbortSignal.timeout(4000) });
    const final = result.messages.at(-1);
    if (!final || !AIMessage.isInstance(final)) return null;
    const proposal = responseSchema.safeParse(parseJson(final.text));
    if (!proposal.success) return null;

    const { question, explanation, citation } = proposal.data;
    const match = reads.find((read) => read.sourceId === citation.sourceId &&
      read.citationId === citation.citationId && read.revision === citation.revision);
    if (match === undefined) return null;

    const { citationId, heading, revision } = match;
    return { ...practice, question, explanation, evidence: [{ citationId, heading, revision }] };
  };
}

export function createSyntheticDeepAgentDraft({
  readEvidence, practice, draftText,
}: Omit<DraftOptions, "createModel"> & { draftText: (preference: DraftInput["preference"]) => Pick<Draft, "question" | "explanation"> }): DraftWorker {
  const readCitation = z.object(citationFields);
  return createDeepAgentDraft({
    readEvidence,
    practice,
    createModel: ({ preference }) => fakeModel()
      .respondWithTools([{ name: readToolName, args: {} }])
      .respond((messages) => {
        const read = messages.findLast((message) => ToolMessage.isInstance(message) && message.name === readToolName);
        const citation = read && readCitation.safeParse(parseJson(read.text));
        if (!citation?.success) return new AIMessage("No approved source is available.");
        return new AIMessage(JSON.stringify({ ...draftText(preference), citation: citation.data }));
      }),
  });
}
