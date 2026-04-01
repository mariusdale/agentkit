import { Hono } from "hono";
import { z } from "zod";

import { AgentRunner } from "../core/runner";
import type { TaskStatus } from "../types/task";

const taskConfigSchema = z.object({
  maxIterations: z.number().int().positive().optional(),
  timeoutMs: z.number().int().positive().optional(),
  allowedTools: z.array(z.string()).optional(),
  requireApproval: z.boolean().optional(),
  temperature: z.number().optional(),
  systemPrompt: z.string().optional(),
  maxTokens: z.number().int().positive().optional(),
  capabilities: z
    .object({
      shell: z.boolean().optional(),
      network: z.boolean().optional(),
      filesystem: z.boolean().optional(),
    })
    .optional(),
});

const createTaskSchema = z.object({
  goal: z.string().min(1),
  context: z.record(z.unknown()).optional(),
  config: taskConfigSchema.optional(),
});

export interface ApiAppOptions {
  runner: AgentRunner;
}

export function createApiApp(options: ApiAppOptions): Hono {
  const app = new Hono();

  app.get("/health", (c) => c.json({ status: "ok" }));

  app.post("/tasks", async (c) => {
    const payload = createTaskSchema.parse(await c.req.json());
    const task = await options.runner.createTask(payload.goal, {
      context: payload.context,
      config: payload.config,
    });

    void options.runner.runTask(task.id);

    return c.json(
      {
        id: task.id,
        status: task.status,
        goal: task.goal,
        createdAt: task.createdAt,
      },
      202,
    );
  });

  app.get("/tasks", async (c) => {
    const rawStatus = c.req.query("status");
    const status = rawStatus?.split(",").filter(Boolean) as TaskStatus[] | undefined;
    const tasks = await options.runner.listTasks({
      status,
    });
    return c.json(tasks);
  });

  app.get("/tasks/:id", async (c) => {
    const task = await options.runner.getTask(c.req.param("id"));
    if (!task) {
      return c.json({ error: "Task not found." }, 404);
    }
    return c.json(task);
  });

  app.post("/tasks/:id/approve", async (c) => {
    const task = await options.runner.approve(c.req.param("id"));
    return c.json(task);
  });

  app.post("/tasks/:id/resume", async (c) => {
    const task = await options.runner.resume(c.req.param("id"));
    return c.json(task);
  });

  app.post("/tasks/:id/cancel", async (c) => {
    const payload = z
      .object({
        reason: z.string().optional(),
      })
      .parse(await c.req.json().catch(() => ({})));
    const task = await options.runner.cancel(c.req.param("id"), payload.reason);
    return c.json(task);
  });

  app.post("/tasks/:id/reject", async (c) => {
    const payload = z
      .object({
        reason: z.string().optional(),
      })
      .parse(await c.req.json().catch(() => ({})));
    const task = await options.runner.reject(c.req.param("id"), payload.reason);
    return c.json(task);
  });

  app.get("/tasks/:id/trace", async (c) => {
    const trace = await options.runner.getTrace(c.req.param("id"));
    return c.json(trace);
  });

  app.get("/tasks/:id/checkpoints", async (c) => {
    const taskId = c.req.param("id");
    const checkpoints = await options.runner.listCheckpoints(taskId);
    return c.json(checkpoints);
  });

  app.post("/tasks/:id/restore/:checkpointId", async (c) => {
    const task = await options.runner.restoreCheckpoint(
      c.req.param("id"),
      c.req.param("checkpointId"),
    );
    return c.json(task);
  });

  app.get("/tools", (c) => {
    const tools = options.runner.listTools().map((tool) => ({
      id: tool.id,
      description: tool.description,
      permissions: tool.permissions,
    }));
    return c.json(tools);
  });

  return app;
}
