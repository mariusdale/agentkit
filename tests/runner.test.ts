import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";

import { z } from "zod";

import { AgentRunner } from "../src/core/runner";
import { MockProvider } from "../src/llm/mock-provider";
import { FileStore } from "../src/store/file-store";
import { MemoryStore } from "../src/store/memory-store";
import { defineTool } from "../src/tools/define-tool";
import { ToolRegistry } from "../src/tools/registry";
import { TraceRecorder } from "../src/trace/recorder";
import { FileTraceStore, MemoryTraceStore } from "../src/trace/store";

function createEchoRegistry(): ToolRegistry {
  const registry = new ToolRegistry();
  registry.register(
    defineTool({
      id: "echo",
      description: "Echo back a string",
      inputSchema: z.object({
        message: z.string(),
      }),
      async execute(input) {
        return {
          echoed: input.message,
        };
      },
    }),
  );
  return registry;
}

describe("AgentRunner", () => {
  it("completes a task without tools", async () => {
    const runner = new AgentRunner({
      llm: new MockProvider([
        {
          content: "done",
          toolCalls: [],
          usage: { inputTokens: 10, outputTokens: 4 },
          stopReason: "completed",
        },
      ]),
      tools: createEchoRegistry(),
      store: new MemoryStore(),
      trace: new TraceRecorder(new MemoryTraceStore()),
    });

    const task = await runner.run("say done");
    expect(task.status).toBe("completed");
    expect(task.result?.output).toBe("done");
  });

  it("runs a tool call and completes the task", async () => {
    const runner = new AgentRunner({
      llm: new MockProvider([
        {
          content: "calling echo",
          toolCalls: [
            {
              id: "tool_1",
              name: "echo",
              input: { message: "hello" },
            },
          ],
          usage: { inputTokens: 10, outputTokens: 4 },
          stopReason: "tool_use",
        },
        {
          content: "finished",
          toolCalls: [],
          usage: { inputTokens: 10, outputTokens: 4 },
          stopReason: "completed",
        },
      ]),
      tools: createEchoRegistry(),
      store: new MemoryStore(),
      trace: new TraceRecorder(new MemoryTraceStore()),
    });

    const task = await runner.run("echo hello");
    const trace = await runner.getTrace(task.id);

    expect(task.status).toBe("completed");
    expect(trace.totalToolCalls).toBe(1);
  });

  it("supports multiple sequential tool calls from one response", async () => {
    const runner = new AgentRunner({
      llm: new MockProvider([
        {
          content: "do two calls",
          toolCalls: [
            {
              id: "tool_1",
              name: "echo",
              input: { message: "one" },
            },
            {
              id: "tool_2",
              name: "echo",
              input: { message: "two" },
            },
          ],
          usage: { inputTokens: 12, outputTokens: 6 },
          stopReason: "tool_use",
        },
        {
          content: "done",
          toolCalls: [],
          usage: { inputTokens: 10, outputTokens: 4 },
          stopReason: "completed",
        },
      ]),
      tools: createEchoRegistry(),
      store: new MemoryStore(),
      trace: new TraceRecorder(new MemoryTraceStore()),
    });

    const task = await runner.run("two echoes");
    const trace = await runner.getTrace(task.id);

    expect(task.status).toBe("completed");
    expect(trace.totalToolCalls).toBe(2);
  });

  it("fails gracefully when max iterations are reached", async () => {
    const runner = new AgentRunner({
      llm: new MockProvider([
        {
          content: "keep going",
          toolCalls: [
            {
              id: "tool_1",
              name: "echo",
              input: { message: "loop" },
            },
          ],
          usage: { inputTokens: 10, outputTokens: 5 },
          stopReason: "tool_use",
        },
      ]),
      tools: createEchoRegistry(),
      store: new MemoryStore(),
      trace: new TraceRecorder(new MemoryTraceStore()),
      defaults: {
        maxIterations: 1,
      },
    });

    const task = await runner.run("loop forever");
    expect(task.status).toBe("failed");
    expect(task.error?.code).toBe("MAX_ITERATIONS");
  });

  it("pauses for approval and continues after approval", async () => {
    const runner = new AgentRunner({
      llm: new MockProvider([
        {
          content: "need permission",
          toolCalls: [
            {
              id: "tool_approve",
              name: "echo",
              input: { message: "approved" },
            },
          ],
          usage: { inputTokens: 8, outputTokens: 3 },
          stopReason: "tool_use",
        },
        {
          content: "approved result",
          toolCalls: [],
          usage: { inputTokens: 8, outputTokens: 3 },
          stopReason: "completed",
        },
      ]),
      tools: createEchoRegistry(),
      store: new MemoryStore(),
      trace: new TraceRecorder(new MemoryTraceStore()),
    });

    const waiting = await runner.run("approval required", {
      config: {
        requireApproval: true,
      },
    });
    expect(waiting.status).toBe("waiting_approval");

    const completed = await runner.approve(waiting.id);
    expect(completed.status).toBe("completed");
  });

  it("resumes from persisted file-backed approval state", async () => {
    const dir = await mkdtemp(join(tmpdir(), "agentkit-runner-"));
    try {
      const store = new FileStore(dir);
      const traceStore = new FileTraceStore(dir);
      const tools = createEchoRegistry();

      const runnerOne = new AgentRunner({
        llm: new MockProvider([
          {
            content: "need approval",
            toolCalls: [
              {
                id: "tool_persist",
                name: "echo",
                input: { message: "persisted" },
              },
            ],
            usage: { inputTokens: 8, outputTokens: 3 },
            stopReason: "tool_use",
          },
        ]),
        tools,
        store,
        trace: new TraceRecorder(traceStore),
      });

      const waiting = await runnerOne.run("persist approval", {
        config: { requireApproval: true },
      });
      expect(waiting.status).toBe("waiting_approval");

      const runnerTwo = new AgentRunner({
        llm: new MockProvider([
          {
            content: "persisted done",
            toolCalls: [],
            usage: { inputTokens: 8, outputTokens: 3 },
            stopReason: "completed",
          },
        ]),
        tools,
        store,
        trace: new TraceRecorder(traceStore),
      });

      const completed = await runnerTwo.approve(waiting.id);
      expect(completed.status).toBe("completed");
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("restores a checkpoint and can continue from it", async () => {
    const runner = new AgentRunner({
      llm: new MockProvider([
        {
          content: "call echo",
          toolCalls: [
            {
              id: "tool_restore",
              name: "echo",
              input: { message: "checkpoint" },
            },
          ],
          usage: { inputTokens: 10, outputTokens: 4 },
          stopReason: "tool_use",
        },
        {
          content: "first completion",
          toolCalls: [],
          usage: { inputTokens: 10, outputTokens: 4 },
          stopReason: "completed",
        },
      ]),
      tools: createEchoRegistry(),
      store: new MemoryStore(),
      trace: new TraceRecorder(new MemoryTraceStore()),
    });

    const completed = await runner.run("restore me");
    const checkpoints = await runner.listCheckpoints(completed.id);
    expect(checkpoints.length).toBeGreaterThan(1);

    const restored = await runner.restoreCheckpoint(completed.id, checkpoints[0]!.id);
    expect(restored.status).toBe("pending");
  });

  it("cancels an in-flight task", async () => {
    const runner = new AgentRunner({
      llm: new MockProvider([
        async (params) =>
          new Promise((_, reject) => {
            params.signal?.addEventListener(
              "abort",
              () => {
                reject(params.signal?.reason ?? new Error("aborted"));
              },
              { once: true },
            );
          }),
      ]),
      tools: createEchoRegistry(),
      store: new MemoryStore(),
      trace: new TraceRecorder(new MemoryTraceStore()),
    });

    const task = await runner.createTask("cancel me");
    const runPromise = runner.runTask(task.id);
    await new Promise((resolve) => setTimeout(resolve, 0));

    const cancelled = await runner.cancel(task.id, "Operator requested stop.");
    const finalTask = await runPromise;

    expect(cancelled.status).toBe("cancelled");
    expect(finalTask.status).toBe("cancelled");
    expect(finalTask.error?.code).toBe("TASK_CANCELLED");
  });
});
