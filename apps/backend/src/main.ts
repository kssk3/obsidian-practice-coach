import { randomBytes } from "node:crypto";
import { mkdir, readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { createCoach } from "../../../packages/hub/src/index.js";
import {
  createExporter, createSyntheticDeepAgentDraft, draftFromSamples, readSampleNote,
  resolveSampleExcerpt, sampleDraftText, samplePractice,
} from "../../../packages/workers/src/index.js";
import { createHttpApp } from "./http.js";
import { openStore } from "./sqlite.js";

function isProcessRunning(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    // Only ESRCH proves the owner no longer exists on this host.
    return !(error instanceof Error && "code" in error && error.code === "ESRCH");
  }
}

async function main() {
  const port = Number(process.env.COACH_PORT ?? 4310);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("invalid port");

  const dataDirectory = resolve(".coach-data");
  const db = resolve(process.env.COACH_DB ?? `${dataDirectory}/coach.sqlite`);
  const output = resolve(process.env.COACH_OUTPUT ?? `${dataDirectory}/cards`);
  const writeToken = process.env.COACH_WRITE_TOKEN ?? randomBytes(32).toString("hex");
  const readToken = process.env.COACH_READ_TOKEN ?? randomBytes(32).toString("hex");

  const [html, stylesheet, script] = await Promise.all([
    readFile(new URL("../../../../apps/web/static/index.html", import.meta.url), "utf8"),
    readFile(new URL("../../../../apps/web/static/coach.css", import.meta.url), "utf8"),
    readFile(new URL("../../web/src/main.js", import.meta.url), "utf8"),
    mkdir(dirname(db), { recursive: true, mode: 0o700 }),
    mkdir(output, { recursive: true, mode: 0o700 }),
  ]);
  const draft = process.env.COACH_DRAFT_MODE === "deep-agents-mock"
    ? createSyntheticDeepAgentDraft({ readEvidence: readSampleNote, practice: samplePractice, draftText: sampleDraftText })
    : draftFromSamples;
  const database = openStore(db);
  try {
    const coach = createCoach({
      store: database.store, draft, exportCard: createExporter(output),
      draftOwner: { pid: process.pid, isRunning: isProcessRunning },
    });
    const app = createHttpApp({
      origin: `http://127.0.0.1:${port}`, writeToken, readToken, coach, resolveExcerpt: resolveSampleExcerpt, assets: { html, stylesheet, script },
      onAuthDenied: (reason) => process.stderr.write(`Practice Coach authentication denied: ${reason}\n`),
    });
    app.addHook("onClose", async () => database.close());
    await app.listen({ host: "127.0.0.1", port });
    const close = () => { void app.close().catch(() => { process.exitCode = 1; }); };
    process.once("SIGTERM", close);
    process.once("SIGINT", close);
    process.stdout.write(`Practice Coach ready on http://127.0.0.1:${port}\n`);
  } catch (error) {
    database.close();
    throw error;
  }
}

await main().catch(() => {
  process.stderr.write("Practice Coach could not start. Check the local port, build, and data directory.\n");
  process.exitCode = 1;
});
