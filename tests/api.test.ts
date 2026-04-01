import { z } from "zod";

import { createApiApp } from "../src/api";
import { AgentRunner } from "../src/core/runner";
import { MockProvider } from "../src/llm/mock-provider";
import { MemoryStore } from "../src/store/memory-store";
import { defineTool } from "../src/tools/define-tool";
import { ToolRegistry } from "../src/tools/registry";
import { TraceRecorder } from "../src/trace/recorder";
import { MemoryTraceStore } from "../src/trace/store";

function createRunner(responses: ConstructorParameters<typeof MockProvider>[0]): AgentRunner {
  const tools = new ToolRegistry();
  tools.register(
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

  return new AgentRunner({
    llm: new MockProvider(responses),
    tools,
    store: new MemoryStore(),
    trace: new TraceRecorder(new MemoryTraceStore()),
  });
}

async function json(response: Response): Promise<unknown> {
  return response.json();
}

describe("API", () => {
  it("creates a task and exposes it over HTTP", async () => {
    const app = createApiApp({
      runner: createRunner([
        {
          content: "api complete",
          toolCalls: [],
          usage: { inputTokens: 5, outputTokens: 2 },
          stopReason: "completed",
        },
      ]),
    });

    const createResponse = await app.request("/tasks", {
      method: "POST",
      body: JSON.stringify({ goal: "hello api" }),
      headers: {
        "content-type": "application/json",
      },
    });

    expect(createResponse.status).toBe(202);
    const created = (await json(createResponse)) as { id: string };
    await new Promise((resolve) => setTimeout(resolve, 0));

    const taskResponse = await app.request(`/tasks/${created.id}`);
    const task = (await json(taskResponse)) as { status: string };
    expect(task.status).toBe("completed");
  });

  it("supports approval, trace lookup, checkpoints, and restore", async () => {
    const app = createApiApp({
      runner: createRunner([
        {
          content: "need approval",
          toolCalls: [
            {
              id: "tool_api",
              name: "echo",
              input: { message: "api" },
            },
          ],
          usage: { inputTokens: 5, outputTokens: 2 },
          stopReason: "tool_use",
        },
        {
          content: "approved",
          toolCalls: [],
          usage: { inputTokens: 5, outputTokens: 2 },
          stopReason: "completed",
        },
      ]),
    });

    const createResponse = await app.request("/tasks", {
      method: "POST",
      body: JSON.stringify({
        goal: "approval api",
        config: { requireApproval: true },
      }),
      headers: {
        "content-type": "application/json",
      },
    });
    const created = (await json(createResponse)) as { id: string };
    await new Promise((resolve) => setTimeout(resolve, 0));

    const approveResponse = await app.request(`/tasks/${created.id}/approve`, { method: "POST" });
    const approved = (await json(approveResponse)) as { status: string };
    expect(approved.status).toBe("completed");

    const traceResponse = await app.request(`/tasks/${created.id}/trace`);
    const trace = (await json(traceResponse)) as { entries: unknown[] };
    expect(trace.entries.length).toBeGreaterThan(0);

    const checkpointsResponse = await app.request(`/tasks/${created.id}/checkpoints`);
    const checkpoints = (await json(checkpointsResponse)) as Array<{ id: string }>;
    expect(checkpoints.length).toBeGreaterThan(0);

    const restoreResponse = await app.request(
      `/tasks/${created.id}/restore/${checkpoints[0]!.id}`,
      { method: "POST" },
    );
    const restored = (await json(restoreResponse)) as { status: string };
    expect(["pending", "waiting_approval"]).toContain(restored.status);
  });

  it("cancels an in-flight task over HTTP", async () => {
    const app = createApiApp({
      runner: createRunner([
        async (params) =>
          new Promise((_, reject) => {
            params.signal?.addEventListener(
              "abort",
              () => reject(params.signal?.reason ?? new Error("aborted")),
              { once: true },
            );
          }),
      ]),
    });

    const createResponse = await app.request("/tasks", {
      method: "POST",
      body: JSON.stringify({ goal: "cancel api task" }),
      headers: {
        "content-type": "application/json",
      },
    });
    const created = (await json(createResponse)) as { id: string };
    await new Promise((resolve) => setTimeout(resolve, 0));

    const cancelResponse = await app.request(`/tasks/${created.id}/cancel`, {
      method: "POST",
      body: JSON.stringify({ reason: "stop now" }),
      headers: {
        "content-type": "application/json",
      },
    });
    const cancelled = (await json(cancelResponse)) as { status: string; error?: { code: string } };

    expect(cancelled.status).toBe("cancelled");
    expect(cancelled.error?.code).toBe("TASK_CANCELLED");
  });
});
