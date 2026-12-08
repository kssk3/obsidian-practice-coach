import { randomBytes, timingSafeEqual } from "node:crypto";
import Fastify from "fastify";
import type { FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import type { Attempt, Command, DraftRecovery, Evidence, Result } from "../../../packages/contracts/src/index.js";

interface CoachPort {
  submit(attempt: Attempt): Result | Promise<Result>;
  attemptStatus(attemptId: string): Result;
  retryDraft(recovery: DraftRecovery): Promise<Result>;
  act(command: Command): Result;
  retryExport(draftId: string, revision: number): Result;
  status(draftId?: string): Result;
}

type ExcerptResolver = (citation: Pick<Evidence, "citationId" | "revision">) => string | undefined;

type AuthDenial = "host_mismatch" | "origin_mismatch" | "origin_missing" |
  "write_credentials_required" | "session_missing" | "session_mismatch";

interface HttpOptions {
  coach: CoachPort;
  resolveExcerpt?: ExcerptResolver;
  onAuthDenied?: (reason: AuthDenial) => void;
  origin: string;
  writeToken: string;
  readToken: string;
  assets: { html: string; stylesheet: string; script: string };
}

const id = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/);
const attemptSchema = z.strictObject({
  attemptId: id, exerciseId: id, quizRevision: id, answerOption: id,
  preference: z.enum(["trace", "actions"]).optional(),
});
const commandFields = { commandId: id, draftId: id, revision: z.number().int().min(1) };
const commandSchema = z.discriminatedUnion("action", [
  z.strictObject({ ...commandFields, action: z.literal("predict"), answer: z.string().trim().min(1).max(2000) }),
  z.strictObject({ ...commandFields, action: z.literal("transfer"), answer: z.string().trim().min(1).max(2000) }),
  z.strictObject({ ...commandFields, action: z.literal("approve") }),
  z.strictObject({ ...commandFields, action: z.literal("reject") }),
]);
const statusSchema = z.strictObject({ draftId: id.optional() });
const attemptStatusSchema = z.strictObject({ attemptId: id });
const retryDraftSchema = z.strictObject({ attemptId: id, revision: z.number().int().min(1) });
const retryExportSchema = z.strictObject({ draftId: id, revision: z.number().int().min(1) });
const publicAsset = { config: { publicAsset: true } };
const csp = "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; " +
  "base-uri 'none'; form-action 'self'; frame-ancestors 'none'";

