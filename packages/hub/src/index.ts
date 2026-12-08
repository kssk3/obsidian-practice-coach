import type { Attempt, CardView, Command, Draft, DraftRecovery, DraftWorker, ExportWorker, Result } from "../../contracts/src/index.js";
import { gradeAttempt, gradeTransfer } from "../../practice/src/index.js";

interface Episode {
  id: string;
  concept: string;
  misconception: string;
  exercises: string[];
  reserved: boolean;
}

interface Card {
  id: string;
  episodeId: string;
  revision: number;
  phase: CardView["phase"];
  draft: Draft;
  transferCorrect?: boolean;
  filename?: string;
  exportCode?: string;
}

interface Receipt {
  id: string;
  fingerprint: string;
  result: Result;
}

interface DraftReservation {
  episodeId: string;
  input: Parameters<DraftWorker>[0];
  revision: number;
  ownerPid: number | null;
}

interface AttemptReceipt extends Receipt {
  draftReservation?: DraftReservation;
  lastRetryRevision?: number;
}

interface DraftOwner {
  pid: number;
  isRunning(pid: number): boolean;
}

interface ExportIntent {
  draftId: string;
  markdown: string;
}

interface CommandReceipt extends Receipt {
  exportIntent?: ExportIntent;
}

type ExportDecision = { result: Result } | { receiptId: string };

export interface CoachState {
  attempts: AttemptReceipt[];
  commands: CommandReceipt[];
  episodes: Episode[];
  cards: Card[];
}

export function emptyState(): CoachState {
  return { attempts: [], commands: [], episodes: [], cards: [] };
}

export interface Store {
  read<T>(work: (state: CoachState) => T): T;
  update<T>(work: (state: CoachState) => T): T;
}

export interface Coach {
  submit(attempt: Attempt): Promise<Result>;
  attemptStatus(attemptId: string): Result;
  retryDraft(recovery: DraftRecovery): Promise<Result>;
  act(command: Command): Result;
  retryExport(draftId: string, revision: number): Result;
  status(draftId?: string): Result;
}

type DraftDecision = { result: Result } | { reservation: DraftReservation };

