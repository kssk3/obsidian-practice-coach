import { readFile } from "node:fs/promises";

const help = "Usage: coach replay <attempts.json> | status [draftId] | command <JSON> | attempt-status <attemptId> | retry-draft <attemptId> <revision>";

async function main() {
  const [operation, argument, ...extra] = process.argv.slice(2);
  if (extra.length > (operation === "retry-draft" ? 1 : 0) || !operation || operation === "help" || operation === "--help") {
    process.stdout.write(`${help}\n`);
    return;
  }

  const base = new URL(process.env.COACH_BASE_URL ?? "http://127.0.0.1:4310");
  if (base.protocol !== "http:" || base.hostname !== "127.0.0.1" || base.username || base.password) {
    throw new Error("COACH_BASE_URL must be a loopback HTTP URL");
  }
  const isRead = operation === "status" || operation === "attempt-status";
  const token = process.env.COACH_WRITE_TOKEN ?? (isRead ? process.env.COACH_READ_TOKEN : undefined);
  if (!token) throw new Error("Configure a matching local Coach credential");

  const request = async (path: string, body?: unknown): Promise<unknown> => {
    const headers: Record<string, string> = { authorization: `Bearer ${token}` };
    const init: RequestInit = { headers, redirect: "error", signal: AbortSignal.timeout(5000) };
    if (body !== undefined) {
      init.method = "POST";
      headers["content-type"] = "application/json";
      init.body = JSON.stringify(body);
    }
    const response = await fetch(new URL(path, base), init);
    if (!response.ok) throw new Error(`Coach request failed with HTTP ${response.status}`);
    return response.json();
  };

  if (operation === "status") {
    process.stdout.write(`${JSON.stringify(await request(argument ? `/api/practice?draftId=${encodeURIComponent(argument)}` : "/api/practice"))}\n`);
  } else if (operation === "attempt-status" && argument) {
    process.stdout.write(`${JSON.stringify(await request(`/api/draft-recovery?attemptId=${encodeURIComponent(argument)}`))}\n`);
  } else if (operation === "retry-draft" && argument && /^[1-9][0-9]*$/.test(extra[0] ?? "")) {
    process.stdout.write(`${JSON.stringify(await request("/api/draft-recovery", { attemptId: argument, revision: Number(extra[0]) }))}\n`);
  } else if (operation === "replay" && argument) {
    const data: unknown = JSON.parse(await readFile(argument, "utf8"));
    if (!Array.isArray(data) || data.length < 1 || data.length > 1000) throw new Error("Replay requires 1–1,000 attempts");
    for (const attempt of data) process.stdout.write(`${JSON.stringify(await request("/api/attempts", attempt))}\n`);
  } else if (operation === "command" && argument) {
    const command: unknown = JSON.parse(argument);
    process.stdout.write(`${JSON.stringify(await request("/api/commands", command))}\n`);
  } else {
    throw new Error(help);
  }
}

await main().catch((error: unknown) => {
  const message = error instanceof SyntaxError ? "Invalid JSON" : error instanceof Error ? error.message : "Coach failed";
  process.stderr.write(`${message}\n`);
  process.exitCode = 1;
});
