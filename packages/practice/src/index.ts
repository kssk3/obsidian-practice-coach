export type Grade = { concept: string; misconception: string | null };

const exercises: ReadonlyMap<string, ReadonlyMap<string, string | null>> = new Map([
  ["q-before", new Map([["correct", null], ["wrong", "interrupt-repeat"], ["other", "fresh-thread"]])],
  ["q-resume", new Map([["correct", null], ["wrong", "interrupt-repeat"], ["other", "checkpoint-order"]])],
]);

export function gradeAttempt(exerciseId: string, quizRevision: string, answerOption: string): Grade | undefined {
  if (quizRevision !== "v1") return undefined;
  const misconception = exercises.get(exerciseId)?.get(answerOption);
  if (misconception === undefined) return undefined;
  return { concept: "interrupt", misconception };
}

export function gradeTransfer(answer: string, expected: string): boolean {
  const normalize = (value: string) => value.normalize("NFKC").trim().toLowerCase().replace(/\s+/g, " ");
  return normalize(answer) === normalize(expected);
}