export function createCoach({ store, draft, exportCard, draftOwner }: {
  store: Store; draft: DraftWorker; exportCard: ExportWorker; draftOwner: DraftOwner;
}): Coach {
  async function submit(attempt: Attempt): Promise<Result> {
    const { attemptId, exerciseId, quizRevision, answerOption, preference = "trace" } = attempt;
    if (!attemptId.trim() || (preference !== "trace" && preference !== "actions")) return { code: "INVALID_ATTEMPT" };
    const fingerprint = JSON.stringify([exerciseId, quizRevision, answerOption, preference]);
    const decision = store.update((state): DraftDecision => {
      const previous = state.attempts.find((receipt) => receipt.id === attemptId);
      if (previous) {
        return { result: previous.fingerprint === fingerprint ? previous.result : { code: "ATTEMPT_CONFLICT" } };
      }
      const grade = gradeAttempt(exerciseId, quizRevision, answerOption);
      if (!grade) return { result: { code: "INVALID_ATTEMPT" } };
      if (grade.misconception === null) {
        state.episodes = state.episodes.filter((episode) => episode.concept !== grade.concept);
      }
      const reserved = grade.misconception === null ? undefined : reserveEpisode(state, grade.concept, grade.misconception, exerciseId);
      if (!reserved) {
        const result = { code: "ATTEMPT_RECORDED" };
        state.attempts.push({ id: attemptId, fingerprint, result });
        return { result };
      }
      const reservation = {
        episodeId: reserved.id, input: { misconception: reserved.misconception, preference },
        revision: 1, ownerPid: draftOwner.pid,
      };
      state.attempts.push({ id: attemptId, fingerprint, result: { code: "COACHING_PENDING" }, draftReservation: reservation });
      return { reservation };
    });
    return "result" in decision ? decision.result : runDraft(attemptId, decision.reservation);
  }

  function attemptStatus(attemptId: string): Result {
    return store.read((state) => recoveryStatus(state, state.attempts.find((item) => item.id === attemptId)));
  }

  function recoveryStatus(state: CoachState, receipt: AttemptReceipt | undefined): Result {
    if (!receipt) return { code: "ATTEMPT_NOT_FOUND" };
    const reservation = receipt.draftReservation;
    if (!reservation) {
      const untracked = receipt.result.code === "COACHING_PENDING" || receipt.result.code === "COACHING_INTERRUPTED";
      return untracked ? { code: "DRAFT_RECOVERY_UNAVAILABLE" } : receipt.result;
    }
    if (!state.episodes.some((episode) => episode.id === reservation.episodeId)) return { code: "COACHING_CANCELLED" };
    if (reservation.ownerPid !== null && draftOwner.isRunning(reservation.ownerPid)) return { code: "COACHING_PENDING" };
    return { code: "COACHING_RECOVERABLE", recovery: { attemptId: receipt.id, revision: reservation.revision } };
  }

  async function retryDraft({ attemptId, revision }: DraftRecovery): Promise<Result> {
    if (!attemptId.trim() || !Number.isSafeInteger(revision) || revision < 1) return { code: "INVALID_ATTEMPT" };
    const decision = store.update((state): DraftDecision => {
      const receipt = state.attempts.find((item) => item.id === attemptId);
      const current = receipt?.draftReservation;
      const result = recoveryStatus(state, receipt);
      if (!receipt || result.code === "DRAFT_RECOVERY_UNAVAILABLE") return { result };
      if (current?.revision !== revision) {
        const duplicate = receipt.lastRetryRevision === revision && !result.recovery;
        return { result: duplicate ? result : { code: "STALE_DRAFT_RETRY" } };
      }
      if (!result.recovery) return { result };
      const reservation = { ...current, revision: current.revision + 1, ownerPid: draftOwner.pid };
      receipt.draftReservation = reservation;
      receipt.lastRetryRevision = revision;
      receipt.result = { code: "COACHING_PENDING" };
      return { reservation };
    });
    return "result" in decision ? decision.result : runDraft(attemptId, decision.reservation);
  }

  async function runDraft(attemptId: string, reservation: DraftReservation): Promise<Result> {
    let candidate: Draft | null | "interrupted";
    try {
      candidate = await draft(reservation.input);
    } catch {
      candidate = "interrupted";
    }
    return store.update((state) => {
      const receipt = state.attempts.find((item) => item.id === attemptId);
      if (!receipt) throw new Error("Missing draft reservation");
      if (receipt.draftReservation?.revision !== reservation.revision) return receipt.result;
      delete receipt.draftReservation;
      if (!state.episodes.some((episode) => episode.id === reservation.episodeId)) {
        receipt.result = { code: "COACHING_CANCELLED" };
      } else if (candidate === "interrupted") {
        receipt.draftReservation = { ...reservation, ownerPid: null };
        receipt.result = { code: "COACHING_INTERRUPTED" };
      } else if (!candidate || candidate.evidence.length === 0) {
        receipt.result = { code: "EVIDENCE_UNAVAILABLE" };
      } else {
        const card: Card = { id: crypto.randomUUID(), episodeId: reservation.episodeId, revision: 1, phase: "prediction", draft: candidate };
        state.cards.push(card);
        receipt.result = { code: "COACHING_READY", card: viewOf(card) };
      }
      return receipt.result;
    });
  }

  function act(command: Command): Result {
    if (!command.commandId.trim() || !Number.isSafeInteger(command.revision) || command.revision < 1) {
      return { code: "INVALID_COMMAND" };
    }
    const fingerprint = JSON.stringify([command.draftId, command.revision, command.action, command.answer ?? null]);
    const decision = store.update((state): ExportDecision => {
      const previous = state.commands.find((receipt) => receipt.id === command.commandId);
      if (previous) {
        if (previous.fingerprint !== fingerprint) return { result: { code: "COMMAND_CONFLICT" } };
        return previous.exportIntent ? { receiptId: previous.id } : { result: previous.result };
      }
      const card = state.cards.find((item) => item.id === command.draftId);
      if (!card) return { result: { code: "PRACTICE_NOT_FOUND" } };
      if (card.revision !== command.revision || !matchesPhase(command.action, card.phase)) {
        return { result: { code: "STALE_COMMAND", card: viewOf(card) } };
      }
      const result = advance(state, card, command);
      if (result.code === "INVALID_COMMAND") return { result };
      const receipt: CommandReceipt = { id: command.commandId, fingerprint, result };
      state.commands.push(receipt);
      if (command.action !== "approve") return { result };
      receipt.exportIntent = { draftId: card.id, markdown: renderMarkdown(card) };
      return { receiptId: receipt.id };
    });
    return "result" in decision ? decision.result : completeExport(decision.receiptId);
  }

  function retryExport(draftId: string, revision: number): Result {
    if (!Number.isSafeInteger(revision) || revision < 1) return { code: "INVALID_COMMAND" };
    const decision = store.read((state): ExportDecision => {
      const card = state.cards.find((item) => item.id === draftId);
      if (!card) return { result: { code: "PRACTICE_NOT_FOUND" } };
      if (card.phase !== "export_pending" || card.revision !== revision) {
        return { result: { code: "STALE_COMMAND", card: viewOf(card) } };
      }
      const approval = state.commands.find((receipt) => receipt.exportIntent?.draftId === card.id);
      if (!approval) return { result: { code: "EXPORT_PENDING", card: viewOf(card) } };
      return { receiptId: approval.id };
    });
    return "result" in decision ? decision.result : completeExport(decision.receiptId);
  }

  function completeExport(receiptId: string): Result {
    const approval = store.read((state) => state.commands.find((item) => item.id === receiptId));
    if (!approval) throw new Error("Missing export reservation");
    const intent = approval.exportIntent;
    if (!intent) return approval.result;

    let outcome: { filename: string } | { code: "EXPORT_PENDING" | "EXPORT_CONFLICT" };
    try {
      outcome = exportCard(intent);
    } catch (error: unknown) {
      const conflict = typeof error === "object" && error !== null && "code" in error && error.code === "EXPORT_CONFLICT";
      outcome = { code: conflict ? "EXPORT_CONFLICT" : "EXPORT_PENDING" };
    }
    return store.update((state) => {
      const receipt = state.commands.find((item) => item.id === receiptId);
      const card = state.cards.find((item) => item.id === intent.draftId);
      if (!receipt || !card) throw new Error("Missing export reservation");
      if (!receipt.exportIntent) return receipt.result;
      if ("filename" in outcome) {
        card.phase = "exported";
        card.filename = outcome.filename;
        card.revision += 1;
        delete card.exportCode;
        delete receipt.exportIntent;
        receipt.result = { code: "EXPORTED", card: viewOf(card) };
      } else {
        card.exportCode = outcome.code;
        receipt.result = { code: outcome.code, card: viewOf(card) };
      }
      return receipt.result;
    });
  }

  function status(draftId?: string): Result {
    return store.read((state) => {
      const card = draftId ? state.cards.find((entry) => entry.id === draftId) : state.cards.at(-1);
      if (card) return { code: card.exportCode ?? "OK", card: viewOf(card) };
      return { code: draftId ? "PRACTICE_NOT_FOUND" : "NO_PRACTICE" };
    });
  }

  return { submit, attemptStatus, retryDraft, act, retryExport, status };
}

