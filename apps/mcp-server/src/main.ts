import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

async function main() {
  const base = new URL(process.env.COACH_BASE_URL ?? "http://127.0.0.1:4310");
  if (base.protocol !== "http:" || base.hostname !== "127.0.0.1" || base.username || base.password) {
    throw new Error("COACH_BASE_URL must be a loopback HTTP URL");
  }
  const token = process.env.COACH_READ_TOKEN;
  if (!token) throw new Error("COACH_READ_TOKEN is required");

  const server = new McpServer({ name: "obsidian-practice-coach", version: "0.1.0" });
  server.registerTool("get_coach_status", {
    description: "Read the current Practice Coach status or one specified draft",
    inputSchema: { draftId: z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/).optional() },
    annotations: { readOnlyHint: true, openWorldHint: false },
  }, async ({ draftId }) => {
    try {
      const url = new URL("/api/practice", base);
      if (draftId) url.searchParams.set("draftId", draftId);
      const response = await fetch(url, {
        headers: { authorization: `Bearer ${token}` }, redirect: "error", signal: AbortSignal.timeout(5000),
      });
      if (!response.ok) return {
        isError: true, content: [{ type: "text" as const, text: `Coach backend returned HTTP ${response.status}` }],
      };
      return { content: [{ type: "text" as const, text: JSON.stringify(await response.json()) }] };
    } catch {
      return { isError: true, content: [{ type: "text" as const, text: "Coach backend is unavailable" }] };
    }
  });
  await server.connect(new StdioServerTransport());
}

await main().catch(() => {
  process.stderr.write("Coach MCP could not start. Check the local backend URL and read credential.\n");
  process.exitCode = 1;
});