export function createHttpApp(options: HttpOptions) {
  const origin = new URL(options.origin);
  if (origin.protocol !== "http:" || origin.hostname !== "127.0.0.1" || origin.origin !== options.origin) {
    throw new Error("Coach requires a canonical loopback HTTP origin");
  }
  if (!options.writeToken || !options.readToken || options.writeToken === options.readToken) {
    throw new Error("Read and write credentials must be nonempty and distinct");
  }

  // Browsers share cookies across ports on the same host.
  const cookiePrefix = `practice_coach_session_${origin.port || "80"}=`;
  const sessionCookie = `${cookiePrefix}${randomBytes(32).toString("hex")}`;
  const deny = (reply: FastifyReply, reason: AuthDenial) => {
    options.onAuthDenied?.(reason);
    return reply.code(403).send({ code: "forbidden" });
  };
  const app = Fastify({ logger: false, bodyLimit: 8192 });
  app.setErrorHandler((error, _request, reply) => {
    const code = error instanceof Error && "statusCode" in error ? error.statusCode : undefined;
    const status = code === 400 || code === 413 || code === 415 ? code : 500;
    reply.code(status).send({ code: status === 500 ? "internal_error" : "invalid_request" });
  });
  app.addHook("onRequest", async (request, reply) => {
    reply.headers({
      "cache-control": "no-store", "content-security-policy": csp, "x-content-type-options": "nosniff",
      "referrer-policy": "no-referrer",
    });
    const requestOrigin = request.headers.origin;
    if (request.headers.host !== origin.host) return deny(reply, "host_mismatch");
    if (requestOrigin !== undefined && requestOrigin !== origin.origin) return deny(reply, "origin_mismatch");

    const isRead = request.method === "GET";
    const routeConfig = request.routeOptions.config ?? {};
    if (isRead && "publicAsset" in routeConfig && routeConfig.publicAsset === true) return;
    const bearer = request.headers.authorization;
    const writer = sameSecret(bearer, `Bearer ${options.writeToken}`);
    if (request.method === "POST" && request.routeOptions.url === "/api/session") {
      if (requestOrigin === undefined) return deny(reply, "origin_missing");
      if (!writer) return deny(reply, "write_credentials_required");
      return;
    }

    const sessionCookies = request.headers.cookie?.split(";")
      .map((cookie) => cookie.trim()).filter((cookie) => cookie.startsWith(cookiePrefix)) ?? [];
    const browserSession = sessionCookies.some((cookie) => sameSecret(cookie, sessionCookie));
    const canAccess = writer || (isRead
      ? sameSecret(bearer, `Bearer ${options.readToken}`) || browserSession
      : browserSession && requestOrigin === origin.origin);
    if (!canAccess) {
      if (browserSession) return deny(reply, "origin_missing");
      if (!isRead && bearer !== undefined) return deny(reply, "write_credentials_required");
      return deny(reply, sessionCookies.length ? "session_mismatch" : "session_missing");
    }
    if (request.method === "POST" &&
      request.headers["content-type"]?.split(";")[0]?.trim().toLowerCase() !== "application/json") {
      return reply.code(415).send({ code: "invalid_request" });
    }
  });

  app.get("/", publicAsset, async (_request, reply) => reply.type("text/html; charset=utf-8").send(options.assets.html));
  app.post("/api/session", async (_request, reply) => reply
    .header("set-cookie", `${sessionCookie}; Path=/api; HttpOnly; SameSite=Strict`)
    .send({ code: "SESSION_OPENED" }));
  app.get("/coach.js", publicAsset, async (_request, reply) => reply.type("text/javascript; charset=utf-8").send(options.assets.script));
  app.get("/coach.css", publicAsset, async (_request, reply) => reply.type("text/css; charset=utf-8").send(options.assets.stylesheet));

  app.get("/api/practice", async (request, reply) => {
    const query = statusSchema.safeParse(request.query);
    if (!query.success) return reply.code(400).send({ code: "invalid_request" });
    const result = options.coach.status(query.data.draftId);
    return reply.code(resultStatus(result.code)).send(publicResult(result, options.resolveExcerpt));
  });
  app.post("/api/attempts", async (request, reply) => {
    const parsed = attemptSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ code: "invalid_request" });
    const { preference, ...fields } = parsed.data;
    const result = await options.coach.submit(preference ? { ...fields, preference } : fields);
    return reply.code(resultStatus(result.code)).send(publicResult(result, options.resolveExcerpt));
  });
  app.get("/api/draft-recovery", async (request, reply) => {
    const parsed = attemptStatusSchema.safeParse(request.query);
    if (!parsed.success) return reply.code(400).send({ code: "invalid_request" });
    const result = options.coach.attemptStatus(parsed.data.attemptId);
    return reply.code(resultStatus(result.code)).send(publicResult(result, options.resolveExcerpt));
  });
  app.post("/api/draft-recovery", async (request, reply) => {
    const parsed = retryDraftSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ code: "invalid_request" });
    const result = await options.coach.retryDraft(parsed.data);
    return reply.code(resultStatus(result.code)).send(publicResult(result, options.resolveExcerpt));
  });
  app.post("/api/commands", async (request, reply) => {
    const parsed = commandSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ code: "invalid_request" });
    const result = options.coach.act(parsed.data);
    return reply.code(resultStatus(result.code)).send(publicResult(result, options.resolveExcerpt));
  });
  app.post("/api/retry-export", async (request, reply) => {
    const parsed = retryExportSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ code: "invalid_request" });
    const result = options.coach.retryExport(parsed.data.draftId, parsed.data.revision);
    return reply.code(resultStatus(result.code)).send(publicResult(result, options.resolveExcerpt));
  });
  return app;
}

function sameSecret(actual: FastifyRequest["headers"]["authorization"], expected: string) {
  if (!actual) return false;
  const supplied = Buffer.from(actual);
  const target = Buffer.from(expected);
  return supplied.length === target.length && timingSafeEqual(supplied, target);
}

function resultStatus(code: string): number {
  if (code === "INVALID_ATTEMPT" || code === "INVALID_COMMAND") return 400;
  if (code === "PRACTICE_NOT_FOUND" || code === "ATTEMPT_NOT_FOUND") return 404;
  if (code === "ATTEMPT_CONFLICT" || code === "COMMAND_CONFLICT" ||
    code === "STALE_COMMAND" || code === "STALE_DRAFT_RETRY" || code === "EXPORT_CONFLICT") return 409;
  return 200;
}

function publicResult({ code, card, recovery }: Result, resolveExcerpt: ExcerptResolver | undefined): Result {
  if (!card) return recovery ? { code, recovery: { attemptId: recovery.attemptId, revision: recovery.revision } } : { code };
  const { draftId, revision, phase, question } = card;
  const evidence = card.evidence.map(({ citationId, heading, revision }) => {
    const citation = { citationId, heading, revision };
    const excerpt = phase === "prediction" ? undefined : resolveExcerpt?.({ citationId, revision });
    return excerpt === undefined ? citation : { ...citation, excerpt };
  });
  const safe = { draftId, revision, phase, question, evidence };
  if (phase === "prediction") return { code, card: safe };
  const { explanation, expectedTrace, transferQuestion, transferOptions, transferCorrect, filename } = card;
  return {
    code, card: {
      ...safe, ...(explanation === undefined ? {} : { explanation }), ...(expectedTrace === undefined ? {} : { expectedTrace }),
      ...(transferQuestion === undefined ? {} : { transferQuestion }),
      ...(transferOptions === undefined ? {} : { transferOptions: transferOptions.map(({ id, label }) => ({ id, label })) }),
      ...(transferCorrect === undefined ? {} : { transferCorrect }),
      ...(phase === "exported" && filename !== undefined ? { filename } : {}),
    },
  };
}
