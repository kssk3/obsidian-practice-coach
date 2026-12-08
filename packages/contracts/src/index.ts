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
  /** Verified excerpt of the cited section. Sent only after prediction, when citation id and revision still match. */
  excerpt?: string;
}

export interface TransferOption {
  id: string;
  label: string;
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
  /** Choices for the transfer question; the chosen id is sent as Command.answer. Older drafts have none. */
  transferOptions?: readonly TransferOption[];
  transferCorrect?: boolean;
  filename?: string;
}

export interface Result {
  code: string;
  card?: CardView;
  recovery?: DraftRecovery;
}

export interface DraftRecovery {
  attemptId: string;
  revision: number;
}

export interface Draft {
  question: string;
  evidence: readonly Evidence[];
  explanation: string;
  expectedTrace: readonly string[];
  transferQuestion: string;
  transferOptions?: readonly TransferOption[];
  transferAnswer: string;
}

export type DraftWorker = (input: { misconception: string; preference: "trace" | "actions" }) => Draft | null | Promise<Draft | null>;
export type ExportWorker = (input: { draftId: string; markdown: string }) => { filename: string };