function reserveEpisode(state: CoachState, concept: string, misconception: string, exerciseId: string): Episode | undefined {
  let episode = state.episodes.find((entry) => entry.concept === concept && entry.misconception === misconception);
  if (!episode) {
    episode = { id: crypto.randomUUID(), concept, misconception, exercises: [], reserved: false };
    state.episodes.push(episode);
  }
  if (!episode.exercises.includes(exerciseId)) episode.exercises.push(exerciseId);
  if (episode.reserved || episode.exercises.length < 2) return undefined;
  episode.reserved = true;
  return episode;
}

function matchesPhase(action: Command["action"], phase: CardView["phase"]): boolean {
  if (action === "predict") return phase === "prediction";
  if (action === "transfer") return phase === "transfer";
  return (action === "approve" || action === "reject") && phase === "approval";
}

function advance(state: CoachState, card: Card, command: Command): Result {
  switch (command.action) {
    case "predict":
      if (!command.answer?.trim()) return { code: "INVALID_COMMAND" };
      card.phase = "transfer";
      card.revision += 1;
      return { code: "PREDICTION_RECORDED", card: viewOf(card) };
    case "transfer": {
      const answer = command.answer;
      if (!answer?.trim()) return { code: "INVALID_COMMAND" };
      const { transferOptions, transferAnswer } = card.draft;
      if (transferOptions && !transferOptions.some(({ id }) => gradeTransfer(answer, id))) {
        return { code: "INVALID_COMMAND" };
      }
      card.transferCorrect = gradeTransfer(answer, transferAnswer);
      if (card.transferCorrect) state.episodes = state.episodes.filter((entry) => entry.id !== card.episodeId);
      card.phase = "approval";
      card.revision += 1;
      return { code: "TRANSFER_RECORDED", card: viewOf(card) };
    }
    case "approve":
      card.phase = "export_pending";
      card.exportCode = "EXPORT_PENDING";
      card.revision += 1;
      return { code: "EXPORT_PENDING", card: viewOf(card) };
    case "reject":
      card.phase = "rejected";
      card.revision += 1;
      return { code: "REJECTED", card: viewOf(card) };
  }
}

function viewOf(card: Card): CardView {
  const { id, phase, revision, draft, transferCorrect, filename } = card;
  const view: CardView = {
    draftId: id, phase, revision, question: draft.question,
    evidence: draft.evidence.map(({ citationId, heading, revision }) => ({ citationId, heading, revision })),
  };
  if (phase !== "prediction") {
    view.explanation = draft.explanation;
    view.expectedTrace = draft.expectedTrace;
    view.transferQuestion = draft.transferQuestion;
    if (draft.transferOptions !== undefined) view.transferOptions = draft.transferOptions;
  }
  if (transferCorrect !== undefined) view.transferCorrect = transferCorrect;
  if (filename !== undefined) view.filename = filename;
  return view;
}

function renderMarkdown(card: Card): string {
  const { question, explanation, expectedTrace, transferQuestion, transferAnswer, transferOptions, evidence } = card.draft;
  const answerLabel = transferOptions?.find(({ id }) => id === transferAnswer)?.label;
  return [
    "# Obsidian 연습 카드",
    "",
    "## 예측 문제",
    question,
    "",
    "## 해설",
    explanation,
    "",
    `실제 로그 순서: ${expectedTrace.join(" → ")}`,
    "",
    "## 전이 문제",
    transferQuestion,
    "",
    `정답: ${answerLabel === undefined ? transferAnswer : `${answerLabel} (${transferAnswer})`}`,
    "",
    "## 근거",
    ...evidence.map(({ citationId, heading, revision }) => `- ${heading} (${citationId}, 리비전 ${revision})`),
    "",
  ].join("\n");
}
