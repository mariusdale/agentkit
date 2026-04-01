import { setTimeout as delay } from "node:timers/promises";

import { z } from "zod";

import { defineTool } from "../src/tools/define-tool";
import { ToolRegistry } from "../src/tools/registry";

describe("ToolRegistry", () => {
  const registry = new ToolRegistry();
  registry.register(
    defineTool({
      id: "echo",
      description: "Echo a message",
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
  registry.register(
    defineTool({
      id: "shellOnly",
      description: "Requires shell access",
      inputSchema: z.object({
        command: z.string(),
      }),
      permissions: {
        shell: true,
      },
      async execute(input) {
        return {
          command: input.command,
        };
      },
    }),
  );
  registry.register(
    defineTool({
      id: "slow",
      description: "Slow tool",
      inputSchema: z.object({
        delayMs: z.number(),
      }),
      permissions: {
        maxDurationMs: 10,
      },
      async execute(input, context) {
        await delay(input.delayMs, undefined, { signal: context.signal });
        return {
          done: true,
        };
      },
    }),
  );

  const context = {
    taskId: "task_registry",
    traceId: "trace_registry",
    memory: {},
    signal: new AbortController().signal,
  };

  it("executes a valid tool successfully", async () => {
    const result = await registry.execute("echo", { message: "hello" }, context);
    expect(result.success).toBe(true);
    expect(result.output).toEqual({ echoed: "hello" });
  });

  it("returns a validation error for invalid input", async () => {
    const result = await registry.execute("echo", { wrong: "shape" }, context);
    expect(result.success).toBe(false);
    expect(result.error?.code).toBe("VALIDATION_ERROR");
  });

  it("blocks tools outside the allowlist", async () => {
    const result = await registry.execute("echo", { message: "hello" }, context, {
      allowedTools: ["shellOnly"],
    });
    expect(result.success).toBe(false);
    expect(result.error?.code).toBe("PERMISSION_DENIED");
  });

  it("blocks tools when required capabilities are disabled", async () => {
    const result = await registry.execute("shellOnly", { command: "pwd" }, context, {
      capabilities: {
        shell: false,
      },
    });
    expect(result.success).toBe(false);
    expect(result.error?.code).toBe("PERMISSION_DENIED");
  });

  it("returns a timeout error when execution exceeds the tool timeout", async () => {
    const result = await registry.execute("slow", { delayMs: 25 }, context);
    expect(result.success).toBe(false);
    expect(result.error?.code).toBe("TIMEOUT");
  });
});
