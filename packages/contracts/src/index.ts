export interface Attempt {
  attemptId: string;
  exerciseId: string;
  quizRevision: string;
  answerOption: string;
  preference?: "trace" | "actions";
}

export interface Command {
  commandId: string;
  draftId: string;
  revision: number;
  action: "predict" | "transfer" | "approve" | "reject";
  answer?: string;
}

export interface Evidence {
  citationId: string;
  heading: string;
  revision: string;
}

export interface CardView {
  draftId: string;
  revision: number;
  phase: "prediction" | "transfer" | "approval" | "export_pending" | "exported" | "rejected";
  question: string;
  evidence: readonly Evidence[];
  explanation?: string;
  expectedTrace?: readonly string[];
  transferQuestion?: string;
  transferCorrect?: boolean;
  filename?: string;
}

export interface Result {
  code: string;
  card?: CardView;
}

export interface Draft {
  question: string;
  evidence: readonly Evidence[];
  explanation: string;
  expectedTrace: readonly string[];
  transferQuestion: string;
  transferAnswer: string;
}

export type DraftWorker = (input: { misconception: string; preference: "trace" | "actions" }) => Draft | null;
export type ExportWorker = (input: { draftId: string; markdown: string }) => { filename: string };
