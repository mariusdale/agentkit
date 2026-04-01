import { z } from "zod";

import {
  AgentRunner,
  ConsoleTraceSink,
  MemoryStore,
  MockProvider,
  TraceRecorder,
  MemoryTraceStore,
  ToolRegistry,
  defineTool,
} from "../src/index";

const registry = new ToolRegistry();

registry.register(
  defineTool({
    id: "createDatabase",
    description: "Provision a project database.",
    inputSchema: z.object({
      project: z.string(),
    }),
    async execute(input) {
      return {
        project: input.project,
        databaseUrl: `postgres://example/${input.project}`,
      };
    },
  }),
);

registry.register(
  defineTool({
    id: "createBilling",
    description: "Configure billing for a project.",
    inputSchema: z.object({
      project: z.string(),
    }),
    async execute(input) {
      return {
        project: input.project,
        provider: "stripe",
      };
    },
  }),
);

const runner = new AgentRunner({
  llm: new MockProvider([
    {
      content: "Provision the database and billing.",
      toolCalls: [
        {
          id: "tool_db",
          name: "createDatabase",
          input: { project: "demo-saas" },
        },
      ],
      usage: { inputTokens: 24, outputTokens: 11 },
      stopReason: "tool_use",
    },
    {
      content: "Next configure billing.",
      toolCalls: [
        {
          id: "tool_billing",
          name: "createBilling",
          input: { project: "demo-saas" },
        },
      ],
      usage: { inputTokens: 28, outputTokens: 12 },
      stopReason: "tool_use",
    },
    {
      content: "Provisioning complete. Database and billing are configured for demo-saas.",
      toolCalls: [],
      usage: { inputTokens: 18, outputTokens: 9 },
      stopReason: "completed",
    },
  ]),
  tools: registry,
  store: new MemoryStore(),
  trace: new TraceRecorder(new MemoryTraceStore(), [new ConsoleTraceSink()]),
});

const task = await runner.run("Provision a new SaaS project with a database and payment processing.");

console.log(task.result);
