import { Annotation, Command, END, MemorySaver, START, StateGraph, interrupt } from "@langchain/langgraph";
import assert from "node:assert/strict";

async function run(approved) {
  const trace = [];
  const graph = new StateGraph(Annotation.Root({ approved: Annotation() }))
    .addNode("setup", () => {
      trace.push("setup");
      return {};
    })
    .addNode("approval", () => {
      trace.push("before");
      const decision = interrupt("approve");
      trace.push("after");
      return { approved: decision };
    })
    .addNode("export", () => {
      trace.push("export");
      return {};
    })
    .addEdge(START, "setup")
    .addEdge("setup", "approval")
    .addConditionalEdges("approval", (state) => state.approved ? "export" : END, ["export", END])
    .addEdge("export", END)
    .compile({ checkpointer: new MemorySaver() });
  const config = { configurable: { thread_id: "synthetic-practice" } };
  await graph.invoke({ approved: false }, config);
  assert.deepEqual(trace, ["setup", "before"]);
  await graph.invoke(new Command({ resume: approved }), config);
  return trace;
}

const approved = await run(true);
const rejected = await run(false);
assert.deepEqual(approved, ["setup", "before", "before", "after", "export"]);
assert.deepEqual(rejected, ["setup", "before", "before", "after"]);
process.stdout.write(JSON.stringify({ approved, rejected }) + "\n");
